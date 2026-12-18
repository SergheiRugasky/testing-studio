import fs from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {createFeniks} from './feniks.mjs';
import {assess} from './browser.mjs';
import {runWorkflow,lastMeasurement} from './workflow.mjs';
import {REFERENCE_PLAN,REFERENCE_SUITE} from './policy.mjs';
import {exportProject,publishProject,publishExternalProject,runProject,validateOutputFolder} from './project-export.mjs';
import {RUN_ID,validateDestination} from './destination.mjs';
import {defaultArchitecture,compileArchitecture} from './architecture.mjs';

const root=path.resolve(import.meta.dirname,'..');
const {values}=parseArgs({options:{
  model:{type:'string',default:process.env.FENIKS_MODEL},
  'review-model':{type:'string',default:process.env.FENIKS_REVIEW_MODEL},
  requirement:{type:'string',default:'Verify expert creation and its documented edge cases in the synthetic playground.'},
  'run-id':{type:'string'},
  destination:{type:'string'},
  'approved-root':{type:'string'},
  'output-folder':{type:'string',default:'default'},
  'self-test':{type:'boolean',default:false},
  help:{type:'boolean',short:'h',default:false}
}});
if(values.help){
  console.log('npm run ai:test -- [--self-test] [--model ID] [--review-model ID] [--requirement TEXT] [--output-folder NAME]');
  process.exit(0);
}
const stamp=values['run-id']??new Date().toISOString().replace(/[:.]/g,'-');
if(!RUN_ID.test(stamp))throw Error('Invalid run ID');
if(Boolean(values.destination)!==Boolean(values['approved-root']))throw Error('Destination and approved root are required together');
const dir=path.join(root,'artifacts','runs',stamp);
for(const folder of [path.join(root,'artifacts'),path.join(root,'artifacts','runs')]) {
  try { await fs.mkdir(folder); } catch(error) { if(error.code!=='EEXIST')throw error; }
  if(!(await fs.lstat(folder)).isDirectory())throw Error('Not a real run directory: '+folder);
}
await fs.mkdir(dir);
const save=(name,data)=>fs.writeFile(path.join(dir,name),JSON.stringify(data,null,2)+'\n');
let ai,summary;
try{
  validateOutputFolder(values['output-folder']);
  if(values.destination)await validateDestination(root,values.destination,values['approved-root'],stamp);
  if(values.requirement.length>500) throw Error('Requirement must be 500 characters or fewer');
  if(values['self-test']){
    const checks=await assess(REFERENCE_PLAN,REFERENCE_SUITE);
    summary={status:checks.passed?'accepted':'failed',mode:'deterministic self-test',plan:REFERENCE_PLAN,suite:REFERENCE_SUITE,architecture:defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE),checks};
  }else{
    if(!values.model?.trim())throw Error('Configure FENIKS_MODEL or pass --model ID before an AI run');
    ai=createFeniks({root,dir,model:values.model,reviewModel:values['review-model']??values.model});
    console.log('[0/5] Checking effective agent permissions');
    await ai.preflight();
    console.log('  PASS: permissions checked');
    summary=await runWorkflow({ai,assess,requirement:values.requirement,save,progress:message=>console.log(String(message).replace(/[\x00-\x1f\x7f-\x9f]/g,' '))});
    summary.usage=ai.usage;
  }
}catch(e){summary={status:'failed',blocker:String(e.message),usage:ai?.usage??[]};}
const {checks:measured,attempt:lastEvaluated}=lastMeasurement(summary);
const baseline=measured?.baseline??[];
const mutations=measured?.mutations??[];
const lastAttempt=summary.suiteAttempts?.at(-1)??summary.planAttempts?.at(-1);
const lastIssues=[...(lastAttempt?.review?.issues??[]),...(lastAttempt?.error?[lastAttempt.error]:[]),...(lastAttempt?.diagnosis?[lastAttempt.diagnosis.explanation]:[])];
summary.lastEvaluatedAttempt=lastEvaluated;
summary.architectureVersion=1;
const totals=(summary.usage??[]).reduce((a,c)=>{
  a.elapsedMs+=c.elapsedMs??0; a.calls++;
  for(const t of c.tokens??[])for(const k of ['input','output','reasoning','total'])a[k]+=Number(t[k])||0;
  return a;
},{elapsedMs:0,calls:0,input:0,output:0,reasoning:0,total:0});
summary.totals=totals;
if(summary.status==='accepted'){
  try {
    summary.architecture??=defaultArchitecture(summary.plan,summary.suite);
    summary.dependencies=compileArchitecture(summary.plan,summary.suite,summary.architecture).dependencies;
    await save('architecture.json',summary.architecture);
    const exported=await exportProject(dir,summary);
    console.log('Validating actual exported Playwright project');
    const exitCode=await runProject(root,exported);
    summary.projectValidation={passed:exitCode===0,exitCode};
    if(exitCode!==0)throw Error('Exported Playwright project did not pass; inspect execution output');
    const published=await publishProject(root,stamp,summary,values['output-folder']);
    summary.export={status:'exported',project:path.relative(dir,exported.dir),output:path.relative(root,published.dir)};
  }catch(error){
    summary.status='failed';
    summary.blocker='Export/project validation: '+String(error.message);
    summary.export={status:'failed',error:String(error.message)};
  }
}
if(values.destination){
  summary.delivery={status:'not-run',destination:values.destination};
  if(summary.status==='accepted'){
    try{
      const published=await publishExternalProject(root,stamp,summary,values.destination,values['approved-root']);
      summary.delivery={status:'exported',destination:values.destination,output:published.dir};
      console.log('Selected output: '+published.dir);
    }catch(error){
      summary.delivery={status:'failed',destination:values.destination,error:String(error.message)};
      console.error('Selected output failed: '+error.message);
    }
  }
}
await save('summary.json',summary);
const lines=['# AI test lab report','', 'Status: '+summary.status,
  'Model calls: '+totals.calls,
  'Model elapsed seconds: '+(totals.elapsedMs/1000).toFixed(1),
  'Reported total tokens: '+totals.total,
  'Plan attempts: '+(summary.planAttempts?.length??0),
  'Suite attempts: '+(summary.suiteAttempts?.length??0),
  'Measurement: '+(summary.checks?(summary.status==='accepted'?'final accepted candidate':'candidate baseline and mutations (not accepted)'):lastEvaluated?'last evaluated candidate (attempt '+lastEvaluated+', not accepted)':'not run'),
  'Baseline: '+(measured?baseline.filter(x=>x.passed).length+'/'+baseline.length:'not run'),
  'Mutation score: '+(measured?mutations.filter(x=>x.killed).length+'/'+mutations.length:'not run'),
  'Exported project validation: '+(summary.projectValidation?summary.projectValidation.passed?'passed':'failed':'not run'),
  ...(summary.delivery?['Selected output: '+summary.delivery.status,...(summary.delivery.output?[summary.delivery.output]:[]),...(summary.delivery.error?[summary.delivery.error]:[])]:[]),
  ...(summary.blocker?['Blocker: '+summary.blocker]:[]),
  ...lastIssues.map(issue=>'Last review issue: '+String(issue).replace(/[\x00-\x1f\x7f-\x9f]/g,' ')),
  '', ...mutations.map(x=>'- '+x.behaviour+': '+(x.killed?'detected':'missed')+' ('+x.id+')')];
await fs.writeFile(path.join(dir,'summary.md'),lines.join('\n')+'\n');
console.log(lines.join('\n'));
if(summary.export?.status==='exported') console.log('Playwright project: '+path.join(root,summary.export.output));
if(summary.export?.status==='failed') console.error('Project export failed: '+summary.export.error);
console.log('Report: '+path.join(dir,'summary.json'));
if(summary.status!=='accepted'||summary.export?.status==='failed'||summary.delivery?.status==='failed') process.exitCode=1;
