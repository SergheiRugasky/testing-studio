import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { BEHAVIOURS, validatePlan, validateSuite } from './policy.mjs';

const RUN_ID = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

export function verifyAcceptedRun(summary) {
  assert.equal(summary?.status, 'accepted', 'Run is not accepted');
  const plan = validatePlan(summary.plan);
  const suite = validateSuite(summary.suite, plan);
  const checks = summary.checks;
  assert.equal(checks?.passed, true, 'Missing successful validation');
  assert(Array.isArray(checks.baseline) && Array.isArray(checks.mutations), 'Validation results missing');
  assert.deepEqual(checks.baseline.map(caseResult => caseResult.id).sort(), plan.cases.map(item => item.id).sort(), 'Baseline results do not match the plan');
  assert(checks.baseline.every(result => result.passed === true), 'Baseline contains a failed case');
  assert.deepEqual(checks.mutations.map(result => result.behaviour).sort(), Object.keys(BEHAVIOURS).sort(), 'Mutation coverage incomplete');
  for (const result of checks.mutations) {
    const owner = plan.cases.find(item => item.covers.includes(result.behaviour));
    assert(result.killed === true && result.id === owner.id, 'Mutation not detected by the assigned case: ' + result.behaviour);
  }
  return { plan, suite };
}

export async function selectAcceptedRun(root, requested) {
  const runs = path.join(root, 'artifacts', 'runs');
  for(const folder of [path.join(root,'artifacts'),runs]) assert((await fs.lstat(folder)).isDirectory(),'Not a real runs directory');
  if (requested !== undefined) assert(RUN_ID.test(requested), 'Use the exact timestamp folder name, not a path');
  const names = requested === undefined
    ? (await fs.readdir(runs, { withFileTypes: true })).filter(entry => entry.isDirectory() && RUN_ID.test(entry.name)).map(entry => entry.name).sort().reverse()
    : [requested];
  for (const name of names) {
    const dir = path.join(runs, name);
    let summary;
    try {
      assert((await fs.lstat(dir)).isDirectory(), 'Not a real run directory');
      const file = path.join(dir, 'summary.json');
      assert((await fs.lstat(file)).isFile(), 'Not a regular summary');
      summary = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
      if (requested !== undefined || !['ENOENT'].includes(error.code)) throw error;
      continue;
    }
    if (requested === undefined && (summary.status !== 'accepted' || summary.mode === 'deterministic self-test')) continue;
    verifyAcceptedRun(summary);
    return { dir, summary, name };
  }
  throw Error('No accepted AI run found. Run ai:test or select an accepted self-test explicitly with --run.');
}
