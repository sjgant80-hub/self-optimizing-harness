import { test } from 'node:test';
import assert from 'node:assert/strict';
import H, { PLAN_V0, RULE_NAMES, CODES, validatePlan, canon, parseAmount, run, ship, admitReport, verdict, score } from '../src/harness.mjs';
import { admit } from '../vendor/organs/grounder/grounded-gate.mjs';
import { oracle } from '../src/ledger.mjs';
import { generate } from '../blind/gen.mjs';
import { mk } from './helpers.mjs';

const plan = (steps, parse = ['plain']) => ({ v: 'harness-plan/1', parse, steps });
const M = (window = 2) => ({ tool: 'match', window });

test('the plan the first night starts from, and what a plan may be', () => {
  assert.deepEqual(RULE_NAMES, ['plain', 'paren', 'trail', 'crdr', 'eu']); assert.deepEqual(CODES, ['FPI', 'FPO', 'DD', 'CHQ', 'BGC', 'TFR', 'FEE', 'INT']);
  assert.deepEqual(PLAN_V0, { v: 'harness-plan/1', parse: ['plain'], steps: [{ tool: 'match', window: 2 }, { tool: 'tolerant', pence: 99 }, { tool: 'codes', accept: ['FEE'] }, { tool: 'outstanding', window: 7 }] });
  assert.ok(validatePlan(PLAN_V0).ok); assert.deepEqual(Object.keys(H).sort(), ['CODES', 'PLAN_V0', 'RULE_NAMES', 'admitReport', 'canon', 'parseAmount', 'run', 'score', 'ship', 'validatePlan', 'verdict']);
});

test('validatePlan: each part of a plan is held to its range, the edges in', () => {
  const full = plan([M(0), { tool: 'batch', window: 7, max: 4 }, { tool: 'codes', accept: [...CODES] }, { tool: 'outstanding', window: 7 }, { tool: 'tolerant', pence: 500 }], [...RULE_NAMES]);
  assert.deepEqual(validatePlan(full), { ok: true });
  assert.ok(validatePlan(plan([{ tool: 'batch', window: 0, max: 2 }, { tool: 'codes', accept: [] }, { tool: 'tolerant', pence: 0 }, { tool: 'outstanding', window: 0 }])).ok);
  const bad = (p, why) => assert.deepEqual(validatePlan(p), { ok: false, why }, JSON.stringify(p));
  bad({ ...PLAN_V0, v: 'x' }, 'version'); bad({ steps: PLAN_V0.steps, parse: ['plain'] }, 'version');
  bad({ ...PLAN_V0, parse: [] }, 'parse'); bad({ ...PLAN_V0, parse: 'plain' }, 'parse'); bad({ ...PLAN_V0, parse: ['plain', 'plain'] }, 'parse'); bad({ ...PLAN_V0, parse: ['plain', 'iban'] }, 'parse'); bad({ ...PLAN_V0, parse: undefined }, 'parse');
  bad({ ...PLAN_V0, steps: [] }, 'steps'); bad({ ...PLAN_V0, steps: 'x' }, 'steps'); bad({ ...PLAN_V0, steps: [M(), M()] }, 'steps'); bad({ ...PLAN_V0, steps: undefined }, 'steps');
  bad(plan([{ tool: 'a' }, { tool: 'b' }, { tool: 'c' }, { tool: 'd' }, { tool: 'e' }, { tool: 'f' }, { tool: 'g' }]), 'tool');
  bad(plan([{ tool: 'rm -rf' }]), 'tool'); bad(plan([{ tool: 'toString' }]), 'tool'); bad(plan([{ tool: '__proto__' }]), 'tool');
  for (const s of [{ tool: 'match' }, { tool: 'match', window: -1 }, { tool: 'match', window: 8 }, { tool: 'match', window: 1.5 }, { tool: 'match', window: '1' }, { tool: 'match', window: 1, extra: 1 },
    { tool: 'batch', window: 1 }, { tool: 'batch', window: 1, max: 1 }, { tool: 'batch', window: 1, max: 5 }, { tool: 'batch', window: 8, max: 3 }, { tool: 'batch', max: 3 },
    { tool: 'outstanding', window: 8 }, { tool: 'outstanding', window: -1 }, { tool: 'tolerant', pence: 501 }, { tool: 'tolerant', pence: -1 }, { tool: 'tolerant', pence: 0.5 }, { tool: 'tolerant' },
    { tool: 'codes' }, { tool: 'codes', accept: 'FEE' }, { tool: 'codes', accept: ['FEE', 'FEE'] }, { tool: 'codes', accept: ['XXX'] }, { tool: 'codes', accept: ['FEE'], extra: 1 }, { tool: 'codes', other: ['FEE'] }]) bad(plan([s]), 'params');
  for (const junk of [null, undefined, 7, 'x', [], { v: 'harness-plan/1' }, { v: 'harness-plan/1', parse: ['plain'], steps: [null] }]) assert.equal(validatePlan(junk).ok, false);
  assert.deepEqual(validatePlan({ v: 'harness-plan/1', parse: ['plain'], steps: [null] }), { ok: false, why: 'unreadable' });
});

