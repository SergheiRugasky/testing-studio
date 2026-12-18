import test from 'node:test';
import assert from 'node:assert/strict';
import { runEvidence, stagesFor, stepPhase } from '../src/app/core/workspace.ts';

const plan = {cases:[{id:'T01',objective:'Add expert',covers:['add'],expected:'Alice'}]};
const suite = {cases:[{id:'T01',steps:[{action:'fillName',value:'Alice'}]}]};
const checks = {passed:true,baseline:[{id:'T01',passed:true}],mutations:[{behaviour:'add',id:'T01',killed:true}]};
test('accepted run uses final artifacts and recorded agent times',()=>{
  const summary={status:'accepted',plan,suite,checks,planAttempts:[{attempt:1,review:{approved:true,issues:[]}}],suiteAttempts:[{attempt:1,review:{approved:true,issues:[]}}],usage:[{role:'lab-plan',elapsedMs:37100},{role:'lab-generate',elapsedMs:32000},{role:'lab-code-review',elapsedMs:26200}]};
  const result=stagesFor(summary);
  assert(result.every(x=>x.good));
  assert.equal(result[2].detail,'58.2 s · 1 attempt(s)');
  assert.equal(runEvidence(summary).suite,suite);
});
test('failed candidate uses steps matching last measured checks, not later unmeasured steps',()=>{
  const failedChecks={...checks,passed:false,mutations:[{behaviour:'add',id:'T01',killed:false}]};
  const summary={status:'failed',plan,suiteAttempts:[{attempt:1,suite,checks:failedChecks},{attempt:2,suite:{cases:[]},error:'failed'}]};
  const result=runEvidence(summary);
  assert.equal(result.suite,suite);
  assert.equal(result.checks,failedChecks);
  assert.match(result.label,/attempt 1/);
  assert.equal(stagesFor(summary)[3].status,'Failed');
});
test('reference skips AI stages and retains measured results',()=>{
  const result=stagesFor({status:'accepted',mode:'deterministic self-test',plan,suite,checks});
  assert.deepEqual(result.map(x=>x.status),['Skipped','Skipped','Skipped','Passed']);
});
test('missing evidence is not reported as passing',()=>{
  const result=stagesFor({status:'failed'});
  assert(result.every(x=>!x.good));
  assert.equal(result[3].status,'Not run');
  assert.equal(runEvidence({status:'failed'}).checks,undefined);
});
test('step phases preserve assertion distinction',()=>{
  assert.equal(stepPhase({action:'assertNames'}),'Assert');
  assert.equal(stepPhase({action:'fillName'}),'Act');
});

test('architecture and failed exported project are visible in modern runs',()=>{
  const result=stagesFor({status:'failed',architectureVersion:1,architecture:{cases:[{id:'T01',blocks:[{title:'Verify',through:2}]}]},checks,projectValidation:{passed:false,exitCode:1}});
  assert.equal(result.length,5);
  assert.equal(result[3].id,'architecture');
  assert.equal(result[3].status,'Organized');
  assert.equal(result[4].status,'Failed');
  assert.equal(result[4].good,false);
});

import {deliverProject} from '../src/app/core/project-delivery.ts';

function memoryFolder() {
  const folders=new Map(), files=new Map();
  return {
    folders,files,
    async getDirectoryHandle(name, options) {
      if(files.has(name))throw new DOMException('File exists','TypeMismatchError');
      if(!folders.has(name)){
        if(!options?.create)throw new DOMException('Missing','NotFoundError');
        folders.set(name,memoryFolder());
      }
      return folders.get(name);
    },
    async getFileHandle(name, options) {
      if(folders.has(name))throw new DOMException('Folder exists','TypeMismatchError');
      if(!files.has(name)){
        if(!options?.create)throw new DOMException('Missing','NotFoundError');
        files.set(name,'');
      }
      return {async createWritable(){return {
        async write(content){files.set(name,content);},async close(){},async abort(){}
      };}};
    }
  };
}
test('browser delivery writes exact project files under new timestamp directory',async()=>{
  const folder=memoryFolder(), id='2025-01-01T00-00-00-000Z';
  await deliverProject(folder,id,{'package.json':'{}','tests/T01.spec.ts':'// test'});
  const output=folder.folders.get(id);
  assert.equal(output.files.get('package.json'),'{}');
  assert.equal(output.folders.get('tests').files.get('T01.spec.ts'),'// test');
  await assert.rejects(deliverProject(folder,id,{'package.json':'changed'}),/already exists/);
  assert.equal(output.files.get('package.json'),'{}');
});
test('browser delivery rejects traversal before creating a directory',async()=>{
  const folder=memoryFolder(), id='2025-01-01T00-00-00-000Z';
  await assert.rejects(deliverProject(folder,id,{'../outside':'bad'}),/Invalid project/);
  await assert.rejects(deliverProject(folder,'../outside',{'package.json':'{}'}),/Invalid run ID/);
  assert.equal(folder.folders.size,0);
});
