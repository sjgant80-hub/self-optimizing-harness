import { test } from 'node:test';
import assert from 'node:assert/strict';
import T, { traceOf, mine, apply, candidates, monitor, MIN_SUPPORT, MONITOR_MIN_GAIN, ROLL_MIN_GAIN } from '../src/trace-rewrite.mjs';
import { PLAN_V0, canon, validatePlan } from '../src/harness.mjs';

const P = () => JSON.parse(JSON.stringify(PLAN_V0));
const TR = [
  { i: 0, diag: { unparsed: ['(1.00)', '(2.00)'], gaps: [3], batch: [{ k: 2, gap: 3 }], codes: ['INT'], late: [8] } },
  { i: 2, diag: { unparsed: ['45.00-'], gaps: [4, 1], batch: [{ k: 3, gap: 4 }], codes: ['INT', 'DD'], late: [3] } },
  { i: 1, diag: { unparsed: ['(9.00)'], gaps: [5], codes: ['INT'] } },
  { i: 4, diag: null },
  { i: 6, diag: { unparsed: ['1.234,56'], gaps: [5], batch: [], codes: [], late: [9, 1] } },
];

test('the sealed numbers', () => {
  assert.equal(MIN_SUPPORT, 2); assert.equal(MONITOR_MIN_GAIN, 0.005); assert.equal(ROLL_MIN_GAIN, 0.003);
  assert.deepEqual(Object.keys(T), ['traceOf', 'mine', 'apply', 'candidates', 'monitor', 'MIN_SUPPORT', 'MONITOR_MIN_GAIN', 'ROLL_MIN_GAIN']);
});

test('traceOf keeps what the ground said and what the harness was left holding, and no truth', () => {
  const r = { claim: 'reconciled', outcome: 'held', reasons: ['pair-unequal'], report: { diag: { gaps: [1] }, status: 'reconciled' } };
  assert.deepEqual(traceOf(3, r), { i: 3, claim: 'reconciled', outcome: 'held', reasons: ['pair-unequal'], diag: { gaps: [1] } });
  assert.deepEqual(traceOf(0, { claim: 'exceptions', outcome: 'exceptions', reasons: ['unreadable'], report: null }), { i: 0, claim: 'exceptions', outcome: 'exceptions', reasons: ['unreadable'], diag: null });
  assert.deepEqual(Object.keys(traceOf(1, r)), ['i', 'claim', 'outcome', 'reasons', 'diag']);
});

test('mine counts the traces that support each edit, from the even half only', () => {
  const m = mine(TR, PLAN_V0), by = (k, f = () => true) => m.filter((x) => x.edit.kind === k && f(x.edit)).map((x) => [JSON.stringify(x.edit), x.support]);
  assert.deepEqual(by('parse'), [['{"kind":"parse","rule":"paren"}', 1], ['{"kind":"parse","rule":"trail"}', 1], ['{"kind":"parse","rule":"crdr"}', 0], ['{"kind":"parse","rule":"eu"}', 1]]);
  assert.deepEqual(by('window'), [['{"kind":"window","value":3}', 1], ['{"kind":"window","value":4}', 2], ['{"kind":"window","value":5}', 3]]);
  assert.deepEqual(by('batch'), [['{"kind":"batch","window":4,"max":3}', 2]]);
  assert.deepEqual(by('accept'), [['{"kind":"accept","code":"FPI"}', 0], ['{"kind":"accept","code":"FPO"}', 0], ['{"kind":"accept","code":"DD"}', 1], ['{"kind":"accept","code":"CHQ"}', 0], ['{"kind":"accept","code":"BGC"}', 0], ['{"kind":"accept","code":"TFR"}', 0], ['{"kind":"accept","code":"INT"}', 2]]);
  assert.deepEqual(by('outstanding'), [['{"kind":"outstanding","value":7}', 2]]);
  assert.equal(m.length, 4 + 3 + 1 + 7 + 1);
});

test('mine: a trace counts once however many of its lines agree; no evidence is support 0; nothing breaks on garbage', () => {
  const none = mine([], PLAN_V0);
  assert.deepEqual(none.find((x) => x.edit.kind === 'batch'), { edit: { kind: 'batch', window: 0, max: 2 }, support: 0 });
  assert.deepEqual(none.find((x) => x.edit.kind === 'outstanding'), { edit: { kind: 'outstanding', value: 0 }, support: 0 });
  assert.ok(none.every((x) => x.support === 0));
  const many = [{ i: 0, diag: { unparsed: ['(1.00)', '(2.00)', '(3.00)'] } }];
  assert.equal(mine(many, PLAN_V0).find((x) => x.edit.rule === 'paren').support, 1);
  const wide = [{ i: 0, diag: { batch: [{ k: 2, gap: 9 }, { k: 4, gap: 2 }] } }, { i: 2, diag: { batch: [{ k: 9, gap: 1 }] } }];
  assert.deepEqual(mine(wide, PLAN_V0).find((x) => x.edit.kind === 'batch').edit, { kind: 'batch', window: 5, max: 4 });
  for (const junk of [null, undefined, 7, 'x', {}, [null, 7, 'x', { i: 'a' }, { i: 1.5 }, { i: 0 }, { i: 0, diag: 5 }, { i: 0, diag: { unparsed: 'x', gaps: 7, batch: {}, codes: null, late: 'z' } }]]) assert.doesNotThrow(() => mine(junk, PLAN_V0));
  const odd = [{ i: 1, diag: { unparsed: ['(1.00)'], gaps: [3], codes: ['INT'] } }, { i: 3, diag: { unparsed: ['(1.00)'], gaps: [3], codes: ['INT'] } }];
  assert.ok(mine(odd, PLAN_V0).every((x) => x.support === 0), 'the held half is never mined');
});