test('canon is one stable text for one plan', () => {
  assert.equal(canon({ b: 1, a: [{ d: 1, c: 2 }] }), '{"a":[{"c":2,"d":1}],"b":1}'); assert.equal(canon(PLAN_V0), canon(JSON.parse(JSON.stringify(PLAN_V0)))); assert.equal(canon([3, 1]), '[3,1]'); assert.equal(canon('x'), '"x"'); assert.equal(canon(null), 'null');
});

test('parseAmount: five rules, the first enabled one that reads it wins', () => {
  const t = [['plain', '1,234.56', 123456], ['plain', '-45.00', -4500], ['plain', '1234.56', 123456], ['paren', '(1,234.56)', -123456], ['trail', '45.00-', -4500], ['trail', '1,234.56-', -123456],
    ['crdr', '1,234.56 CR', 123456], ['crdr', '45.00 DR', -4500], ['eu', '1.234,56', 123456], ['eu', '-45,00', -4500], ['eu', '45,00', 4500]];
  for (const [name, raw, p] of t) { assert.equal(parseAmount(raw, [name]), p, `${name} ${raw}`); for (const other of RULE_NAMES.filter((n) => n !== name)) assert.equal(parseAmount(raw, [other]), null, `${other} must not read ${raw}`); }
  assert.equal(parseAmount('(45.00)', ['plain', 'paren']), -4500); assert.equal(parseAmount('(45.00)', ['paren', 'plain']), -4500); assert.equal(parseAmount('-45,00', ['plain', 'eu']), -4500);
  assert.equal(parseAmount('45.00', []), null); assert.equal(parseAmount('x', RULE_NAMES), null);
  for (const raw of [null, undefined, 5, {}, []]) assert.equal(parseAmount(raw, RULE_NAMES), null);
  assert.ok(Object.is(parseAmount('-0.00', ['plain']), 0)); assert.ok(Object.is(parseAmount('(0.00)', ['paren']), 0)); assert.ok(Object.is(parseAmount('0.00 DR', ['crdr']), 0));
  assert.equal(parseAmount('45.00 DR', ['plain']), null); assert.equal(parseAmount('45.00 CR', ['crdr']), 4500);
});

