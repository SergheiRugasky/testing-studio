import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REFERENCE_PLAN, REFERENCE_SUITE, BEHAVIOURS, FIXTURE } from '../../src/policy.mjs';
import { verifyAcceptedRun, selectAcceptedRun } from '../../src/export.mjs';
import {renderProject,exportProject,publishProject,validateOutputFolder} from '../../src/project-export.mjs';
import {defaultArchitecture,validateArchitecture,compileArchitecture} from '../../src/architecture.mjs';

function accepted() {
  const plan = structuredClone(REFERENCE_PLAN);
  return {
    status: 'accepted', plan, suite: structuredClone(REFERENCE_SUITE),
    checks: {
      passed: true,
      baseline: plan.cases.map(item => ({id:item.id,passed:true})),
      mutations: Object.keys(BEHAVIOURS).map(behaviour => ({
        behaviour,id:plan.cases.find(item=>item.covers.includes(behaviour)).id,killed:true
      }))
    }
  };
}
async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'feniks-export-'));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  return root;
}
async function writeRun(root, id, summary) {
  const dir = path.join(root,'artifacts','runs',id);
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'summary.json'),JSON.stringify(summary));
  return dir;
}

test('organized export emits one data file and spec per scenario',()=>{
  const files=renderProject(REFERENCE_PLAN,REFERENCE_SUITE);
  assert.equal([...files.keys()].filter(x=>/^tests\//.test(x)).length,REFERENCE_PLAN.cases.length);
  assert.equal([...files.keys()].filter(x=>/^test-data\//.test(x)).length,REFERENCE_PLAN.cases.length);
  const specs=[...files].filter(([k])=>k.startsWith('tests/')).map(([,v])=>v).join('\n');
  assert.match(specs,/test.step/);
  assert(!specs.includes('name.fill('));
  assert(!specs.includes('test.skip'));
  assert.match(files.get('assertions/expert.assertions.ts'),/allTextContents\(\)\)\.toEqual\(expected\)/);
  assert.match(files.get('assertions/expert.assertions.ts'),/inputValue\(\)\)\.toBe\(expected\)/);
  assert.match(files.get('fixtures/expert-register.fixture.ts'),/route\.abort/);
  assert(Object.values(JSON.parse(files.get('test-data/T03.json'))).includes('  Alice  Smith  '));
  assert(Object.values(JSON.parse(files.get('test-data/T03.json'))).some(v=>Array.isArray(v)&&v.includes('Alice  Smith')));
  assert(Object.values(JSON.parse(files.get('test-data/T04.json'))).includes('<b>bold</b>'));
  assert(files.has('workflows/expert.workflow.ts'));
  assert(files.has('steps/expert.steps.ts'));
  assert(!files.has('utils/unused.ts'));
});
test('encode titles safely and reject unrecognised actions',()=>{
  const plan=structuredClone(REFERENCE_PLAN);
  plan.cases[0].objective='a"); process.exit(); //';
  const text=renderProject(plan,REFERENCE_SUITE).get('tests/T01.spec.ts');
  assert(text.includes(JSON.stringify('T01: '+plan.cases[0].objective)));
  const invalid=structuredClone(REFERENCE_SUITE);
  invalid.cases[0].steps[0]={action:'evaluate',value:'bad'};
  assert.throws(()=>renderProject(plan,invalid));
});
test('architecture blocks cannot drop actions, reorder or split assertions',()=>{
  const original=defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
  validateArchitecture(original,REFERENCE_PLAN,REFERENCE_SUITE);
  for(const mutate of [
    value=>value.cases.pop(),
    value=>value.cases[0].blocks[0].through=2,
    value=>value.cases[0].blocks[0].through=3,
    value=>value.cases[0].blocks[0].command='dir'
  ]){
    const architecture=structuredClone(original);mutate(architecture);
    assert.throws(()=>validateArchitecture(architecture,REFERENCE_PLAN,REFERENCE_SUITE));
  }
});
test('compiled operations expand to the exact original action sequence',()=>{
  const architecture=defaultArchitecture(REFERENCE_PLAN,REFERENCE_SUITE);
  const compiled=compileArchitecture(REFERENCE_PLAN,REFERENCE_SUITE,architecture);
  for(const c of compiled.cases){
    const expanded=c.blocks.flatMap(b=>b.operations.flatMap(op=>{
      const add=value=>[{action:'fillName',value},{action:'clickAdd'}];
      if(op.operation==='addName')return add(op.value);
      if(op.operation==='addNames')return op.value.flatMap(add);
      return [{action:op.operation,...(Object.hasOwn(op,'value')?{value:op.value}:{})}];
    }));
    assert.deepEqual(expanded,REFERENCE_SUITE.cases.find(x=>x.id===c.id).steps);
  }
  assert(compiled.dependencies.addName.length>1);
  assert(compiled.dependencies.addNames.length>1);
  assert(compiled.dependencies.clickAdd.includes('T05'));
});
test('verify accepted status, baseline and each mutation owner',()=>{
  verifyAcceptedRun(accepted());
  for(const mutate of [
    summary=>summary.status='failed',
    summary=>summary.checks.baseline.pop(),
    summary=>summary.checks.baseline[0].passed=false,
    summary=>summary.checks.mutations.pop(),
    summary=>summary.checks.mutations[0].killed=false,
    summary=>summary.checks.mutations[0].id='T99'
  ]) {
    const summary=accepted();
    mutate(summary);
    assert.throws(()=>verifyAcceptedRun(summary));
  }
});

test('project export is repeatable and protects edited files',async t=>{
  const dir=await temporary(t);
  const a=await exportProject(dir,accepted());
  const b=await exportProject(dir,accepted());
  assert.deepEqual(a,b);
  assert.equal(await fs.readFile(path.join(a.dir,'fixtures/expert-register.html'),'utf8'),FIXTURE);
  const spec=path.join(a.dir,'tests/T01.spec.ts');
  const check=spawnSync(process.execPath,['--check',spec],{encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  await fs.appendFile(spec,'\n// User edit\n');
  await assert.rejects(exportProject(dir,accepted()),/Refusing to overwrite modified export/);
});
test('output folders are bounded, versioned and reject traversal and links',async t=>{
  const root=await temporary(t);
  const run='2026-12-17T13-40-00-000Z';
  for(const folder of ['../other','C:\\temp','/tmp','CON','a.b','', 'a'.repeat(65)])assert.throws(()=>validateOutputFolder(folder));
  const result=await publishProject(root,run,accepted(),'my-tests');
  assert.equal(result.dir,path.join(root,'artifacts','exports','my-tests',run));
  await fs.appendFile(path.join(result.dir,'tests/T01.spec.ts'),'// edited');
  await assert.rejects(publishProject(root,run,accepted(),'my-tests'),/Refusing to overwrite/);
  if(process.platform!=='win32'){
    await fs.symlink(root,path.join(root,'artifacts','exports','linked'),'dir');
    await assert.rejects(publishProject(root,run,accepted(),'linked'),/Not a real directory/);
  }
});
test('latest accepted AI run ignores rejected and reference self-tests; explicit runs work',async t=>{
  const root=await temporary(t);
  const a='2026-12-17T13-40-00-000Z', b='2026-12-17T13-41-00-000Z', c='2026-12-17T13-42-00-000Z';
  await writeRun(root,a,accepted());
  await writeRun(root,b,{status:'failed'});
  await writeRun(root,c,{...accepted(),mode:'deterministic self-test'});
  assert.equal((await selectAcceptedRun(root)).name,a);
  assert.equal((await selectAcceptedRun(root,c)).name,c);
  await assert.rejects(selectAcceptedRun(root,b),/not accepted/);
  await assert.rejects(selectAcceptedRun(root,'../secret'),/exact timestamp/);
});

test('replay invokes Playwright CLI with headed option, slow motion and preserves exit status',async t=>{
  const root=await temporary(t);
  await fs.mkdir(path.join(root,'src'));
  await fs.cp(new URL('../../src/',import.meta.url),path.join(root,'src'),{recursive:true});
  await fs.cp(new URL('../../fixtures/',import.meta.url),path.join(root,'fixtures'),{recursive:true});
  await fs.mkdir(path.join(root,'node_modules','playwright'),{recursive:true});
  await fs.writeFile(path.join(root,'node_modules','playwright','cli.js'),
    "console.log(JSON.stringify({args:process.argv.slice(2),slow:process.env.FENIKS_REPLAY_SLOWMO}));process.exitCode=7;");
  const id='2026-12-17T13-40-00-000Z';
  await writeRun(root,id,accepted());
  const child=spawnSync(process.execPath,[path.join(root,'src','replay.mjs'),'--headed','--slow-mo','700'],{cwd:root,encoding:'utf8'});
  assert.equal(child.status,7,child.stderr);
  assert(child.stdout.includes('"--headed"'));
  assert(child.stdout.includes('"slow":"700"'));
  assert(child.stdout.includes('no Feniks calls'));
  const exportOnly=spawnSync(process.execPath,[path.join(root,'src','replay.mjs'),'--export-only'],{cwd:root,encoding:'utf8'});
  assert.equal(exportOnly.status,0,exportOnly.stderr);
  assert(!exportOnly.stdout.includes('"slow"'));
});

test('external export uses existing approved directory and never overwrites',async t=>{
  const root=await temporary(t);
  const engine=path.join(root,'engine');
  const target=path.join(root,'my tests');
  await fs.mkdir(engine);
  await fs.mkdir(target);
  const id='2025-01-01T00-00-00-001Z';
  const {publishExternalProject}=await import('../../src/project-export.mjs');
  const result=await publishExternalProject(engine,id,accepted(),target,root);
  assert.equal(result.dir,path.join(target,id));
  const spec=path.join(result.dir,'tests','T01.spec.ts');
  await fs.appendFile(spec,'// user edit');
  await assert.rejects(publishExternalProject(engine,id,accepted(),target,root),/already exists/);
  assert.match(await fs.readFile(spec,'utf8'),/user edit/);
  assert.equal((await fs.readdir(engine)).length,0);
});

test('external export rejects unapproved paths, traversal, protected engine and junctions',async t=>{
  const base=await temporary(t);
  const root=path.join(base,'approved');
  const sibling=path.join(base,'approved-other');
  const engine=path.join(root,'engine');
  const target=path.join(root,'target');
  await Promise.all([fs.mkdir(engine,{recursive:true}),fs.mkdir(target,{recursive:true}),fs.mkdir(sibling)]);
  const {validateDestination}=await import('../../src/destination.mjs');
  const id='2025-01-01T00-00-00-002Z';
  await assert.rejects(validateDestination(engine,sibling,root,id),/outside/);
  await assert.rejects(validateDestination(engine,engine,root,id),/protected/);
  await assert.rejects(validateDestination(engine,target+path.sep+'..',root,id),/Unsafe/);
  await assert.rejects(validateDestination(engine,target,root,'../bad'),/Invalid run ID/);
  await assert.rejects(validateDestination(engine,path.join(root,'missing'),root,id));
  const link=path.join(root,'linked');
  await fs.symlink(sibling,link,process.platform==='win32'?'junction':'dir');
  await assert.rejects(validateDestination(engine,link,root,id),/links|aliases/);
  await fs.writeFile(path.join(target,id),'unrelated');
  await assert.rejects(validateDestination(engine,target,root,id),/already exists/);
});

test('manual external export records success and failure without modifying summary',async t=>{
  const root=await temporary(t);
  const engine=path.join(root,'engine');
  const target=path.join(root,'output');
  await fs.mkdir(target);
  await fs.mkdir(engine);
  await fs.cp(new URL('../../src/',import.meta.url),path.join(engine,'src'),{recursive:true});
  await fs.cp(new URL('../../fixtures/',import.meta.url),path.join(engine,'fixtures'),{recursive:true});
  const id='2025-01-01T00-00-00-003Z';
  const dir=await writeRun(engine,id,accepted());
  const original=await fs.readFile(path.join(dir,'summary.json'),'utf8');
  const args=[path.join(engine,'src','replay.mjs'),'--export-only','--run',id,'--destination',target,'--approved-root',root];
  const success=spawnSync(process.execPath,args,{cwd:engine,encoding:'utf8'});
  assert.equal(success.status,0,success.stderr);
  const failed=spawnSync(process.execPath,args,{cwd:engine,encoding:'utf8'});
  assert.equal(failed.status,1,failed.stderr);
  assert.match(failed.stderr,/already exists/);
  const receipts=await Promise.all((await fs.readdir(dir)).filter(n=>n.startsWith('delivery-')).map(async n=>JSON.parse(await fs.readFile(path.join(dir,n),'utf8'))));
  assert.deepEqual(receipts.map(r=>r.status).sort(),['exported','failed']);
  assert.equal(await fs.readFile(path.join(dir,'summary.json'),'utf8'),original);
});
