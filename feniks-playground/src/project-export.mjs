import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {validateDestination} from './destination.mjs';
import {FIXTURE} from './policy.mjs';
import {verifyAcceptedRun} from './export.mjs';
import {compileArchitecture,defaultArchitecture} from './architecture.mjs';

const json=JSON.stringify;
const formatted=value=>json(value,null,2)+'\n';
const lineText=lines=>lines.join('\n')+'\n';
const RUN_ID=/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
export function validateOutputFolder(value) {
  assert(typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value)&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(value),'Output folder must be a simple non-reserved name (1–64 letters, numbers, dash or underscore)');
  return value;
}

export function renderProject(plan,suite,architecture=defaultArchitecture(plan,suite)) {
  const {cases,dependencies}=compileArchitecture(plan,suite,architecture);
  const files=new Map();
  const put=(name,content)=>files.set(name,content);
  const used=op=>Object.hasOwn(dependencies,op);
  const needsAdd=used('addName')||used('addNames');
  const needsName=needsAdd||used('fillName')||used('assertInput');
  put('package.json',formatted({name:'expert-register-playwright',private:true,type:'module',scripts:{test:'playwright test'},devDependencies:{'@playwright/test':'1.65.1'}}));
  put('playwright.config.ts',lineText([
    "import { defineConfig } from '@playwright/test';",
    "const slowMo = Number(process.env.FENIKS_REPLAY_SLOWMO ?? '0');",
    "if (!Number.isInteger(slowMo) || slowMo < 0 || slowMo > 3000) throw Error('Invalid replay slow motion');",
    "export default defineConfig({ testDir: './tests', testMatch: /T[0-9]{2}\\.spec\\.ts$/, workers: 1, retries: 0, reporter: 'list', outputDir: './test-results', use: { headless: true, serviceWorkers: 'block', launchOptions: { chromiumSandbox: true, slowMo } } });"
  ]));
  put('fixtures/expert-register.html',FIXTURE);
  put('fixtures/expert-register.fixture.ts',lineText([
    "import { test as base } from '@playwright/test';",
    "import { readFile } from 'node:fs/promises';",
    "import { ExpertRegisterPage } from '../pages/expert-register.page';",
    'export const test = base.extend<{ register: ExpertRegisterPage }>({',
    '  register: async ({ context, page }, use) => {',
    "    await context.route('**/*', route => route.abort());",
    '    page.setDefaultTimeout(2000);',
    "    const html = await readFile(new URL('./expert-register.html', import.meta.url), 'utf8');",
    '    await page.setContent(html, { timeout: 3000 });',
    '    await use(new ExpertRegisterPage(page));',
    '  }',
    '});'
  ]));
  put('pages/expert-register.page.ts',lineText([
    "import type { Page } from '@playwright/test';",
    'export class ExpertRegisterPage {',
    '  constructor(private readonly page: Page) {}',
    ...(needsName?["  get name() { return this.page.getByLabel('Name', { exact: true }); }"]:[]),
    "  get addExpert() { return this.page.getByRole('button', { name: 'Add expert', exact: true }); }",
    ...(used('assertNames')?["  get experts() { return this.page.locator('#experts > li'); }"]:[]),
    '}'
  ]));
  const common=[
    "import type { ExpertRegisterPage } from '../pages/expert-register.page';",
    'export async function submitExpert(register: ExpertRegisterPage) { await register.addExpert.click(); }'
  ];
  if(needsAdd||used('fillName'))common.push('export async function fillName(register: ExpertRegisterPage, value: string) { await register.name.fill(value); }');
  if(needsAdd)common.push('export async function addName(register: ExpertRegisterPage, value: string) { await fillName(register, value); await submitExpert(register); }');
  put('steps/expert.steps.ts',lineText(common));
  if(used('addNames'))put('workflows/expert.workflow.ts',lineText([
    "import type { ExpertRegisterPage } from '../pages/expert-register.page';",
    "import { addName } from '../steps/expert.steps';",
    'export async function addNames(register: ExpertRegisterPage, names: string[]) { for (const name of names) await addName(register, name); }'
  ]));
  put('assertions/expert.assertions.ts',lineText([
    "import { expect } from '@playwright/test';",
    "import type { ExpertRegisterPage } from '../pages/expert-register.page';",
    ...(used('assertNames')?['export async function assertNames(register: ExpertRegisterPage, expected: string[]) { expect(await register.experts.allTextContents()).toEqual(expected); }']:[]),
    ...(used('assertInput')?['export async function assertInput(register: ExpertRegisterPage, expected: string) { expect(await register.name.inputValue()).toBe(expected); }']:[])
  ]));
  const names={clickAdd:'submitExpert',fillName:'fillName',addName:'addName',addNames:'addNames',assertNames:'assertNames',assertInput:'assertInput'};
  for(const entry of cases) {
    const planCase=plan.cases.find(c=>c.id===entry.id);
    const ops=new Set(entry.blocks.flatMap(b=>b.operations.map(o=>o.operation)));
    const imports=[...ops].filter(o=>['clickAdd','fillName','addName'].includes(o)).map(o=>names[o]);
    const assertions=[...ops].filter(o=>o.startsWith('assert'));
    const lines=["import { test } from '../fixtures/expert-register.fixture';","import { readFile } from 'node:fs/promises';"];
    if(imports.length)lines.push('import { '+imports.join(', ')+" } from '../steps/expert.steps';");
    if(ops.has('addNames'))lines.push("import { addNames } from '../workflows/expert.workflow';");
    if(assertions.length)lines.push('import { '+assertions.join(', ')+" } from '../assertions/expert.assertions';");
    const data={};let counter=0;
    const blocks=entry.blocks.map(b=>{
      const arrange=[],act=[],verify=[];
      for(const op of b.operations) {
        let arg='';
        if(Object.hasOwn(op,'value')) {
          const key=({assertNames:'expectedNames',assertInput:'expectedInput',addNames:'names',addName:'name',fillName:'name'})[op.operation]+String(++counter).padStart(2,'0');
          data[key]=op.value;
          arrange.push('    const '+key+' = data.'+key+';');arg=', '+key;
        }
        (op.operation.startsWith('assert')?verify:act).push('    await '+names[op.operation]+'(register'+arg+');');
      }
      return ['  await test.step('+json(b.title)+', async () => {','    // Arrange',...arrange,'','    // Act',...act,'','    // Assert',...verify,'  });'];
    });
    const dataType=Object.entries(data).map(([k,v])=>k+': '+(Array.isArray(v)?'string[]':'string')).join('; ');
    lines.push('', 'type ScenarioData = { '+dataType+' };','',
      'test('+json(entry.id+': '+planCase.objective)+', async ({ register }) => {',
      "  const data: ScenarioData = JSON.parse(await readFile(new URL('../test-data/"+entry.id+".json', import.meta.url), 'utf8'));",
      ...blocks.flatMap(b=>['',...b]),'});');
    put('tests/'+entry.id+'.spec.ts',lineText(lines));
    put('test-data/'+entry.id+'.json',formatted(data));
  }
  put('manifest.json',formatted({version:1,cases:cases.map(c=>({id:c.id,spec:'tests/'+c.id+'.spec.ts',data:'test-data/'+c.id+'.json',covers:plan.cases.find(x=>x.id===c.id).covers,blocks:c.blocks.map(b=>b.title)})),dependencies}));
  put('README.md','# Expert Register — generated Playwright project\n\nOne spec and data file per scenario. The fixture blocks network access and uses a clean browser context per test. Common operations and assertions are shared. Run npm install and npx playwright install chromium if copied outside the engine; run npm test. This is a synthetic fixture, not a real application environment.\n');
  return files;
}

