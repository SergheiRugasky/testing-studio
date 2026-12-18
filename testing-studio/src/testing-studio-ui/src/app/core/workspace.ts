import type { RunSummary, Attempt, SuiteStep } from './models';

export type StageId = 'plan' | 'review' | 'generate' | 'architecture' | 'validate';
export interface Stage {
  id: StageId;
  title: string;
  status: string;
  detail: string;
  good: boolean;
}

// Match failed-run steps to the same candidate as the displayed measurements.
export function runEvidence(summary: RunSummary) {
  const measured = [...(summary.suiteAttempts ?? [])].reverse().find(x => x.checks);
  const candidate = measured ?? summary.suiteAttempts?.at(-1);
  const plan = summary.plan ?? summary.planAttempts?.at(-1)?.plan;
  const suite = summary.suite ?? candidate?.suite;
  const checks = summary.checks ?? measured?.checks;
  return { plan, suite, checks, label: summary.status === 'accepted' ? 'Accepted suite' :
    measured ? 'Last measured candidate · attempt ' + measured.attempt :
    candidate ? 'Unvalidated candidate · attempt ' + candidate.attempt : 'Planned cases' };
}

export function stagesFor(summary: RunSummary): Stage[] {
  const reference = summary.mode?.includes('self-test') === true;
  const calls = summary.usage ?? [];
  const plans = summary.planAttempts ?? [];
  const suites = summary.suiteAttempts ?? [];
  const plan = plans.at(-1);
  const suite = suites.at(-1);
  const evidence = runEvidence(summary);
  const duration = (...roles: string[]) => {
    const matches = calls.filter(x => roles.includes(x.role));
    return matches.length ? (matches.reduce((n,x) => n + x.elapsedMs, 0) / 1000).toFixed(1) + ' s · ' : '';
  };
  const reviewed = (attempt: Attempt | undefined) => attempt?.review?.approved === true ? 'Accepted' :
    attempt?.review?.approved === false ? 'Rejected' : attempt?.error ? 'Error' : 'Not reviewed';
  const checks = evidence.checks;
  const baseline = checks?.baseline ?? [];
  const mutations = checks?.mutations ?? [];
  const skipped = {status:'Skipped',detail:'Deterministic self-test',good:false};
  const stage = (id: StageId,title:string,status:string,detail:string,good:boolean): Stage =>
    ({id,title,status,detail,good});
  const architecture = summary.architecture ?? suite?.architecture;
  const modern = !!summary.architectureVersion || !!architecture || calls.some(x=>x.role==='lab-suite-architect');
  return [
    { ...stage('plan','1. Plan',summary.plan?'Accepted':plan?.plan?'Candidate created':plan?'Incomplete':'Not run',
      duration('lab-plan') + (evidence.plan ? evidence.plan.cases.length+' cases' : 'No plan available'),!!summary.plan), ...(reference?skipped:{}) },
    { ...stage('review','2. Review plan',reviewed(plan),
      duration('lab-plan-review') + (plans.length ? plans.length+' attempt(s)' : 'No review available'),plan?.review?.approved===true), ...(reference?skipped:{}) },
    { ...stage('generate','3. Generate & review',summary.suite?'Accepted':suite?reviewed(suite):'Not run',
      duration('lab-generate','lab-heal','lab-code-review') + (suites.length ? suites.length+' attempt(s)' : 'No generated suite'),!!summary.suite||suite?.review?.approved===true), ...(reference?skipped:{}) },
    ...(modern ? [stage('architecture','4. Architecture',architecture?'Organized':'Incomplete',duration('lab-suite-architect') + (architecture?architecture.cases.length+' organized scenarios':'No validated architecture'),!!architecture)] : []),
    stage('validate',modern?'5. Validate':'4. Validate',summary.projectValidation?.passed===false?'Failed':checks?checks.passed?'Passed':'Failed':'Not run',
      checks ? baseline.filter(x=>x.passed).length+'/'+baseline.length+' baseline · '+mutations.filter(x=>x.killed).length+'/'+mutations.length+' mutations'+(summary.projectValidation?' · project '+(summary.projectValidation.passed?'passed':'failed'):'') : 'No validation results',checks?.passed===true&&summary.projectValidation?.passed!==false)
  ];
}

export function stepPhase(step: SuiteStep): string {
  return step.action.startsWith('assert') ? 'Assert' : 'Act';
}
