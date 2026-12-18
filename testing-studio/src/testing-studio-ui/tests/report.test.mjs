import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, escapeHtml } from '../src/app/core/report.ts';

const run = {
  id: '2025-01-01T00-00-00-000Z',
  hasSpec: true,
  summary: {
    status: 'accepted',
    totals: { calls:4, elapsedMs:112000,total:11375,input:0,output:0,reasoning:0 },
    checks: {
      passed:true,
      baseline:[{id:'T01',passed:true}],
      mutations:[{behaviour:'trim',id:'T01',killed:true}]
    },
    plan:{cases:[{id:'T01',objective:'<script>alert(1)</script>',covers:['trim'],expected:'Alice'}]},
    suite:{cases:[{id:'T01',steps:[{action:'fillName',value:'  Alice  '}]}]}
  }
};
test('HTML report is self-contained and escapes imported data',()=>{
  const text=buildReport(run,'<script>unsafe</script>');
  assert(text.startsWith('<!doctype html>'));
  assert(text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert(text.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
  assert(!text.includes('<script>'));
  assert(!text.includes('href="http'));
  assert(text.includes('11375'));
  assert(text.includes('112.0'));
});
test('failed candidates expose last measured validation, not invented totals',()=>{
  const failed=structuredClone(run);
  failed.summary.status='failed';
  failed.summary.checks=undefined;
  failed.summary.suiteAttempts=[{attempt:1,checks:{passed:false,baseline:[{id:'T01',passed:true}],mutations:[{behaviour:'trim',id:'T01',killed:false}]}}];
  assert(buildReport(failed).includes('Missed'));
  assert(buildReport(failed).includes('<strong>0/1</strong>'));
});
test('HTML escaping works for quotes, tags and ampersands',()=>{
  assert.equal(escapeHtml('&"<\'>'),'&amp;&quot;&lt;&#39;&gt;');
});