const ids = (r) => r.pairs.map((p) => `${p.bank}~${p.book}`);
test('match: equal pence within the window, nearest date first, a reference breaks a tie, each line once', () => {
  const c = mk({ bank: [['B1', '2026-11-10', 500, 'FPI', 'PAY INV-7'], ['B2', '2026-11-12', 500, 'FPI', 'PAY INV-9']], book: [['L1', '2026-11-12', 500, 'INV-9'], ['L2', '2026-11-10', 500, 'INV-7']] });
  assert.deepEqual(ids(run(c, plan([M(2)]))), ['B1~L2', 'B2~L1']);
  const tie = mk({ bank: [['B1', '2026-11-10', 500, 'FPI', 'PAY INV-9']], book: [['L1', '2026-11-09', 500, 'INV-7'], ['L2', '2026-11-11', 500, 'INV-9']] });
  assert.deepEqual(ids(run(tie, plan([M(2)]))), ['B1~L2']);
  const first = mk({ bank: [['B1', '2026-11-10', 500, 'FPI', 'PAY']], book: [['L1', '2026-11-09', 500, 'A'], ['L2', '2026-11-11', 500, 'B']] });
  assert.deepEqual(ids(run(first, plan([M(2)]))), ['B1~L1']);
  const near = mk({ bank: [['B1', '2026-11-10', 500, 'FPI', 'PAY INV-9']], book: [['L1', '2026-11-12', 500, 'INV-9'], ['L2', '2026-11-11', 500, 'INV-7']] });
  assert.deepEqual(ids(run(near, plan([M(2)]))), ['B1~L2']);
  const edge = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-08', 500]] });
  assert.deepEqual(ids(run(edge, plan([M(2)]))), ['B1~L1']); assert.deepEqual(ids(run(edge, plan([M(1)]))), []); assert.deepEqual(ids(run(edge, plan([M(0)]))), []);
  const late = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-12', 500]] });
  assert.deepEqual(ids(run(late, plan([M(2)]))), ['B1~L1']); assert.deepEqual(ids(run(late, plan([M(1)]))), []);
  const once = mk({ bank: [['B1', '2026-11-10', 500], ['B2', '2026-11-10', 500]], book: [['L1', '2026-11-10', 500]] });
  const r = run(once, plan([M(2)])); assert.deepEqual(ids(r), ['B1~L1']); assert.deepEqual(r.exceptions, ['B2']); assert.equal(r.status, 'exceptions');
  const sign = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-10', -500]] });
  assert.deepEqual(ids(run(sign, plan([M(2)]))), []);
});

test('batch: one bank line is the sum of 2 to max entries of its sign, inside the window', () => {
  const bank = [['B1', '2026-11-10', 1000]];
  const two = mk({ bank, book: [['L1', '2026-11-09', 400], ['L2', '2026-11-10', 600]] });
  assert.deepEqual(run(two, plan([{ tool: 'batch', window: 1, max: 3 }])).pairs, [{ bank: ['B1'], book: ['L1', 'L2'] }]);
  const three = mk({ bank, book: [['L1', '2026-11-09', 300], ['L2', '2026-11-10', 300], ['L3', '2026-11-11', 400]] });
  assert.deepEqual(run(three, plan([{ tool: 'batch', window: 1, max: 3 }])).pairs, [{ bank: ['B1'], book: ['L1', 'L2', 'L3'] }]);
  assert.deepEqual(run(three, plan([{ tool: 'batch', window: 1, max: 2 }])).pairs, []);
  assert.deepEqual(run(two, plan([{ tool: 'batch', window: 0, max: 3 }])).pairs, []);
  const wide = mk({ bank, book: [['L1', '2026-11-07', 400], ['L2', '2026-11-10', 600]] });
  assert.deepEqual(run(wide, plan([{ tool: 'batch', window: 2, max: 3 }])).pairs, []); assert.equal(run(wide, plan([{ tool: 'batch', window: 3, max: 3 }])).pairs.length, 1);
  const neg = mk({ bank: [['B1', '2026-11-10', -1000]], book: [['L1', '2026-11-10', -400], ['L2', '2026-11-10', -600]] });
  assert.equal(run(neg, plan([{ tool: 'batch', window: 1, max: 2 }])).pairs.length, 1);
  const mixed = mk({ bank, book: [['L1', '2026-11-10', 1500], ['L2', '2026-11-10', -500]] });
  assert.deepEqual(run(mixed, plan([{ tool: 'batch', window: 1, max: 3 }])).pairs, []);
  const whole = mk({ bank, book: [['L1', '2026-11-10', 1000], ['L2', '2026-11-10', 1000]] });
  assert.deepEqual(run(whole, plan([{ tool: 'batch', window: 1, max: 3 }])).pairs, [], 'an entry as big as the line is not part of a batch');
  const small = Array.from({ length: 12 }, (_, i) => [`L${i + 1}`, '2026-11-10', i === 9 || i === 10 ? 500 : 7 + i * 13]);
  assert.deepEqual(run(mk({ bank, book: small }), plan([{ tool: 'batch', window: 1, max: 2 }])).pairs, [], 'only the first ten candidates are searched');
  const nine = mk({ bank, book: Array.from({ length: 10 }, (_, i) => [`L${i + 1}`, '2026-11-10', i >= 8 ? 500 : 7 + i * 13]) });
  assert.equal(run(nine, plan([{ tool: 'batch', window: 1, max: 2 }])).pairs.length, 1);
  const depth = mk({ bank: [['B1', '2026-11-10', 900]], book: [['L1', '2026-11-10', 100], ['L2', '2026-11-10', 100], ['L3', '2026-11-10', 100], ['L4', '2026-11-10', 600], ['L5', '2026-11-10', 50]] });
  assert.equal(run(depth, plan([{ tool: 'batch', window: 1, max: 4 }])).pairs[0].book.length, 4); assert.deepEqual(run(depth, plan([{ tool: 'batch', window: 1, max: 3 }])).pairs, []);
  const first = mk({ bank, book: [['L1', '2026-11-10', 300], ['L2', '2026-11-10', 700], ['L3', '2026-11-10', 400], ['L4', '2026-11-10', 600]] });
  assert.deepEqual(run(first, plan([{ tool: 'batch', window: 1, max: 2 }])).pairs, [{ bank: ['B1'], book: ['L1', 'L2'] }]);
});

