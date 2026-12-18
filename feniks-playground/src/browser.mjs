import assert from 'node:assert/strict';
import { FIXTURE, MUTANTS, validateSuite, validatePlan } from './policy.mjs';

export async function executeSuite(browser,html,tests) {
  const results=[];
  for(const test of tests) {
    const context=await browser.newContext({javaScriptEnabled:true,serviceWorkers:'block'});
    try {
      await context.route('**/*',route=>route.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(2000);
      await page.setContent(html,{timeout:3000});
      for (const step of test.steps) {
        switch(step.action) {
          case 'fillName': await page.getByLabel('Name',{exact:true}).fill(step.value);break;
          case 'clickAdd': await page.getByRole('button',{name:'Add expert',exact:true}).click();break;
          case 'assertNames': assert.deepEqual(await page.locator('#experts > li').allTextContents(),step.value);break;
          case 'assertInput': assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),step.value);break;
          default: throw Error('Forbidden action');
        }
      }
      results.push({id:test.id,passed:true});
    } catch(e) {
      results.push({id:test.id,passed:false,kind:e.code==='ERR_ASSERTION'?'assertion':'execution',message:String(e.message).slice(0,500)});
    } finally { await context.close(); }
  }
  return results;
}
export async function assess(plan,suite) {
  validatePlan(plan);validateSuite(suite,plan);
  const {chromium}=await import('@playwright/test');
  const browser=await chromium.launch({headless:true,chromiumSandbox:true});
  try {
    const baseline=await executeSuite(browser,FIXTURE,suite.cases);
    const mutations=[];
    for(const [behaviour,html] of Object.entries(MUTANTS)) {
      const owner=plan.cases.find(c=>c.covers.includes(behaviour));
      const test=suite.cases.find(c=>c.id===owner.id);
      const [result]=await executeSuite(browser,html,[test]);
      mutations.push({behaviour,id:owner.id,killed:!result.passed && result.kind==='assertion',result});
    }
    return {baseline,mutations,passed:baseline.every(x=>x.passed)&&mutations.every(x=>x.killed)};
  } finally {await browser.close();}
}
