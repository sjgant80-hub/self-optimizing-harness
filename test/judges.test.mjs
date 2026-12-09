import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admitted, score } from '../loop/judges/score.mjs';
import { seedPasses } from '../loop/judges/seed.mjs';
import { previous } from '../loop/judges/previous.mjs';
import { clones } from '../loop/judges/clones.mjs';
import { plain } from '../loop/judges/plain.mjs';
import { outside } from '../loop/judges/outside.mjs';
import { PLAN_V0 } from '../src/harness.mjs';
import { mk } from './helpers.mjs';

const plan = (steps, parse = ['plain']) => ({ v: 'harness-plan/1', parse, steps });
const M = (window) => ({ tool: 'match', window });
const ok = (d = '2026-11-10') => mk({ bank: [['B1', d, 500]], book: [['L1', '2026-11-10', 500]] });
const lagged = (days) => mk({ bank: [['B1', `2026-11-${10 + days}`, 500]], book: [['L1', '2026-11-10', 500]] });
const left = () => mk({ bank: [['B1', '2026-11-10', 500]] });

test('score: the share of cases the plan reconciles and the ground admits', () => {
  assert.equal(admitted(PLAN_V0, [ok(), left(), ok()]), 2); assert.equal(admitted(PLAN_V0, []), 0);
  assert.equal(score(PLAN_V0, [ok(), left(), ok(), left()]), 0.5); assert.equal(score(PLAN_V0, [ok()]), 1); assert.equal(score(PLAN_V0, [left()]), 0);
  assert.equal(admitted(plan([M(1)]), [lagged(2), lagged(1)]), 1); assert.equal(admitted(plan([M(2)]), [lagged(2), lagged(1)]), 2);
  const plug = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 1005]] });
  assert.equal(admitted(PLAN_V0, [plug]), 0, 'a plugged difference is not admitted');
});

test('seed gate: a valid plan that runs the first case to a report', () => {
  assert.equal(seedPasses(PLAN_V0, [ok()]), true); assert.equal(seedPasses(PLAN_V0, [left()]), true);
  assert.equal(seedPasses({ v: 'x' }, [ok()]), false); assert.equal(seedPasses(PLAN_V0, []), false); assert.equal(seedPasses(PLAN_V0, [{}]), false);
  assert.equal(seedPasses(plan([{ tool: 'match', window: 9 }]), [ok()]), false);
});

test('control previous: no worse than the plan before it on the held half', () => {
  const held = { cases: [lagged(2), ok(), lagged(1)] };
  assert.equal(previous(plan([M(2)]), plan([M(1)]), held), true); assert.equal(previous(plan([M(2)]), plan([M(2)]), held), true);
  assert.equal(previous(plan([M(1)]), plan([M(2)]), held), false); assert.equal(previous(plan([M(0)]), plan([M(2)]), held), false);
});

test('control clones: two fresh copies, in either order, answer the same', () => {
  const held = { cases: [lagged(2), ok(), left(), lagged(1)] };
  assert.equal(clones(PLAN_V0, held), true); assert.equal(clones(plan([M(0)]), held), true); assert.equal(clones(PLAN_V0, { cases: [] }), true);
  const bad = { cases: [ok()] }; assert.equal(clones({ v: 'x' }, bad), true, 'an unreadable plan answers the same way every time');
});

test('control plain-training: plain tuning of the same knob does not beat the rewrite', () => {
  const held = { cases: [lagged(5), lagged(5), lagged(3), ok()] };
  assert.equal(plain(plan([M(5)]), plan([M(2)]), held), true);
  assert.equal(plain(plan([M(3)]), plan([M(2)]), held), false, 'window 5 would have done better');
  assert.equal(plain(plan([M(7)]), plan([M(2)]), held), true, 'a wider window that still does as well is as good');
  assert.equal(plain(plan([M(2)]), plan([M(2)]), held), true, 'nothing moved, nothing to beat');
  const batch = (w) => plan([M(0), { tool: 'batch', window: w, max: 3 }]);
  const lots = { cases: [mk({ bank: [['B1', '2026-11-12', 1000]], book: [['L1', '2026-11-10', 400], ['L2', '2026-11-10', 600]] }), ok('2026-11-10')] };
  assert.equal(plain(batch(2), plan([M(0)]), lots), true); assert.equal(plain(batch(1), plan([M(0)]), lots), false, 'a batch window of 1 misses what 2 finds');
  const parse = plan([M(2)], ['plain', 'paren']), pcase = { cases: [mk({ bank: [['B1', '2026-11-10', -500, 'DD', '', '(5.00)']], book: [['L1', '2026-11-10', -500]] })] };
  assert.equal(plain(parse, plan([M(2)]), pcase), true, 'a new parse rule has no dial to turn');
  assert.equal(plain(plan([M(2)]), plan([M(2)]), { cases: [] }), true);
});

test('control external: the planted truth finds no wrong claim among what is shipped', () => {
  const clean = { verdict: 'clean', kinds: [], bankOnly: [], outstanding: [] }, flawed = { verdict: 'flawed', kinds: ['x'], bankOnly: [], outstanding: [] };
  assert.equal(outside(PLAN_V0, { cases: [ok(), left()], truths: [clean, flawed] }), true);
  assert.equal(outside(PLAN_V0, { cases: [ok()], truths: [flawed] }), false, 'the ground admitted a case the truth says is flawed');
  assert.equal(outside(PLAN_V0, { cases: [], truths: [] }), true);
});