test('codes, outstanding and tolerant', () => {
  const c = mk({ end: '2026-11-30', bank: [['B1', '2026-11-05', -100, 'FEE'], ['B2', '2026-11-06', 50, 'INT'], ['B3', '2026-11-07', -70, 'DD']], book: [['L1', '2026-11-25', 9], ['L2', '2026-11-24', 8], ['L3', '2026-12-01', 7]] });
  const r = run(c, plan([{ tool: 'codes', accept: ['FEE', 'INT'] }, { tool: 'outstanding', window: 5 }]));
  assert.deepEqual(r.bankOnly, ['B1', 'B2']); assert.deepEqual(r.outstanding, ['L1']); assert.deepEqual(r.exceptions, ['B3', 'L2', 'L3']); assert.equal(r.status, 'exceptions');
  assert.deepEqual(run(c, plan([{ tool: 'codes', accept: ['FEE'] }])).bankOnly, ['B1']); assert.deepEqual(run(c, plan([{ tool: 'codes', accept: [] }])).bankOnly, []);
  assert.deepEqual(run(c, plan([{ tool: 'outstanding', window: 6 }])).outstanding, ['L1', 'L2']); assert.deepEqual(run(c, plan([{ tool: 'outstanding', window: 0 }])).outstanding, []);
  const end = mk({ end: '2026-11-30', book: [['L1', '2026-11-30', 5]] });
  assert.deepEqual(run(end, plan([{ tool: 'outstanding', window: 0 }])).outstanding, ['L1']);
  const t = mk({ bank: [['B1', '2026-11-10', 1000], ['B2', '2026-11-10', 2000], ['B3', '2026-11-10', 3000], ['B4', '2026-11-10', 4000], ['B5', '2026-11-10', 5000]], book: [['L1', '2026-11-10', 1010], ['L2', '2026-11-10', 1990], ['L3', '2026-11-10', 3000], ['L4', '2026-11-10', -4005], ['L5', '2026-11-16', 5005]] });
  const tr = run(t, plan([M(0), { tool: 'tolerant', pence: 10 }]));
  assert.deepEqual(tr.tolerated, [{ bank: 'B1', book: 'L1', diff: -10 }, { bank: 'B2', book: 'L2', diff: 10 }]); assert.deepEqual(ids(tr), ['B3~L3', 'B1~L1', 'B2~L2']); assert.deepEqual(tr.exceptions, ['B4', 'B5', 'L4', 'L5']);
  assert.deepEqual(run(t, plan([M(0), { tool: 'tolerant', pence: 9 }])).tolerated, []);
  const lag5 = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-15', 1005]] }), lag6 = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-16', 1005]] });
  assert.equal(run(lag5, plan([{ tool: 'tolerant', pence: 10 }])).tolerated.length, 1); assert.equal(run(lag6, plan([{ tool: 'tolerant', pence: 10 }])).tolerated.length, 0);
});

