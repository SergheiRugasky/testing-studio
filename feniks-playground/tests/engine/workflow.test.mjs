import test from 'node:test';
import assert from 'node:assert/strict';
import {REFERENCE_PLAN,REFERENCE_SUITE,BEHAVIOURS,INPUTS} from '../../src/policy.mjs';
import {original as recordedOriginal,repaired as recordedRepair} from '../order-regression.mjs';
import {compileSpecification,runWorkflow,lastMeasurement} from '../../src/workflow.mjs';

const reference=()=>({cases:REFERENCE_PLAN.cases.map(({id,objective,covers})=>({
  id,objective,covers:[...covers],steps:structuredClone(REFERENCE_SUITE.cases.find(c=>c.id===id).steps)
}))});
const approval={approved:true,issues:[]};
const checks=(plan,missed=[])=>({
  passed:missed.length===0,
  baseline:plan.cases.map(c=>({id:c.id,passed:true})),
  mutations:Object.keys(BEHAVIOURS).map(behaviour=>({
    behaviour,id:plan.cases.find(c=>c.covers.includes(behaviour)).id,killed:!missed.includes(behaviour)
  }))
});
function scripted(queue){
  const calls=[];
  return {calls,ai:{async call(role,prompt){
    calls.push({role,prompt});
    const next=queue.shift();
    assert(next,'Unexpected model call: '+role);
    assert.equal(role,next[0]);
    return structuredClone(next[1]);
  }}};
}

test('one specification produces plan, tests and valid architecture with no generation or architect call',async()=>{
  const messages=[];
  const {ai,calls}=scripted([['lab-plan',reference()],['lab-plan-review',approval]]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>checks(plan),progress:m=>messages.push(m)});
  assert.equal(result.status,'accepted');
  assert.equal(calls.length,2);
  for(const call of calls)assert(call.prompt.includes('Allowed values: '+JSON.stringify(INPUTS)));
  assert.deepEqual(result.suite,REFERENCE_SUITE);
  assert.deepEqual(result.plan.cases[0].expected,'Names: ["Alice"]; Input: ""');
  assert.deepEqual(result.architecture,compileSpecification(result.specification).architecture);
  for(const name of ['[1/5] PLAN','[2/5] CHECK','[3/5] GENERATE','[4/5] ARCHITECTURE','[5/5] VALIDATE','all acceptance gates satisfied'])
    assert(messages.some(m=>m.includes(name)),name);
});

// Regression from the December 18 run: Alice, Bob, Alice is unchanged by
// reversal. The next recorded candidate used Alice, Bob, Charlie, Alice and
// passed 8/8 mutations, but the old reviewer rejected the outdated prose plan.
test('recorded order mutation can repair only the affected specification case',async()=>{
  const original=structuredClone(recordedOriginal);
  const repaired=structuredClone(recordedRepair);
  const order=original.cases.find(c=>c.id===repaired.id);
  const {ai,calls}=scripted([['lab-plan',original],['lab-heal',{cases:[repaired]}],['lab-plan-review',approval]]);
  let measured=0;
  const result=await runWorkflow({ai,requirement:'test',assess:async(plan,suite)=>{
    const candidate=suite.cases.find(c=>c.id===order.id);
    // Replay the measured order miss and then its successful correction.
    assert.deepEqual(candidate.steps,measured===0?order.steps:repaired.steps);
    return checks(plan,measured++===0?['order']:[]);
  }});
  assert.equal(result.status,'accepted');
  assert.equal(calls.length,3);
  assert.equal(measured,2);
  assert.match(calls[1].prompt,/Previous specification/);
  assert.match(calls[1].prompt,/Mutation not detected.*order/);
  assert.deepEqual(result.specification.cases.filter(c=>c.id!==order.id),original.cases.filter(c=>c.id!==order.id));
  assert.match(result.plan.cases.find(c=>c.id===order.id).expected,/Names: \["Alice","Bob","Charlie","Alice"\]/);
  assert.equal(result.architecture.cases.find(c=>c.id===order.id).blocks[0].through,repaired.steps.length);
});

test('reject invalid grouping and forbidden actions before browser execution',()=>{
  const spec=reference();
  spec.cases[0].steps.unshift({action:'assertNames',value:[]});
  assert.throws(()=>compileSpecification(spec),/actions followed by assertions/);
  const illegal=reference();
  illegal.cases[0].steps[0]={action:'eval',value:'alert(1)'};
  assert.throws(()=>compileSpecification(illegal),/Forbidden action/);
});

test('repair cannot change unaffected cases or primary coverage',async()=>{
  for(const invalid of [{cases:reference().cases},{cases:[{...reference().cases[2],covers:['order']}]}]){
    const {ai,calls}=scripted([['lab-plan',reference()],['lab-heal',invalid]]);
    let measured=0;
    const result=await runWorkflow({ai,requirement:'test',maxAttempts:2,assess:async plan=>{measured++;return checks(plan,['trim']);}});
    assert.equal(result.status,'failed');
    assert.equal(measured,1);
    assert.equal(calls.length,2);
    assert.match(result.planAttempts[1].error,/affected cases|primary coverage/);
    assert.equal(lastMeasurement(result).attempt,1);
  }
});

