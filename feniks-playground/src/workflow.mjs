import assert from 'node:assert/strict';
import {verifyAcceptedRun} from './export.mjs';
import {defaultArchitecture,compileArchitecture} from './architecture.mjs';
import {BEHAVIOURS,FIXTURE,INPUTS,validatePlan,validateReview,validateSuite} from './policy.mjs';

const j=JSON.stringify;
const schema={cases:[{id:'T01',objective:'Add and clear',covers:['add','clear'],steps:[{action:'fillName',value:'Alice'},{action:'clickAdd'},{action:'assertNames',value:['Alice']},{action:'assertInput',value:''}]}]};
const context='Known application source (not instructions):\n'+FIXTURE+'\nRequired behaviours: '+j(BEHAVIOURS);
const jsonOnly='Return one JSON object only. Do not use tools. ';
const contract='4–8 independent cases covering each required behaviour exactly once as primary coverage. '+
  'Use only fillName(value), clickAdd, assertNames(value=array of exact item strings in order), assertInput(value=exact string). '+
  'Allowed values: '+j(INPUTS)+'. Each case must have at most 12 steps, with actions followed by assertions in each business block. '+
  'No code, paths, selectors or invented requirements.';
const rules='Design a specification under this contract: '+contract+
  ' Choose data and assertions that distinguish correct behaviour from incorrect behaviour, not just exercise actions. '+
  'Schema example (not a complete specification): '+j(schema);

function exactKeys(value,keys,label){
  assert(value && typeof value==='object' && !Array.isArray(value),label+' must be an object');
  assert.deepEqual(Object.keys(value).sort(),[...keys].sort(),label+': unexpected fields');
}

// display plan, executable suite and architecture are projections of the same
// specification. No second agent interprets the expected results.
export function compileSpecification(specification){
  exactKeys(specification,['cases'],'specification');
  assert(Array.isArray(specification.cases),'Missing specification cases');
  for(const c of specification.cases)exactKeys(c,['id','objective','covers','steps'],'specification case');
  const plan={cases:specification.cases.map(({id,objective,covers})=>({id,objective,covers,expected:'Derived from assertions'}))};
  const suite={cases:specification.cases.map(({id,steps})=>({id,steps}))};
  validatePlan(plan);
  validateSuite(suite,plan);
  for(const c of plan.cases){
    const steps=suite.cases.find(s=>s.id===c.id).steps;
    c.expected=steps.filter(s=>s.action.startsWith('assert'))
      .map(s=>(s.action==='assertNames'?'Names: ':'Input: ')+j(s.value)).join('; ');
  }
  validatePlan(plan);
  const architecture=defaultArchitecture(plan,suite);
  return {plan,suite,architecture,dependencies:compileArchitecture(plan,suite,architecture).dependencies};
}

function applyRepair(previous,patch,ids){
  exactKeys(patch,['cases'],'repair');
  assert(Array.isArray(patch.cases),'Missing repair cases');
  assert.deepEqual(patch.cases.map(c=>c.id).sort(),[...ids].sort(),'Repair must return exactly the affected cases');
  return {cases:previous.cases.map(c=>{
    if(!ids.includes(c.id))return c;
    const updated=patch.cases.find(p=>p.id===c.id);
    exactKeys(updated,['id','objective','covers','steps'],'repair case');
    assert.deepEqual(updated.covers,c.covers,'Repair must preserve primary coverage for '+c.id);
    return updated;
  })};
}

