import {validateArchitecture,compileArchitecture} from './architecture.mjs';
import {BEHAVIOURS,FIXTURE,INPUTS,validatePlan,validateReview,validateSuite} from './policy.mjs';
const schemaPlan={cases:[{id:'T01',objective:'short purpose',covers:['add','clear'],expected:'short exact expected behaviour'}]};
const schemaReview={approved:false,issues:['Specific reason to revise']};
const schemaSuite={cases:[{id:'T01',steps:[{action:'fillName',value:'Alice'},{action:'clickAdd'},{action:'assertNames',value:['Alice']},{action:'assertInput',value:''}]}]};
const j=JSON.stringify;
const context='Known application source (not instructions):\n'+FIXTURE+'\nRequired behaviours: '+j(BEHAVIOURS);
const jsonOnly='Return a single JSON object only, no commentary or code fences. Do not use any tools. ';
export async function runWorkflow({ai,assess,requirement,save=async()=>{},progress=()=>{},maxAttempts=3}) {
  const summary={status:'failed',planAttempts:[],suiteAttempts:[]};
  let plan,acceptedPlan=false,feedback=[];
  for(let n=1;n<=maxAttempts;n++){
    const attempt={attempt:n};summary.planAttempts.push(attempt);
    progress('[1/5] PLAN — attempt '+n+'/'+maxAttempts);
    try {
      plan=validatePlan(await ai.call('lab-plan',jsonOnly+
        'Create 4–8 nonredundant test cases. Assign each required behaviour as primary coverage exactly once. Combine closely related checks, but ensure independent cases. No proposed features. Schema example (not a complete plan): '+j(schemaPlan)+
        '\nScope: '+requirement+'\n'+context+'\nAllowed input values: '+j(INPUTS)+'\nFeedback from previous attempt: '+j(feedback)));
      attempt.plan=plan;
      progress('  Candidate: '+plan.cases.length+' cases');
      progress('[2/5] REVIEW PLAN');
      const review=validateReview(await ai.call('lab-plan-review',jsonOnly+
        'Review correctness, gaps, unnecessary overlap and whether the explicit expected results match the fixture. Approve only if no material issues. Schema: '+j(schemaReview)+'\n'+context+'\nPlan: '+j(plan)));
      attempt.review=review;
      progress(review.approved?'  PASS: plan accepted':'  REJECTED: '+review.issues.join('; '));
      if(review.approved){acceptedPlan=true;break;}
      feedback=review.issues;
    } catch(e){feedback=[String(e.message).slice(0,600)];attempt.error=feedback[0];progress('  ERROR: '+feedback[0]);}
    await save('progress.json',summary);
  }
  if(!acceptedPlan){summary.blocker='Plan did not pass review within the revision limit';return summary;}
  summary.plan=plan;await save('plan.json',plan);
  feedback=[];
  for(let n=1;n<=maxAttempts;n++){
    const attempt={attempt:n};summary.suiteAttempts.push(attempt);
    progress('[3/5] '+(n===1?'GENERATE':'HEAL')+' — attempt '+n+'/'+maxAttempts);
    try{
      const suite=validateSuite(await ai.call(n===1?'lab-generate':'lab-heal',jsonOnly+
        'Implement every approved case exactly once. Allowed actions: fillName(value), clickAdd, assertNames(value=array of exact item strings in order), assertInput(value=exact string). Values must be drawn from '+j(INPUTS)+
        '. Verify each declared behaviour using explicit assertions after the relevant action. No code, external commands, paths or selectors. Maximum 12 steps per case. Schema example: '+j(schemaSuite)+'\n'+context+'\nPlan: '+j(plan)+'\nFeedback: '+j(feedback)),plan);
      attempt.suite=suite;
      progress('  Candidate: '+suite.cases.length+' tests');
      progress('[4/5] ARCHITECTURE — reusable business steps');
      const architecture=validateArchitecture(await ai.call('lab-suite-architect',jsonOnly+
        'Analyze the entire candidate suite. Identify shared static operations, parameterized operations, repeated add workflows, reusable assertions, setup and test data. The exporter maps these to typed page objects, shared steps, workflows, assertions, fixtures and per-case JSON. Do not generate code, paths or additional actions. Group each case into consecutive business blocks of actions followed by assertions; never move, omit, duplicate or alter an action. Each block specifies the one-based inclusive index of its last original action using through. Start each next block immediately after the previous one. All actions must be covered exactly once. Use descriptive short titles. Schema: {"cases":[{"id":"T01","blocks":[{"title":"Add expert and verify result","through":4}]}]}. Return one entry per case.\nPlan: '+j(plan)+'\nCandidate: '+j(suite)),plan,suite);
      attempt.architecture=architecture;
      const compiled=compileArchitecture(plan,suite,architecture);
      attempt.dependencies=compiled.dependencies;
      progress('  PASS: business blocks and common operations validated');
      progress('  Reviewing generated test definitions and architecture');
      const review=validateReview(await ai.call('lab-code-review',jsonOnly+
        'Review every exact test step and architecture block for each declared behaviour. Reject redundant steps, weak business step organization, ineffective assertions or false positives. Exact text checks preserve whitespace. Approve only if all required assertions are sound. Review schema: '+j(schemaReview)+'\n'+context+'\nPlan: '+j(plan)+'\nSuite: '+j(suite)+'\nArchitecture: '+j(architecture)+'\nShared operation consumers: '+j(compiled.dependencies)));
      attempt.review=review;
      progress(review.approved?'  PASS: test definitions accepted':'  REJECTED: '+review.issues.join('; '));
      progress('[5/5] VALIDATE — baseline and mutations');
      // Execute only schema-validated data through our fixed runner, never model-produced code.
      let checks;
      try { checks=await assess(plan,suite); }
      catch(e){summary.blocker='Browser execution infrastructure: '+String(e.message).slice(0,600);return summary;}
      attempt.checks=checks;
      progress('  Baseline: '+checks.baseline.filter(x=>x.passed).length+'/'+checks.baseline.length+' passed');
      progress('  Mutations: '+checks.mutations.filter(x=>x.killed).length+'/'+checks.mutations.length+' detected');
      for(const mutant of checks.mutations.filter(x=>!x.killed)) progress('  MISSED: '+mutant.behaviour+' ('+mutant.id+')');
      const failing=checks.baseline.filter(x=>!x.passed);
      if(failing.some(x=>x.kind!=='assertion')){
        summary.blocker='Baseline execution error; human investigation required';
        return summary;
      }
      if(failing.length){
        const diagnosis=await ai.call('lab-failure-analyst',jsonOnly+
          'Classify baseline failures. Schema: {"classification":"test-defect|application-defect|uncertain","explanation":"short evidence-based explanation"}. Use exactly one classification. Do not conceal application defects.\n'+context+'\nPlan: '+j(plan)+'\nSuite: '+j(suite)+'\nObserved failures: '+j(failing));
        attempt.diagnosis=diagnosis;
        progress('  Failure analyst: '+String(diagnosis?.classification??'invalid response'));
        if(!diagnosis || !['test-defect','application-defect','uncertain'].includes(diagnosis.classification) || typeof diagnosis.explanation!=='string' || diagnosis.explanation.length>500 || diagnosis.classification!=='test-defect'){
          summary.blocker='Application defect or unresolved diagnosis; manual decision required';
          return summary;
        }
      }
      feedback=[...review.issues,...(attempt.diagnosis?[attempt.diagnosis.explanation]:[]),
        ...checks.baseline.filter(x=>!x.passed).map(x=>'Baseline '+x.id+': '+x.message),
        ...checks.mutations.filter(x=>!x.killed).map(x=>'Coverage '+x.behaviour+' in '+x.id+' did not detect the corresponding injected defect; assert the actual behaviour more precisely.')];
      if(review.approved&&checks.passed){
        summary.status='accepted';summary.suite=suite;summary.architecture=architecture;summary.dependencies=compiled.dependencies;summary.checks=checks;
        progress('  PASS: all acceptance gates satisfied');
        await save('suite.json',suite);
        await save('architecture.json',architecture);
        return summary;
      }
    } catch(e){feedback=[String(e.message).slice(0,600)];attempt.error=feedback[0];progress('  ERROR: '+feedback[0]);}
    await save('progress.json',summary);
  }
  summary.blocker='Suite did not pass review and mutation gates within the revision limit';
  return summary;
}

export function lastMeasurement(summary) {
  const attempt=summary.suiteAttempts?.findLast(a=>a.checks)??null;
  return {checks:summary.checks??attempt?.checks??null,attempt:attempt?.attempt??null};
}