async function ensureDirectory(dir) {
  try { await fs.mkdir(dir); } catch(error) { if(error.code!=='EEXIST')throw error; }
  assert((await fs.lstat(dir)).isDirectory(),'Not a real directory: '+dir);
}
async function inspectTree(dir,prefix,files) {
  for(const item of await fs.readdir(dir,{withFileTypes:true})) {
    const name=prefix+item.name;
    // Playwright writes this directory; it is never used as test source.
    if(!prefix&&item.name==='test-results') { assert(item.isDirectory(),'Invalid test-results directory');continue; }
    if(item.isDirectory()) {
      assert([...files.keys()].some(x=>x.startsWith(name+'/')),'Unexpected export directory: '+name);
      await inspectTree(path.join(dir,item.name),name+'/',files);
    } else {
      assert(item.isFile()&&files.has(name),'Unexpected export file: '+name);
      assert.equal(await fs.readFile(path.join(dir,item.name),'utf8'),files.get(name),'Refusing to overwrite modified export: '+name);
    }
  }
}
async function writeProject(dir,files) {
  await ensureDirectory(dir);
  await inspectTree(dir,'',files);
  for(const [name,content] of files) {
    const file=path.join(dir,...name.split('/'));
    let parent=dir;
    for(const segment of name.split('/').slice(0,-1)){parent=path.join(parent,segment);await ensureDirectory(parent);}
    try { await fs.writeFile(file,content,{flag:'wx'}); }
    catch(error) { if(error.code!=='EEXIST')throw error;assert((await fs.lstat(file)).isFile(),'Invalid export file');assert.equal(await fs.readFile(file,'utf8'),content,'Refusing to overwrite modified export: '+name); }
  }
  return {dir,config:path.join(dir,'playwright.config.ts')};
}