test('mine: only what the plan can still change is proposed', () => {
  const rich = { v: 'harness-plan/1', parse: ['plain', 'paren', 'trail', 'crdr', 'eu'], steps: [{ tool: 'match', window: 5 }, { tool: 'batch', window: 3, max: 3 }, { tool: 'codes', accept: ['FEE', 'INT'] }, { tool: 'outstanding', window: 3 }] };
  const m = mine(TR, rich), kinds = m.map((x) => x.edit.kind);
  assert.ok(!kinds.includes('parse')); assert.ok(!kinds.includes('window')); assert.ok(!kinds.includes('batch'));
  assert.ok(!m.some((x) => x.edit.code === 'INT') && !m.some((x) => x.edit.code === 'FEE')); assert.ok(m.some((x) => x.edit.code === 'DD'));
  assert.deepEqual(m.find((x) => x.edit.kind === 'outstanding'), { edit: { kind: 'outstanding', value: 7 }, support: 2 });
  const bare = { v: 'harness-plan/1', parse: ['plain'], steps: [{ tool: 'tolerant', pence: 10 }] };
  assert.deepEqual(mine(TR, bare).map((x) => x.edit.kind), ['parse', 'parse', 'parse', 'parse', 'batch']);
  const four = mine(TR, { ...rich, steps: [{ tool: 'match', window: 4 }] }).filter((x) => x.edit.kind === 'window');
  assert.deepEqual(four.map((x) => [x.edit.value, x.support]), [[5, 1]]);
  assert.deepEqual(mine(TR, { ...rich, steps: [{ tool: 'match', window: 5 }] }).filter((x) => x.edit.kind === 'window'), []);
});

test('apply makes one valid edit, never touches the plan it was given, and refuses what is not a plan', () => {
  const base = P(), frozen = JSON.stringify(base);
  assert.deepEqual(apply(base, { kind: 'parse', rule: 'paren' }).parse, ['plain', 'paren']);
  assert.equal(apply(base, { kind: 'parse', rule: 'plain' }), null); assert.equal(apply(base, { kind: 'parse', rule: 'iban' }), null);
  assert.equal(apply(base, { kind: 'window', value: 5 }).steps[0].window, 5); assert.equal(apply(base, { kind: 'window', value: 8 }), null); assert.equal(apply(base, { kind: 'window', value: 0 }).steps[0].window, 0);
  assert.deepEqual(apply(base, { kind: 'batch', window: 4, max: 3 }).steps.map((s) => s.tool), ['match', 'batch', 'tolerant', 'codes', 'outstanding']);
  assert.deepEqual(apply(base, { kind: 'batch', window: 4, max: 3 }).steps[1], { tool: 'batch', window: 4, max: 3 });
  assert.equal(apply(base, { kind: 'batch', window: 4, max: 9 }), null);
  const withBatch = apply(base, { kind: 'batch', window: 4, max: 3 }); assert.equal(apply(withBatch, { kind: 'batch', window: 2, max: 2 }), null);
  assert.deepEqual(apply({ ...base, steps: [{ tool: 'tolerant', pence: 5 }] }, { kind: 'batch', window: 1, max: 2 }).steps.map((s) => s.tool), ['batch', 'tolerant']);
  assert.deepEqual(apply(base, { kind: 'accept', code: 'INT' }).steps[2].accept, ['FEE', 'INT']); assert.equal(apply(base, { kind: 'accept', code: 'FEE' }), null); assert.equal(apply(base, { kind: 'accept', code: 'XX' }), null);
  assert.equal(apply(base, { kind: 'outstanding', value: 4 }).steps[3].window, 4); assert.equal(apply(base, { kind: 'outstanding', value: 9 }), null);
  const bare = { ...base, steps: [{ tool: 'tolerant', pence: 5 }] };
  for (const e of [{ kind: 'window', value: 2 }, { kind: 'accept', code: 'INT' }, { kind: 'outstanding', value: 2 }]) assert.equal(apply(bare, e), null);
  for (const e of [null, undefined, {}, { kind: 'drop' }, 7, { kind: 'toString' }]) assert.equal(apply(base, e), null);
  for (const p of [null, undefined, 7, {}]) assert.equal(apply(p, { kind: 'parse', rule: 'eu' }), null);
  assert.equal(JSON.stringify(base), frozen); assert.ok(validatePlan(apply(base, { kind: 'parse', rule: 'eu' })).ok);
  assert.deepEqual(apply(Object.freeze(PLAN_V0), { kind: 'parse', rule: 'crdr' }).parse, ['plain', 'crdr']);
});