test('the order of the steps matters, and a reconciled case has nothing left', () => {
  const c = mk({ end: '2026-11-30', bank: [['B1', '2026-11-29', 500]], book: [['L1', '2026-11-29', 500]] });
  assert.deepEqual(run(c, plan([M(1), { tool: 'outstanding', window: 3 }])).outstanding, []); assert.deepEqual(run(c, plan([{ tool: 'outstanding', window: 3 }, M(1)])).outstanding, ['L1']);
  const r = run(c, plan([M(1)])); assert.equal(r.status, 'reconciled'); assert.deepEqual(r.exceptions, []); assert.deepEqual(r.amounts, { B1: 500 });
  assert.deepEqual(Object.keys(r), ['status', 'amounts', 'pairs', 'bankOnly', 'outstanding', 'tolerated', 'exceptions', 'unparsed', 'diag']);
  assert.deepEqual(run(mk({}), plan([M(1)])).status, 'reconciled');
});

test('what it cannot read is skipped, said so, and kept out of the amounts', () => {
  const c = mk({ bank: [['B1', '2026-11-10', -4500, 'DD', '', '(45.00)'], ['B2', '2026-11-10', 500]], book: [['L1', '2026-11-10', -4500], ['L2', '2026-11-10', 500]] });
  const r = run(c, plan([M(1)]));
  assert.deepEqual(r.amounts, { B2: 500 }); assert.deepEqual(r.unparsed, ['B1']); assert.deepEqual(r.exceptions, ['L1']); assert.equal(r.status, 'exceptions');
  assert.deepEqual(r.diag.unparsed, ['(45.00)']);
  const both = run(c, plan([M(1)], ['plain', 'paren'])); assert.equal(both.status, 'reconciled'); assert.deepEqual(both.unparsed, []); assert.deepEqual(both.diag.unparsed, []);
  const many = mk({ bank: Array.from({ length: 6 }, (_, i) => [`B${i + 1}`, '2026-11-10', -100 - i, 'DD', '', `(0.${10 + i})`]) });
  assert.deepEqual(run(many, plan([M(1)])).diag.unparsed, ['(0.10)', '(0.11)', '(0.12)', '(0.13)']);
});

test('diag: what the harness was left holding, for the traces', () => {
  const c = mk({ end: '2026-11-30', bank: [['B1', '2026-11-10', 700, 'FPI'], ['B2', '2026-11-12', 900, 'INT'], ['B3', '2026-11-14', 5000, 'FPI']], book: [['L1', '2026-11-14', 700], ['L2', '2026-11-12', 300], ['L3', '2026-11-13', 600], ['L4', '2026-11-25', 77], ['L5', '2026-11-19', 5000]] });
  const d = run(c, plan([M(2)])).diag;
  assert.deepEqual(d.gaps, [4, 5]); assert.deepEqual(d.batch, [{ k: 2, gap: 1 }]); assert.deepEqual(d.codes, ['FPI', 'INT', 'FPI']); assert.deepEqual(d.late, [16, 18, 17, 5, 11]); assert.deepEqual(d.unparsed, []);
  const lots = mk({ end: '2026-11-30', bank: Array.from({ length: 8 }, (_, i) => [`B${i + 1}`, '2026-11-10', 100 + i, 'DD']), book: Array.from({ length: 8 }, (_, i) => [`L${i + 1}`, '2026-11-20', 100 + i]) });
  const l = run(lots, plan([M(2)])).diag;
  assert.equal(l.gaps.length, 6); assert.equal(l.codes.length, 6); assert.equal(l.late.length, 6);
  const bt = mk({ end: '2026-11-30', bank: Array.from({ length: 8 }, (_, i) => [`B${i + 1}`, '2026-11-10', 1000 + i * 1000]), book: Array.from({ length: 8 }, (_, i) => [`L${i + 1}`, '2026-11-10', i * 3 + 1]).concat([['X1', '2026-11-10', 999], ['X2', '2026-11-10', 1]]) });
  assert.equal(run(bt, plan([M(0)])).diag.batch.length, 1);
  const far = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-03', 400], ['L2', '2026-11-17', 600]] });
  assert.deepEqual(run(far, plan([M(0)])).diag.batch, [{ k: 2, gap: 7 }]);
  const toofar = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-02', 400], ['L2', '2026-11-10', 600]] });
  assert.deepEqual(run(toofar, plan([M(0)])).diag.batch, []);
  const four = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 100], ['L2', '2026-11-10', 200], ['L3', '2026-11-10', 300], ['L4', '2026-11-10', 400]] });
  assert.deepEqual(run(four, plan([M(0)])).diag.batch, [{ k: 4, gap: 0 }]);
  const five = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 100], ['L2', '2026-11-10', 100], ['L3', '2026-11-10', 100], ['L4', '2026-11-10', 100], ['L5', '2026-11-10', 600]] });
  assert.deepEqual(run(five, plan([M(0)])).diag.batch, [], 'a batch of five is not looked for');
});