export async function exportProject(runDir,summary) {
  const {plan,suite}=verifyAcceptedRun(summary);
  assert((await fs.lstat(runDir)).isDirectory(),'Invalid run directory');
  return writeProject(path.join(runDir,'playwright-project'),renderProject(plan,suite,summary.architecture));
}
export async function publishProject(root,runId,summary,folder='default') {
  validateOutputFolder(folder);assert(RUN_ID.test(runId),'Invalid run ID');
  const {plan,suite}=verifyAcceptedRun(summary);
  let dir=root;
  for(const segment of ['artifacts','exports',folder]){dir=path.join(dir,segment);await ensureDirectory(dir);}
  return writeProject(path.join(dir,runId),renderProject(plan,suite,summary.architecture));
}

// External destinations are always new; even an unchanged existing project is
// never merged or replaced. The canonical project stays in the run directory.
export async function publishExternalProject(root,runId,summary,destination,approvedRoot) {
  const {plan,suite}=verifyAcceptedRun(summary);
  const files=renderProject(plan,suite,summary.architecture);
  const dir=await validateDestination(root,destination,approvedRoot,runId);
  await fs.mkdir(dir); // exclusive: an existing file/directory/link fails
  for(const [name,content] of files) {
    let parent=dir;
    for(const segment of name.split('/').slice(0,-1)){
      parent=path.join(parent,segment);
      await ensureDirectory(parent);
    }
    await fs.writeFile(path.join(dir,...name.split('/')),content,{flag:'wx'});
  }
  return {dir,config:path.join(dir,'playwright.config.ts')};
}

export async function runProject(root,output,{headed=false,slowMo=0}={}) {
  const cli=path.join(root,'node_modules','playwright','cli.js');
  const child=spawn(process.execPath,[cli,'test','--config',output.config,...(headed?['--headed']:[])],{
    cwd:root,stdio:'inherit',shell:false,env:{...process.env,FENIKS_REPLAY_SLOWMO:String(slowMo)}
  });
  return new Promise((resolve,reject)=>{
    child.once('error',reject);child.once('close',code=>resolve(code??1));
  });
}
