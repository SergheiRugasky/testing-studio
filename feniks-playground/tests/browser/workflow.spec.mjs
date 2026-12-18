import {test,expect} from '@playwright/test';
import {assess} from '../../src/browser.mjs';
import {runWorkflow} from '../../src/workflow.mjs';
import {original,repaired} from '../order-regression.mjs';

test('recorded failure is repaired without regenerating unaffected tests',async()=>{
  test.setTimeout(120000);
  const calls=[];
  const ai={async call(role){
    calls.push(role);
    if(role==='lab-plan')return structuredClone(original);
    if(role==='lab-heal')return {cases:[structuredClone(repaired)]};
    if(role==='lab-plan-review')return {approved:true,issues:[]};
    throw Error('Unexpected agent: '+role);
  }};
  const result=await runWorkflow({ai,assess,requirement:'Synthetic expert register'});
  expect(result.status,result.blocker).toBe('accepted');
  expect(calls).toEqual(['lab-plan','lab-heal','lab-plan-review']);
  expect(result.suiteAttempts).toHaveLength(2);
  expect(result.suiteAttempts[0].checks.baseline.every(c=>c.passed)).toBe(true);
  expect(result.suiteAttempts[0].checks.mutations.filter(m=>!m.killed).map(m=>m.behaviour)).toEqual(['order']);
  expect(result.checks.baseline).toHaveLength(5);
  expect(result.checks.mutations.filter(m=>m.killed)).toHaveLength(8);
  expect(result.specification.cases.filter(c=>c.id!==repaired.id)).toEqual(original.cases.filter(c=>c.id!==repaired.id));
});