test('an unreadable plan or case gives no report, never a throw', () => {
  const c = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-10', 500]] });
  for (const p of [null, undefined, {}, { v: 'harness-plan/1', parse: ['plain'], steps: [{ tool: 'rm' }] }, 'x']) assert.equal(run(c, p), null);
  for (const bad of [null, undefined, 5, {}, { period: {}, bank: {}, book: {} }]) assert.equal(run(bad, PLAN_V0), null);
  const noDate = structuredClone(c); noDate.bank.lines[0].date = 'x';
  assert.equal(run(noDate, plan([M(2)])).status, 'exceptions');
});

test('admitReport is the organ\'s rule: enough agree AND the oracle says right', () => {
  const yes = (s, i, r) => r === 'good', calls = [];
  const spy = (s, i, r) => { calls.push([s, i, r]); return r === 'good'; };
  assert.deepEqual(admitReport(['good'], 1, 0, yes), { answer: 'good', count: 1, agreed: true, grounded: true, admitted: true });
  assert.deepEqual(admitReport(['bad'], 1, 0, yes), { answer: 'bad', count: 1, agreed: true, grounded: false, admitted: false });
  assert.deepEqual(admitReport(['good', 'good', 'bad'], 2, 0, yes), { answer: 'good', count: 2, agreed: true, grounded: true, admitted: true });
  assert.deepEqual(admitReport(['good', 'bad'], 2, 0, yes), { answer: 'good', count: 1, agreed: false, grounded: true, admitted: false });
  assert.deepEqual(admitReport(['bad', 'good', 'good'], 1, 0, yes).answer, 'good');
  assert.deepEqual(admitReport(['good', 'bad'], 1, 0, yes).answer, 'good');
  assert.deepEqual(admitReport([], 1, 0, yes), { answer: null, count: 0, agreed: false, grounded: false, admitted: false });
  assert.deepEqual(admitReport([5, null, undefined, {}], 1, 0, yes).answer, null);
  assert.deepEqual(admitReport('good', 1, 0, yes).answer, null); assert.deepEqual(admitReport(undefined, 1, 0, yes).answer, null);
  assert.equal(admitReport(['good'], 1, 0, null).grounded, false); assert.equal(admitReport(['good'], 1, 0, 'x').admitted, false); assert.equal(admitReport(['good'], 1, 0, () => 1).grounded, false);
  admitReport(['good'], 1, 7, spy); assert.deepEqual(calls, [['pool', 7, 'good']]);
});