test('candidates: the rewrites the traces support, strongest first, each a different valid plan', () => {
  const c = candidates(PLAN_V0, TR);
  assert.deepEqual(c.map((x) => [JSON.stringify(x.edit), x.support]), [['{"kind":"window","value":5}', 3], ['{"kind":"accept","code":"INT"}', 2], ['{"kind":"batch","window":4,"max":3}', 2], ['{"kind":"window","value":4}', 2]]);
  assert.ok(c.every((x) => validatePlan(x.plan).ok && canon(x.plan) !== canon(PLAN_V0))); assert.equal(new Set(c.map((x) => canon(x.plan))).size, c.length);
  assert.equal(c[0].plan.steps[0].window, 5);
  assert.deepEqual(candidates(PLAN_V0, []), []); assert.deepEqual(candidates(PLAN_V0, [TR[0]]).map((x) => x.edit.kind), []);
  assert.deepEqual(candidates(PLAN_V0, [TR[0], { ...TR[0], i: 2 }]).map((x) => x.support), [2, 2, 2, 2, 2, 2]);
  const noMatch = candidates(PLAN_V0, [{ i: 0, diag: { gaps: [3] } }, { i: 2, diag: { gaps: [3] } }]);
  assert.deepEqual(noMatch.map((x) => x.edit.value), [3, 4, 5]);
});

test('monitor: CycleGuard\'s verdict, and a night that says ok without moving forward is caught', () => {
  const h = (...p) => p.map(([state, score]) => ({ state, score }));
  const zero = { spiral: 0, orbit: 0, idle: 0, circling: 0, stall: 0, regress: 0 };
  assert.deepEqual(monitor(h(['a', 0.1]), 'ok'), { status: 'ok', verdict: 'start', forward: true, caught: false, counts: zero });
  assert.deepEqual(monitor(h(['a', 0.1], ['b', 0.3]), 'ok'), { status: 'ok', verdict: 'spiral', forward: true, caught: false, counts: { ...zero, spiral: 1 } });
  assert.deepEqual(monitor(h(['a', 0.1], ['a', 0.1]), 'ok'), { status: 'ALARM:orbit', verdict: 'orbit', forward: false, caught: true, counts: { ...zero, orbit: 1, idle: 1 } });
  assert.deepEqual(monitor(h(['a', 0.1], ['b', 0.3], ['a', 0.1]), 'ok').counts, { ...zero, spiral: 1, orbit: 1, circling: 1 });
  assert.deepEqual(monitor(h(['a', 0.1], ['b', 0.3], ['b', 0.3], ['a', 0.1], ['a', 0.1]), 'ok').counts, { ...zero, spiral: 1, orbit: 3, idle: 2, circling: 1 });
  assert.equal(monitor(h(['a', 0.1], ['b', 0.1]), 'ok').status, 'ALARM:stall'); assert.equal(monitor(h(['a', 0.1], ['b', 0.1]), 'ok').counts.stall, 1);
  assert.equal(monitor(h(['a', 0], ['b', 0.005]), 'ok').verdict, 'stall'); assert.equal(monitor(h(['a', 0], ['b', 0.0051]), 'ok').verdict, 'spiral');
  assert.equal(monitor(h(['a', 0.5], ['b', 0.3]), 'ok').status, 'ALARM:regress'); assert.equal(monitor(h(['a', 0.5], ['b', 0.3]), 'ok').counts.regress, 1);
  assert.equal(monitor(h(['a', 0], ['b', -0.005]), 'ok').verdict, 'stall'); assert.equal(monitor(h(['a', 0], ['b', -0.0051]), 'ok').verdict, 'regress');
  assert.equal(monitor(h(['a', 0.1], ['a', 0.1]), 'stalled').caught, false); assert.equal(monitor(h(['a', 0.1], ['b', 0.5]), 'ok').caught, false);
  assert.equal(monitor(h(['a', 0.1], ['b', 0.5], ['b', 0.5]), 'ok').status, 'ALARM:orbit');
  const bad = { status: 'ALARM:unreadable', verdict: 'unreadable', forward: false, counts: zero };
  for (const junk of [[], 'x', null, undefined, [null], [{ state: 'a' }], [{ state: 'a', score: NaN }]]) assert.deepEqual(monitor(junk, 'ok'), { ...bad, caught: true }, JSON.stringify(junk));
  assert.equal(monitor([], 'busy').caught, false);
});