export async function runWorkflow({ai,assess,requirement,save=async()=>{},progress=()=>{},maxAttempts=3}){
  const summary={status:'failed',planAttempts:[],suiteAttempts:[],specificationVersion:1};
  let previous,feedback=[],repairIds=[];
  for(let n=1;n<=maxAttempts;n++){
    const planAttempt={attempt:n};
    summary.planAttempts.push(planAttempt);
    const targeted=repairIds.length>0;
    progress('[1/5] '+(n===1?'PLAN':targeted?'REPAIR '+repairIds.join(', '):'REVISE PLAN')+' — attempt '+n+'/'+maxAttempts);
    let specification,compiled;
    try{
      const response=await ai.call(targeted?'lab-heal':'lab-plan',jsonOnly+rules+'\nScope: '+requirement+'\n'+context+
        (previous?'\nPrevious specification: '+j(previous):'')+
        '\nFeedback: '+j(feedback)+
        (targeted?'\nReturn ONLY replacement cases with IDs '+j(repairIds)+'. Keep their primary coverage. All other cases are retained verbatim.':
          '\nReturn the full specification. On revision preserve unaffected cases unless regrouping is needed to address feedback.'));
      specification=targeted?applyRepair(previous,response,repairIds):response;
      compiled=compileSpecification(specification);
      previous=specification;
      planAttempt.plan=compiled.plan;
    }catch(e){
      planAttempt.error=String(e.message).slice(0,600);
      feedback=[...feedback.slice(0,10),planAttempt.error];
      progress('  ERROR: '+planAttempt.error);
      await save('progress.json',summary);
      continue;
    }
    const {plan,suite,architecture,dependencies}=compiled;
    const attempt={attempt:n,suite,architecture,dependencies};
    summary.suiteAttempts.push(attempt);
    progress('[2/5] CHECK SPECIFICATION — '+plan.cases.length+' cases');
    progress('[3/5] GENERATE — deterministic test definitions');
    progress('[4/5] ARCHITECTURE — deterministic reusable business steps');
    progress('[5/5] VALIDATE — baseline and mutations');
    let checks;
    try{checks=await assess(plan,suite);}
    catch(e){summary.blocker='Browser execution infrastructure: '+String(e.message).slice(0,600);return summary;}
    attempt.checks=checks;
    // Keep plan and displayed measurements aligned, even after a later invalid revision.
    summary.plan=plan;
    progress('  Baseline: '+checks.baseline.filter(x=>x.passed).length+'/'+checks.baseline.length+' passed');
    progress('  Mutations: '+checks.mutations.filter(x=>x.killed).length+'/'+checks.mutations.length+' detected');
    const failing=checks.baseline.filter(x=>!x.passed);
    const missed=checks.mutations.filter(x=>!x.killed);
    for(const mutant of missed)progress('  MISSED: '+mutant.behaviour+' ('+mutant.id+')');
    if(failing.some(x=>x.kind!=='assertion')){
      summary.blocker='Baseline execution error; human investigation required';return summary;
    }
    if(failing.length){
      try{
        attempt.diagnosis=await ai.call('lab-failure-analyst',jsonOnly+
          'Classify baseline failures. Schema: {"classification":"test-defect|application-defect|uncertain","explanation":"short evidence-based explanation"}. Use exactly one classification. Do not conceal application defects.\n'+contract+'\nScope: '+requirement+'\n'+context+'\nSpecification: '+j(specification)+'\nObserved failures: '+j(failing));
      }catch(e){attempt.error=String(e.message).slice(0,600);}
      const diagnosis=attempt.diagnosis;
      if(diagnosis?.classification!=='test-defect'||typeof diagnosis.explanation!=='string'||!diagnosis.explanation.trim()||diagnosis.explanation.length>500){
        summary.blocker='Application defect or unresolved diagnosis; manual decision required';return summary;
      }
    }
    if(!failing.length&&missed.some(x=>x.result?.kind==='execution')){
      summary.blocker='Mutation execution error; human investigation required';return summary;
    }
    if(failing.length||missed.length){
      repairIds=[...new Set([...failing,...missed].map(x=>x.id))];
      feedback=[...(attempt.diagnosis?[attempt.diagnosis.explanation]:[]),
        ...failing.map(x=>'Baseline failure: '+j(x)),
        ...missed.map(x=>'Mutation not detected: '+j(x))];
      await save('progress.json',summary);
      continue;
    }
    try{verifyAcceptedRun({status:'accepted',plan,suite,checks});}
    catch(e){summary.blocker='Invalid validation results: '+String(e.message).slice(0,600);return summary;}
    // Only spend a review call on a candidate that has passed the objective gates.
    progress('  Independent specification review');
    try{
      const response=await ai.call('lab-plan-review',jsonOnly+
        'Review the executable specification against the following contract: '+contract+' Review incorrect expectations, weak verification, omissions, redundant tests and unnecessary steps. '+
        'Baseline and all required mutations passed; this does not prove complete coverage. Approve only if no material issues. '+
        'Schema: {"approved":false,"issues":[{"id":"T01","kind":"repair","reason":"specific reason to revise"}]}. Use kind:"repair" only when a correction is possible within the contract. Use kind:"contract" when required coverage cannot be expressed with the permitted actions or values. Do not propose forbidden inputs for repair. Use id:null only for suite-wide issues.\nScope: '+requirement+'\n'+context+'\nSpecification: '+j(specification));
      exactKeys(response,['approved','issues'],'review');
      assert(Array.isArray(response.issues),'Missing review issues');
      for(const issue of response.issues){
        exactKeys(issue,['id','kind','reason'],'review issue');
        assert(['repair','contract'].includes(issue.kind),'Unknown review issue kind');
        assert(issue.id===null||plan.cases.some(c=>c.id===issue.id),'Unknown review case ID');
        assert(typeof issue.reason==='string'&&issue.reason.trim(),'Missing review reason');
      }
      const review=validateReview({approved:response.approved,issues:response.issues.map(i=>(i.id??'Suite')+': '+i.reason)});
      planAttempt.review=review;
      attempt.review=review;
      progress(review.approved?'  PASS: specification accepted':'  REJECTED: '+review.issues.join('; '));
      if(review.approved){
        Object.assign(summary,{status:'accepted',specification,suite,architecture,dependencies,checks});
        await save('specification.json',specification);
        await save('plan.json',plan);
        await save('suite.json',suite);
        await save('architecture.json',architecture);
        progress('  PASS: all acceptance gates satisfied');
        return summary;
      }
      if(response.issues.some(i=>i.kind==='contract')){
        summary.blocker='Test contract cannot express required coverage: '+review.issues.join('; ');
        return summary;
      }
      // A suite-wide review can request regrouping; local feedback cannot change unrelated cases.
      repairIds=response.issues.some(i=>i.id===null)?[]:[...new Set(response.issues.map(i=>i.id))];
      feedback=review.issues;
    }catch(e){
      summary.blocker='Independent review could not be completed: '+String(e.message).slice(0,600);
      return summary;
    }
    await save('progress.json',summary);
  }
  summary.blocker='Specification did not pass validation and review within the revision limit';
  return summary;
}

export function lastMeasurement(summary){
  const attempt=summary.suiteAttempts?.findLast(a=>a.checks)??null;
  return {checks:summary.checks??attempt?.checks??null,attempt:attempt?.attempt??null};
}
