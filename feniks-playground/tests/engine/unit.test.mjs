import test from 'node:test';
import assert from 'node:assert/strict';
import {REFERENCE_PLAN,REFERENCE_SUITE,validatePlan,validateSuite,validateReview,MUTANTS,FIXTURE} from '../../src/policy.mjs';
import {checkPermissions,parseEvents,AGENTS} from '../../src/feniks.mjs';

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
