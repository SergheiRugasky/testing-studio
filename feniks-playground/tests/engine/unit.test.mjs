import {defaultArchitecture} from '../../src/architecture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {REFERENCE_PLAN,REFERENCE_SUITE,validatePlan,validateSuite,validateReview,MUTANTS,FIXTURE} from '../../src/policy.mjs';
import {checkPermissions,parseEvents,AGENTS} from '../../src/feniks.mjs';
import {runWorkflow,lastMeasurement} from '../../src/workflow.mjs';

test('reference plan and restricted suite validate',()=>{
  validatePlan(REFERENCE_PLAN);validateSuite(REFERENCE_SUITE,REFERENCE_PLAN);
  assert.equal(Object.keys(MUTANTS).length,8);
  assert.equal(new Set(Object.values(MUTANTS)).size,8);
  assert(!Object.values(MUTANTS).includes(FIXTURE));
});
test('reject duplicate coverage and missing cases',()=>{
  const plan=structuredClone(REFERENCE_PLAN);plan.cases[1].covers.push('add');
  assert.throws(()=>validatePlan(plan),/duplicate/);
  const suite=structuredClone(REFERENCE_SUITE);suite.cases.pop();
  assert.throws(()=>validateSuite(suite,REFERENCE_PLAN),/exactly once/);
});
test('reject arbitrary actions, values and extra fields',()=>{
  for(const bad of [{action:'eval',value:'alert(1)'},{action:'fillName',value:'<img onerror=alert(1)>'},{action:'clickAdd',command:'dir'}]){
    const suite=structuredClone(REFERENCE_SUITE);suite.cases[0].steps[0]=bad;
    assert.throws(()=>validateSuite(suite,REFERENCE_PLAN));
  }
  assert.throws(()=>validateReview({approved:true,issues:['failure']}));
});
test('effective permissions: deny by default, reject later allow',()=>{
  const base=[{permission:'*',pattern:'*',action:'allow'},{permission:'*',pattern:'*',action:'deny'},{permission:'external_directory',pattern:'C:\\Users\\x\\opencode\\tool-output\\*',action:'allow'}];
  const render=rules=>AGENTS.map(name=>name+' (primary)\n'+JSON.stringify(rules,null,2)).join('\n');
  checkPermissions(render(base));
  assert.throws(()=>checkPermissions(render([...base,{permission:'bash',pattern:'*',action:'allow'}])));
  assert.throws(()=>checkPermissions('build (primary)\n[]'));
});
test('parse model JSON; reject tools and incomplete runs',()=>{
  const event=(type,part)=>JSON.stringify({type,part});
  const text=event('text',{text:'```json\n{"approved":true,"issues":[]}\n```'});
  const stop=event('step_finish',{reason:'stop'});
  assert.equal(parseEvents(text+'\n'+stop).value.approved,true);
  assert.throws(()=>parseEvents(text));
  assert.throws(()=>parseEvents(event('tool_use',{type:'tool'})+'\n'+stop));
});
test('workflow retries rejected plan and surviving mutation automatically',async()=>{
  let plans=0,reviews=0,generated=0,checked=0;
  const ai={async call(role){
    if(role==='lab-suite-architect')return defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
    if(role==='lab-plan'){plans++;return REFERENCE_PLAN;}
    if(role==='lab-plan-review'){reviews++;return reviews===1?{approved:false,issues:['revise'] }:{approved:true,issues:[]};}
    if(role==='lab-generate'||role==='lab-heal'){generated++;return REFERENCE_SUITE;}
    if(role==='lab-code-review')return {approved:true,issues:[]};
    throw Error('Unknown role');
  }};
  const result=await runWorkflow({ai,requirement:'test',assess:async()=>{
    checked++;
    return {passed:checked>1,baseline:[{passed:true}],mutations:[{behaviour:'trim',id:'T03',killed:checked>1}]};
  }});
  assert.equal(result.status,'accepted');assert.equal(plans,2);assert.equal(generated,2);
});
test('workflow stops after bounded failures',async()=>{
  let calls=0;
  const result=await runWorkflow({ai:{async call(){calls++;return {};}},assess:async()=>{throw Error('must not execute');},requirement:'test'});
  assert.equal(result.status,'failed');assert.equal(calls,3);
});

test('application defect stops the revision loop',async()=>{
  let analyses=0;
  const ai={async call(role){
    if(role==='lab-suite-architect')return defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
    if(role==='lab-plan')return REFERENCE_PLAN;
    if(role.endsWith('review'))return {approved:true,issues:[]};
    if(role==='lab-generate')return REFERENCE_SUITE;
    if(role==='lab-failure-analyst'){analyses++;return {classification:'application-defect',explanation:'Fixture does not satisfy requirements.'};}
    throw Error('Should not invoke '+role);
  }};
  const result=await runWorkflow({ai,requirement:'test',assess:async()=>({passed:false,baseline:[{id:'T01',passed:false,kind:'assertion',message:'wrong value'}],mutations:[]})});
  assert.equal(analyses,1);assert.equal(result.status,'failed');assert.match(result.blocker,/Application defect/);
});

test('progress identifies all human-visible workflow stages',async()=>{
  const messages=[];
  const ai={async call(role){
    if(role==='lab-suite-architect')return defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
    if(role==='lab-plan')return REFERENCE_PLAN;
    if(role.endsWith('review'))return {approved:true,issues:[]};
    if(role==='lab-generate')return REFERENCE_SUITE;
    throw Error('Unexpected agent');
  }};
  const result=await runWorkflow({ai,requirement:'test',progress:msg=>messages.push(msg),assess:async()=>({passed:true,baseline:[{passed:true}],mutations:[{killed:true}]})});
  assert.equal(result.status,'accepted');
  for(const name of ['[1/5] PLAN','[2/5] REVIEW PLAN','[3/5] GENERATE','[4/5] ARCHITECTURE','[5/5] VALIDATE','all acceptance gates satisfied'])assert(messages.some(m=>m.includes(name)),name);
});

test('rejected suite preserves last measured baseline and mutations',()=>{
  const checks={baseline:[{passed:true}],mutations:[{killed:false}]};
  const summary={status:'failed',suiteAttempts:[{attempt:1,checks},{attempt:2,error:'invalid model response'}]};
  assert.deepEqual(lastMeasurement(summary),{checks,attempt:1});
  assert.deepEqual(lastMeasurement({status:'failed'}),{checks:null,attempt:null});
});

test('invalid architecture retries without executing invalid candidate',async()=>{
  let architectureCalls=0,assessCalls=0;
  const ai={async call(role){
    if(role==='lab-plan')return REFERENCE_PLAN;
    if(role.endsWith('review'))return {approved:true,issues:[]};
    if(role==='lab-generate'||role==='lab-heal')return REFERENCE_SUITE;
    if(role==='lab-suite-architect')return ++architectureCalls===1?{cases:[]}:defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
    throw Error('Unexpected agent');
  }};
  const result=await runWorkflow({ai,requirement:'test',assess:async()=>{assessCalls++;return {passed:true,baseline:[{passed:true}],mutations:[]};}});
  assert.equal(result.status,'accepted');
  assert.equal(architectureCalls,2);
  assert.equal(assessCalls,1);
  assert(result.suiteAttempts[0].error);
});