test('review can request a specification revision without a separate suite interpretation',async()=>{
  const {ai,calls}=scripted([['lab-plan',reference()],['lab-plan-review',{approved:false,issues:[{id:null,kind:'repair',reason:'Improve case design'}]}],['lab-plan',reference()],['lab-plan-review',approval]]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>checks(plan)});
  assert.equal(result.status,'accepted');
  assert.equal(calls.length,4);
  assert.match(calls[2].prompt,/Improve case design/);
});

test('local review feedback repairs only the named case',async()=>{
  const original=reference();
  const patch={cases:[structuredClone(original.cases[2])]};
  patch.cases[0].objective='Check exact trimmed text';
  const {ai,calls}=scripted([
    ['lab-plan',original],['lab-plan-review',{approved:false,issues:[{id:'T03',kind:'repair',reason:'Clarify the objective'}]}],
    ['lab-heal',patch],['lab-plan-review',approval]
  ]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>checks(plan)});
  assert.equal(result.status,'accepted');
  assert.match(calls[2].prompt,/Return ONLY replacement cases with IDs \["T03"\]/);
  assert.deepEqual(result.specification.cases.filter(c=>c.id!=='T03'),original.cases.filter(c=>c.id!=='T03'));
});

test('internal whitespace review can be repaired under the same test contract',async()=>{
  const original=reference();
  const trim=original.cases.find(c=>c.id==='T03');
  const repaired=structuredClone(trim);
  trim.steps=[{action:'fillName',value:'  Alice  '},{action:'clickAdd'},{action:'assertNames',value:['Alice']}];
  const {ai,calls}=scripted([
    ['lab-plan',original],
    ['lab-plan-review',{approved:false,issues:[{id:'T03',kind:'repair',reason:'Verify internal whitespace is preserved'}]}],
    ['lab-heal',{cases:[repaired]}],
    ['lab-plan-review',approval]
  ]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>checks(plan)});
  assert.equal(result.status,'accepted');
  for(const call of calls)assert(call.prompt.includes('Allowed values: '+JSON.stringify(INPUTS)));
  assert.deepEqual(result.suite.cases.find(c=>c.id==='T03').steps,repaired.steps);
  assert.deepEqual(result.specification.cases.filter(c=>c.id!=='T03'),original.cases.filter(c=>c.id!=='T03'));
});

test('unrepresentable coverage stops without calling healer',async()=>{
  const {ai,calls}=scripted([
    ['lab-plan',reference()],
    ['lab-plan-review',{approved:false,issues:[{id:'T03',kind:'contract',reason:'Required input is not permitted'}]}]
  ]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>checks(plan)});
  assert.equal(result.status,'failed');
  assert.match(result.blocker,/Test contract cannot express required coverage/);
  assert.equal(calls.length,2);
  assert.equal(result.suiteAttempts.length,1);
});

test('invalid model output stops after bounded attempts without execution',async()=>{
  let calls=0;
  const result=await runWorkflow({ai:{async call(){calls++;return {};}},assess:async()=>assert.fail('must not execute'),requirement:'test'});
  assert.equal(result.status,'failed');
  assert.equal(calls,3);
  assert.equal(result.suiteAttempts.length,0);
});

test('application defect stops the revision loop',async()=>{
  const {ai,calls}=scripted([['lab-plan',reference()],['lab-failure-analyst',{classification:'application-defect',explanation:'Fixture does not satisfy requirements.'}]]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>{
    const measured=checks(plan);
    measured.passed=false;
    measured.baseline[0]={id:'T01',passed:false,kind:'assertion',message:'wrong value'};
    return measured;
  }});
  assert.equal(calls.length,2);
  assert.equal(result.status,'failed');
  assert.match(result.blocker,/Application defect/);
});

test('partial validation results cannot be accepted',async()=>{
  const {ai,calls}=scripted([['lab-plan',reference()]]);
  const result=await runWorkflow({ai,requirement:'test',assess:async plan=>{
    const measured=checks(plan);
    measured.mutations.pop();
    return measured;
  }});
  assert.equal(calls.length,1);
  assert.equal(result.status,'failed');
  assert.match(result.blocker,/Mutation coverage incomplete/);
});

test('failed revision preserves last measured candidate',()=>{
  const measurement={baseline:[{passed:true}],mutations:[{killed:false}]};
  const summary={status:'failed',suiteAttempts:[{attempt:1,checks:measurement},{attempt:2,error:'invalid model response'}]};
  assert.deepEqual(lastMeasurement(summary),{checks:measurement,attempt:1});
  assert.deepEqual(lastMeasurement({status:'failed'}),{checks:null,attempt:null});
});
