export interface EngineConfig {
  enginePath: string;
  models: string[];
  engineAvailable: boolean;
  outputRoots: string[];
}

export interface RunOverview {
  id: string;
  status: string;
  mode: string;
  model: string | null;
  modelCalls: number;
  modelSeconds: number;
  tokens: number;
  baselinePassed: number;
  baselineTotal: number;
  mutationsDetected: number;
  mutationsTotal: number;
  hasSpec: boolean;
}

export interface PlanCase { id: string; objective: string; covers: string[]; expected: string; }
export interface SuiteStep { action: string; value?: string | string[]; }
export interface SuiteCase { id: string; steps: SuiteStep[]; }
export interface Checks {
  passed: boolean;
  baseline: Array<{id: string; passed: boolean; message?: string}>;
  mutations: Array<{behaviour: string; id: string; killed: boolean}>;
}
export interface Review { approved: boolean; issues: string[]; }
export interface Attempt {
  attempt: number;
  architecture?: SuiteArchitecture;
  dependencies?: Record<string, string[]>;
  plan?: {cases: PlanCase[]};
  suite?: {cases: SuiteCase[]};
  review?: Review;
  checks?: Checks;
  error?: string;
  diagnosis?: {classification: string; explanation: string};
}
export interface SuiteArchitecture { cases: Array<{id: string; blocks: Array<{title: string; through: number}>}>; }
export interface RunSummary {
  architectureVersion?: number;
  architecture?: SuiteArchitecture;
  dependencies?: Record<string, string[]>;
  projectValidation?: {passed: boolean; exitCode: number};
  status: string;
  mode?: string;
  blocker?: string;
  plan?: {cases: PlanCase[]};
  suite?: {cases: SuiteCase[]};
  checks?: Checks;
  planAttempts?: Attempt[];
  suiteAttempts?: Attempt[];
  totals?: {calls: number; elapsedMs: number; total: number; input: number; output: number; reasoning: number};
  usage?: Array<{role: string; model: string; elapsedMs: number; exitCode?: number}>;
  delivery?: {status: string; destination: string; output?: string; error?: string};
  export?: {status: string; spec?: string; project?: string; output?: string; error?: string};
}
export interface RunDetail { id: string; summary: RunSummary; hasSpec: boolean; latestDelivery?: RunSummary['delivery']; }
export interface LogLine { sequence: number; time: string; stream: string; text: string; }
export interface JobSnapshot {
  id: string; operation: string; state: string; started: string; finished: string | null;
  exitCode: number | null; revision: number; lines: LogLine[];
  destination?: string | null; outputPath?: string | null;
}
export interface CommandRequest {
  operation: 'generate' | 'self-test' | 'replay' | 'export';
  model?: string; reviewModel?: string; requirement?: string;
  runId?: string; headed?: boolean; slowMo?: number; outputFolder?: string; destination?: string; plannedRunId?: string;
}
export function activeJob(job: JobSnapshot | null): boolean {
  return !!job && ['queued','running','cancelling'].includes(job.state);
}
export function latestChecks(summary: RunSummary): Checks | undefined {
  return summary.checks ?? [...(summary.suiteAttempts ?? [])].reverse().find(item => item.checks)?.checks;
}
