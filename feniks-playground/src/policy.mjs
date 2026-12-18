import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export const INPUTS = ['', 'Alice', 'Bob', 'Charlie', '  Alice  ', 'Alice  Smith', '  Alice  Smith  ', '   ', '<b>bold</b>'];
export const BEHAVIOURS = {
  add: 'A valid name appears in the list.',
  clear: 'The input clears after a successful add.',
  order: 'Multiple names retain insertion order.',
  trim: 'The stored text excludes surrounding whitespace but preserves internal whitespace exactly.',
  markup: 'HTML markup is displayed as literal text.',
  empty: 'Clicking Add on an empty field creates no item.',
  whitespace: 'Whitespace-only input creates no item.',
  duplicate: 'Adding the same name twice creates two entries.'
};
export const FIXTURE = readFileSync(new URL('../fixtures/expert-register.html', import.meta.url), 'utf8');

function replaceOnce(source, old, next) {
  assert.equal(source.split(old).length, 2, 'Mutation anchor must occur exactly once');
  return source.replace(old, next);
}

export const MUTANTS = {
  add: replaceOnce(FIXTURE, "document.getElementById('experts').appendChild(item);", '// omitted insertion'),
  clear: replaceOnce(FIXTURE, "input.value = '';", '// omitted clear'),
  order: replaceOnce(FIXTURE, '.appendChild(item);', '.prepend(item);'),
  trim: replaceOnce(FIXTURE, 'item.textContent = input.value.trim();', 'item.textContent = input.value;'),
  markup: replaceOnce(FIXTURE, 'item.textContent = input.value.trim();', 'item.innerHTML = input.value.trim();'),
  empty: replaceOnce(FIXTURE, 'if (!input.value.trim()) return;', 'if (input.value.length > 0 && !input.value.trim()) return;'),
  whitespace: replaceOnce(FIXTURE, 'if (!input.value.trim()) return;', 'if (!input.value) return;'),
  duplicate: replaceOnce(FIXTURE, "document.getElementById('experts').appendChild(item);",
    "if (![...document.querySelectorAll('#experts li')].some(x => x.textContent === item.textContent)) document.getElementById('experts').appendChild(item);")
};
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed, label) {
  assert(object(value), label + ' must be an object');
  assert.deepEqual(Object.keys(value).sort(), [...allowed].sort(), label + ': invalid keys');
}
function shortText(value, label) {
  assert(typeof value === 'string' && value.trim().length > 0 && value.length <= 500, label + ': invalid text');
}
export function validatePlan(plan) {
  keys(plan, ['cases'], 'plan');
  assert(Array.isArray(plan.cases) && plan.cases.length >= 4 && plan.cases.length <= 8, 'Plan must contain 4–8 independent cases');
  const ids = new Set(), coverage = new Set();
  for (const c of plan.cases) {
    keys(c, ['id','objective','covers','expected'], 'plan case');
    assert(typeof c.id === 'string' && /^T[0-9]{2}$/.test(c.id) && !ids.has(c.id), 'Case IDs must be unique Txx strings');
    ids.add(c.id);
    shortText(c.objective, 'objective'); shortText(c.expected, 'expected');
    assert(Array.isArray(c.covers) && c.covers.length > 0, c.id + ': missing coverage');
    for (const b of c.covers) {
      assert(Object.hasOwn(BEHAVIOURS, b) && !coverage.has(b), 'Unknown or duplicate primary coverage: ' + b);
      coverage.add(b);
    }
  }
  assert.deepEqual([...coverage].sort(), Object.keys(BEHAVIOURS).sort(), 'Missing required coverage');
  return plan;
}

export function validateReview(review) {
  keys(review, ['approved','issues'], 'review');
  assert(typeof review.approved === 'boolean' && Array.isArray(review.issues) && review.issues.length <= 10, 'Invalid review');
  for (const issue of review.issues) shortText(issue, 'review issue');
  assert(review.approved === (review.issues.length === 0), 'Approved review must have zero issues; rejection must explain issues');
  return review;
}

export function validateSuite(suite, plan) {
  keys(suite, ['cases'], 'suite');
  assert(Array.isArray(suite.cases), 'Missing suite cases');
  assert.deepEqual(suite.cases.map(c => c.id).sort(), plan.cases.map(c => c.id).sort(), 'Suite must implement every approved case exactly once');
  for (const c of suite.cases) {
    keys(c, ['id','steps'], 'test case');
    assert(Array.isArray(c.steps) && c.steps.length >= 2 && c.steps.length <= 12, c.id + ': invalid step count');
    assert(c.steps.some(s => s.action === 'clickAdd') && c.steps.some(s => s.action === 'assertNames' || s.action === 'assertInput'), c.id + ': missing action or assertion');
    assert(['assertNames','assertInput'].includes(c.steps.at(-1).action), c.id + ': final step must be an assertion');
    for (const s of c.steps) {
      assert(object(s), 'Invalid step');
      if (s.action === 'clickAdd') keys(s, ['action'], 'click');
      else if (['fillName','assertInput'].includes(s.action)) {
        keys(s, ['action','value'], 'input step');
        assert(INPUTS.includes(s.value), 'Input outside allowed synthetic values');
      } else if (s.action === 'assertNames') {
        keys(s, ['action','value'], 'list assertion');
        assert(Array.isArray(s.value) && s.value.length <= 5 && s.value.every(v => INPUTS.includes(v)), 'Unsupported expected names');
      } else throw Error('Forbidden action: ' + String(s.action));
    }
  }
  return suite;
}

export const REFERENCE_PLAN = {cases: [
  {id:'T01', objective:'Add and clear',covers:['add','clear'],expected:'Alice is listed and field clears.'},
  {id:'T02', objective:'Preserve order',covers:['order'],expected:'Bob then Alice in insertion order.'},
  {id:'T03', objective:'Trim exact name',covers:['trim'],expected:'Exactly Alice  Smith, without surrounding spaces and with both internal spaces preserved.'},
  {id:'T04', objective:'Literal markup',covers:['markup'],expected:'Literal <b>bold</b> text.'},
  {id:'T05', objective:'Reject empty',covers:['empty'],expected:'No items.'},
  {id:'T06', objective:'Reject whitespace',covers:['whitespace'],expected:'No items.'},
  {id:'T07', objective:'Allow duplicates',covers:['duplicate'],expected:'Two Alice items.'}
]};
const fill = value => ({action:'fillName',value});
const click = {action:'clickAdd'};
const names = value => ({action:'assertNames',value});
const input = value => ({action:'assertInput',value});
export const REFERENCE_SUITE = {cases: [
  {id:'T01',steps:[fill('Alice'),click,names(['Alice']),input('')]},
  {id:'T02',steps:[fill('Bob'),click,fill('Alice'),click,names(['Bob','Alice'])]},
  {id:'T03',steps:[fill('  Alice  Smith  '),click,names(['Alice  Smith'])]},
  {id:'T04',steps:[fill('<b>bold</b>'),click,names(['<b>bold</b>'])]},
  {id:'T05',steps:[click,names([])]},
  {id:'T06',steps:[fill('   '),click,names([])]},
  {id:'T07',steps:[fill('Alice'),click,fill('Alice'),click,names(['Alice','Alice'])]}
]};
