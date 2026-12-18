import assert from 'node:assert/strict';
import {validatePlan,validateSuite} from './policy.mjs';

const exactKeys = (object,keys,label) => {
  assert(object && typeof object==='object' && !Array.isArray(object),label+' must be an object');
  assert.deepEqual(Object.keys(object).sort(),[...keys].sort(),label+': unexpected fields');
};
const isAssertion = step => step.action.startsWith('assert');

// Group all original actions in order. A block must have actions followed by
// assertions: no reordering, dropping, or inventing executable operations.
export function validateArchitecture(architecture,plan,suite) {
  validatePlan(plan);validateSuite(suite,plan);
  exactKeys(architecture,['cases'],'architecture');
  assert(Array.isArray(architecture.cases),'Missing architecture cases');
  assert.deepEqual(architecture.cases.map(c=>c.id).sort(),suite.cases.map(c=>c.id).sort(),'Architecture must cover each case once');
  for(const entry of architecture.cases) {
    exactKeys(entry,['id','blocks'],'architecture case');
    const steps=suite.cases.find(c=>c.id===entry.id).steps;
    assert(Array.isArray(entry.blocks)&&entry.blocks.length>0&&entry.blocks.length<=6,'Invalid block count');
    let start=0;
    for(const block of entry.blocks) {
      exactKeys(block,['title','through'],'business step');
      assert(typeof block.title==='string'&&block.title.trim().length>0&&block.title.length<=100&&!/[\x00-\x1f\x7f]/.test(block.title),'Invalid step title');
      assert(Number.isInteger(block.through)&&block.through>start&&block.through<=steps.length,'Invalid step boundary');
      const slice=steps.slice(start,block.through);
      const firstAssertion=slice.findIndex(isAssertion);
      assert(firstAssertion>0&&slice.slice(firstAssertion).every(isAssertion),'Each block must contain actions followed by assertions');
      start=block.through;
    }
    assert.equal(start,steps.length,'Architecture did not cover all actions');
  }
  return architecture;
}

// Reference and legacy runs use deterministic grouping, not a fictional AI call.
export function defaultArchitecture(plan,suite) {
  const cases=suite.cases.map(c=>{
    const blocks=[];
    for(let i=0;i<c.steps.length;i++) {
      if(isAssertion(c.steps[i])&&(i===c.steps.length-1||!isAssertion(c.steps[i+1]))) {
        blocks.push({title:'Verify '+plan.cases.find(p=>p.id===c.id).objective.slice(0,75).replace(/[\x00-\x1f\x7f]/g,' ')+' ('+(blocks.length+1)+')',through:i+1});
      }
    }
    return {id:c.id,blocks};
  });
  return validateArchitecture({cases},plan,suite);
}

// Common operation catalogue is deterministic and bounded to the fixture.
// Consume contiguous fill/click pairs without moving assertions.
export function compileOperations(steps) {
  const operations=[];
  for(let i=0;i<steps.length;) {
    if(steps[i].action==='fillName'&&steps[i+1]?.action==='clickAdd') {
      const values=[];
      while(steps[i]?.action==='fillName'&&steps[i+1]?.action==='clickAdd') {
        values.push(steps[i].value);i+=2;
      }
      operations.push(values.length===1?{operation:'addName',value:values[0]}:{operation:'addNames',value:values});
    } else {
      const step=steps[i++];
      operations.push({operation:step.action,...(Object.hasOwn(step,'value')?{value:step.value}:{})});
    }
  }
  return operations;
}
export function compileArchitecture(plan,suite,architecture) {
  validateArchitecture(architecture,plan,suite);
  const cases=architecture.cases.map(c=>{
    const steps=suite.cases.find(x=>x.id===c.id).steps;
    let start=0;
    const blocks=c.blocks.map(b=>{
      const operations=compileOperations(steps.slice(start,b.through));start=b.through;
      return {title:b.title,operations};
    });
    return {id:c.id,blocks};
  });
  const dependencies={};
  for(const c of cases) for(const b of c.blocks) for(const op of b.operations) {
    const ids=dependencies[op.operation]??=[];
    if(!ids.includes(c.id))ids.push(c.id);
  }
  return {cases,dependencies};
}
