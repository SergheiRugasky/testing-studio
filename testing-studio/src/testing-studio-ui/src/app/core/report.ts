import type { RunDetail } from './models';

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char] ?? char);
}

export function buildReport(detail: RunDetail, spec: string | null = null): string {
  const h=escapeHtml;
  const s=detail.summary;
  const checks=s.checks ?? [...(s.suiteAttempts ?? [])].reverse().find(x=>x.checks)?.checks;
  const baseline=checks?.baseline ?? [];
  const mutations=checks?.mutations ?? [];
  const rows=(items: unknown[][])=>items.map(row=>'<tr>'+row.map(value=>'<td>'+h(value)+'</td>').join('')+'</tr>').join('');
  const table=(headers: string[],items: unknown[][])=>'<table><thead><tr>'+headers.map(value=>'<th>'+h(value)+'</th>').join('')+'</tr></thead><tbody>'+rows(items)+'</tbody></table>';
  const cases=s.plan?.cases ?? [];
  const suites=s.suite?.cases ?? [];
  const attemptRows=[...(s.planAttempts??[]).map(x=>['Plan',x] as const),...(s.suiteAttempts??[]).map(x=>['Suite',x] as const)]
    .map(([stage,x])=>[stage,x.attempt,x.review?.approved===true?'Accepted':x.review?.approved===false?'Rejected':'Unreviewed',x.review?.issues?.join('; ')??x.error??'']);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Testing Studio — '+h(detail.id)+'</title><style>'+
    'body{font:15px/1.5 system-ui,sans-serif;color:#14243b;background:#f4f6fb;margin:0}main{max-width:1080px;margin:32px auto;padding:24px}h1{font-size:30px}h2{font-size:19px;margin-top:32px}table{border-collapse:collapse;width:100%;background:#fff;font-size:14px}td,th{border-bottom:1px solid #dce3ee;text-align:left;padding:10px;overflow-wrap:anywhere}th{background:#e8eef7}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;border:1px solid #dce3ee;padding:16px}.metrics{display:flex;flex-wrap:wrap;gap:12px}.metrics div{background:#fff;border:1px solid #dce3ee;border-radius:8px;padding:14px;min-width:130px}strong{display:block;color:#154e92;font-size:23px}@media print{body{background:white}main{margin:0;padding:0}}'+
    '</style></head><body><main><p>TESTING STUDIO · EXECUTION REPORT</p><h1>'+h(detail.id)+'</h1><p>Status: <b>'+h(s.status)+'</b> · '+h(s.mode??'AI workflow')+'</p>'+
    (s.blocker?'<p>Blocker: '+h(s.blocker)+'</p>':'')+
    '<div class="metrics">'+[['Baseline',baseline.length?baseline.filter(x=>x.passed).length+'/'+baseline.length:'Not run'],['Mutations',mutations.length?mutations.filter(x=>x.killed).length+'/'+mutations.length:'Not run'],['Model calls',s.totals?.calls??0],['AI seconds',((s.totals?.elapsedMs??0)/1000).toFixed(1)],['Tokens',s.totals?.total??0]].map(([label,value])=>'<div>'+h(label)+'<strong>'+h(value)+'</strong></div>').join('')+'</div>'+
    '<h2>Planned cases</h2>'+table(['ID','Objective','Coverage','Expected'],cases.map(x=>[x.id,x.objective,x.covers.join(', '),x.expected]))+
    '<h2>Generated actions</h2>'+table(['ID','Action','Value'],suites.flatMap(x=>x.steps.map(step=>[x.id,step.action,JSON.stringify(step.value)??''])))+
    '<h2>Baseline checks</h2>'+table(['Case','Result','Message'],baseline.map(x=>[x.id,x.passed?'Passed':'Failed',x.message??'']))+
    '<h2>Mutation checks</h2>'+table(['Behaviour','Case','Result'],mutations.map(x=>[x.behaviour,x.id,x.killed?'Detected':'Missed']))+
    '<h2>Review attempts</h2>'+table(['Stage','Attempt','Review','Issues'],attemptRows)+
    '<h2>Model execution</h2>'+table(['Role','Model','Seconds'],(s.usage??[]).map(x=>[x.role,x.model,(x.elapsedMs/1000).toFixed(1)]))+
    (spec===null?'':'<h2>Exported Playwright spec</h2><pre>'+h(spec)+'</pre>')+
    '</main></body></html>';
}

export function downloadReport(detail: RunDetail, spec: string | null): void {
  const blob = new Blob([buildReport(detail,spec)],{type:'text/html;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download='testing-studio-'+detail.id.replace(/[^A-Za-z0-9-]/g,'-')+'.html';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