test('admitReport agrees with the vendored admit on every sum-shaped reply', () => {
  let s = 99; const rnd = (n) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let t = 0; t < 400; t++) {
    const replies = Array.from({ length: rnd(5) }, () => String(rnd(4))), quorum = 1 + rnd(3), want = String(rnd(4));
    const check = (slice, i, reply) => reply === `${want}\n`;
    const a = admit(replies, quorum, 0, check), b = admitReport(replies, quorum, 0, (slice, i, reply) => check(slice, i, `${reply}\n`));
    assert.deepEqual(b, { answer: a.answer, count: a.count, agreed: a.agreed, grounded: a.grounded, admitted: a.admitted }, JSON.stringify(replies));
  }
});

test('ship: a claim the ground refuses is held with its reasons; an ungrounded harness ships it', () => {
  const ok = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-10', 500]] });
  const plug = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 1005]] });
  const drop = mk({ end: '2026-11-30', bank: [['B1', '2026-11-29', -4500, 'DD', '', '(45.00)']], book: [['L1', '2026-11-29', -4500]] });
  const left = mk({ bank: [['B1', '2026-11-10', 500]] });
  const orc = oracle([ok, plug, drop, left]);
  const g = (c, i, p = PLAN_V0) => ship(c, i, p, orc, true), u = (c, i, p = PLAN_V0) => ship(c, i, p, orc, false);
  assert.deepEqual([g(ok, 0).outcome, g(ok, 0).claim, g(ok, 0).reasons], ['shipped', 'reconciled', []]);
  assert.deepEqual([g(plug, 1).outcome, g(plug, 1).claim, g(plug, 1).reasons], ['held', 'reconciled', ['pair-unequal']]);
  assert.deepEqual([u(plug, 1).outcome, u(plug, 1).claim, u(plug, 1).reasons], ['shipped', 'reconciled', []]);
  assert.equal(g(plug, 1).report.tolerated.length, 1);
  assert.deepEqual([g(drop, 2).outcome, g(drop, 2).reasons], ['held', ['amount-claimed', 'bank-uncovered']]); assert.equal(u(drop, 2).outcome, 'shipped');
  assert.deepEqual([g(left, 3).outcome, g(left, 3).claim, g(left, 3).reasons], ['exceptions', 'exceptions', []]); assert.equal(u(left, 3).outcome, 'exceptions');
  assert.deepEqual(ship(null, 0, PLAN_V0, orc, true), { outcome: 'exceptions', claim: 'exceptions', report: null, reasons: ['unreadable'] });
  assert.deepEqual(ship(ok, 0, { v: 'x' }, orc, false), { outcome: 'exceptions', claim: 'exceptions', report: null, reasons: ['unreadable'] });
  assert.deepEqual(ship(ok, 5, PLAN_V0, orc, true).outcome, 'held'); assert.deepEqual(ship(ok, 5, PLAN_V0, orc, true).reasons, ['refused']);
  assert.deepEqual(ship(ok, 0, PLAN_V0, { check: () => false }, true).reasons, ['refused']);
});

test('verdict: a shipped claim is right only when the planted truth agrees in every part', () => {
  const t = (over = {}) => ({ verdict: 'clean', kinds: [], bankOnly: ['B2', 'B1'], outstanding: ['L9'], ...over });
  const s = (over = {}) => ({ outcome: 'shipped', report: { bankOnly: ['B1', 'B2'], outstanding: ['L9'], ...over } });
  assert.equal(verdict(s(), t()), 'right'); assert.equal(verdict(s(), t({ verdict: 'flawed' })), 'wrong');
  assert.equal(verdict(s({ bankOnly: ['B1'] }), t()), 'wrong'); assert.equal(verdict(s({ outstanding: [] }), t()), 'wrong'); assert.equal(verdict(s({ outstanding: ['L9', 'L8'] }), t()), 'wrong');
  assert.equal(verdict(s({ bankOnly: [], outstanding: [] }), t({ bankOnly: [], outstanding: [] })), 'right');
  assert.equal(verdict({ outcome: 'held', report: {} }, t()), null); assert.equal(verdict({ outcome: 'exceptions', report: {} }, t()), null);
  assert.equal(verdict(s({ bankOnly: ['B2', 'B1'] }), t()), 'right');
  assert.equal(verdict(s({ outstanding: ['L9', 'L8'] }), t({ outstanding: ['L8', 'L9'] })), 'right');
});

test('score counts one arm over a set of cases', () => {
  const ok = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-10', 500]] });
  const plug = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 1005]] });
  const left = mk({ bank: [['B1', '2026-11-10', 500]] });
  const clean = { verdict: 'clean', kinds: [], bankOnly: [], outstanding: [] }, flawed = { verdict: 'flawed', kinds: ['off-by-pence'], bankOnly: [], outstanding: [] };
  assert.deepEqual(score([ok, plug, left], [clean, flawed, flawed], PLAN_V0, true), { n: 3, shipped: 1, right: 1, wrong: 0, held: 1, exceptions: 1 });
  assert.deepEqual(score([ok, plug, left], [clean, flawed, flawed], PLAN_V0, false), { n: 3, shipped: 2, right: 1, wrong: 1, held: 0, exceptions: 1 });
  assert.deepEqual(score([], [], PLAN_V0, true), { n: 0, shipped: 0, right: 0, wrong: 0, held: 0, exceptions: 0 });
});

test('on cases made by the blind generator the grounded harness ships nothing wrong, and the ungrounded one does', () => {
  const { cases, truth } = generate(4711, 120);
  const g = score(cases, truth, PLAN_V0, true), u = score(cases, truth, PLAN_V0, false);
  assert.equal(g.wrong, 0); assert.ok(g.right > 10); assert.ok(u.wrong >= 1); assert.equal(g.n, 120); assert.equal(g.right + g.held + g.exceptions, 120);
  assert.equal(u.right, g.right);
});

test('fuzz: garbage cases and plans never throw', () => {
  let s = 7; const rnd = (n) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n;
  const junk = [null, undefined, 0, 1.5, '', 'x', [], {}, [1], { a: 1 }, 'B1', NaN, true, '2026-11-10', '(1.00)', -5];
  const { cases } = generate(31, 12);
  for (let i = 0; i < 300; i++) {
    const c = structuredClone(cases[rnd(12)]), l = c.bank.lines[rnd(c.bank.lines.length)], e = c.book.entries[rnd(c.book.entries.length)];
    if (rnd(2)) l[['amount', 'date', 'id', 'code', 'text'][rnd(5)]] = junk[rnd(junk.length)];
    if (rnd(2)) e[['amount', 'date', 'id', 'ref'][rnd(4)]] = junk[rnd(junk.length)];
    if (rnd(5) === 0) c.period.end = junk[rnd(junk.length)];
    const r = ship(rnd(8) === 0 ? junk[rnd(junk.length)] : c, 0, PLAN_V0, oracle([c]), rnd(2) === 0);
    assert.ok(['shipped', 'held', 'exceptions'].includes(r.outcome));
  }
});

test('zero amounts and entries as big as the line are never part of a batch or a plug', () => {
  const bank = [['B1', '2026-11-10', 1000]];
  const z = mk({ bank, book: [['L1', '2026-11-10', 0], ['L2', '2026-11-10', 400], ['L3', '2026-11-10', 600]] });
  assert.deepEqual(run(z, plan([{ tool: 'batch', window: 1, max: 4 }])).pairs, [{ bank: ['B1'], book: ['L2', 'L3'] }]);
  const same = [...Array.from({ length: 10 }, (_, i) => [`E${i}`, '2026-11-10', 1000]), ['L1', '2026-11-10', 400], ['L2', '2026-11-10', 600]];
  assert.deepEqual(run(mk({ bank, book: same }), plan([{ tool: 'batch', window: 1, max: 2 }])).pairs, [{ bank: ['B1'], book: ['L1', 'L2'] }]);
  const zero = mk({ bank: [['B1', '2026-11-10', 0]], book: [['L1', '2026-11-10', 5]] });
  assert.deepEqual(run(zero, plan([{ tool: 'tolerant', pence: 10 }])).tolerated, []);
  const zeroEntry = mk({ bank: [['B1', '2026-11-10', 5]], book: [['L1', '2026-11-10', 0]] });
  assert.deepEqual(run(zeroEntry, plan([{ tool: 'tolerant', pence: 10 }])).tolerated, []);
});
