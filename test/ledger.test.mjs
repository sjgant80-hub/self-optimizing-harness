import { test } from 'node:test';
import assert from 'node:assert/strict';
import L, { groundAmount, dayNum, check, oracle, MAX_LAG, TIMING, BANK_ONLY } from '../src/ledger.mjs';
import { mk, report } from './helpers.mjs';

test('the constants are the grounder\'s own', () => {
  assert.equal(MAX_LAG, 5); assert.equal(TIMING, 5); assert.deepEqual([...BANK_ONLY], ['FEE', 'INT']);
  assert.ok(Object.isFrozen(BANK_ONLY)); assert.deepEqual(Object.keys(L), ['MAX_LAG', 'TIMING', 'BANK_ONLY', 'groundAmount', 'dayNum', 'check', 'oracle']);
});

test('groundAmount reads the five styles and nothing else', () => {
  const ok = { '1,234.56': 123456, '-45.00': -4500, '0.00': 0, '-0.00': 0, '999.99': 99999, '1000.00': 100000, '12,345,678.90': 1234567890, '5.07': 507,
    '(45.00)': -4500, '(1,234.56)': -123456, '45.00-': -4500, '1,234.56-': -123456, '1,234.56 CR': 123456, '45.00 DR': -4500, '0.05 DR': -5,
    '1.234,56': 123456, '-45,00': -4500, '0,50': 50, '12.345.678,90': 1234567890, '-1.234,56': -123456, '45,00': 4500 };
  for (const [raw, p] of Object.entries(ok)) assert.equal(groundAmount(raw), p, raw);
  for (const o of Object.values(ok)) assert.ok(Object.is(0 + o, o));
  assert.ok(Object.is(groundAmount('-0.00'), 0)); assert.ok(Object.is(groundAmount('(0.00)'), 0));
  for (const bad of ['', ' 1.00', '1.00 ', '1.0', '1.000', '1,00.00', '1,2345.00', '.50', 'abc', '--1.00', '(1.00', '1.00)', '(-1.00)', '1.00--', '1.00 cr', '1.00 XX', '1.00CR', '1,234,56', '1.234.56', '1,234,567', '1 234.56', null, undefined, 5, {}, [], '1.234,5', '(1,00)', '1,00-', '1.234,56 CR', '12.34.567,89', '-(1.00)']) assert.equal(groundAmount(bad), null, String(bad));
  assert.equal(groundAmount('999.999'), null);
  assert.equal(groundAmount('1,000.00'), 100000); assert.equal(groundAmount('1,000,00'), null);
  assert.equal(groundAmount('7,23'), 723); assert.equal(groundAmount('1.000,00'), 100000);
});

test('dayNum accepts real calendar days only', () => {
  assert.equal(dayNum('1970-01-01'), 0); assert.equal(dayNum('1970-01-02'), 1); assert.equal(dayNum('2026-12-09') - dayNum('2026-12-04'), 5);
  assert.equal(dayNum('2028-03-01') - dayNum('2028-02-29'), 1); assert.equal(dayNum('2028-02-29') - dayNum('2028-02-28'), 1);
  for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-01', '26-01-01', '2026/01/01', '2026-01-01T00:00', ' 2026-01-01', '', 'x', null, undefined, 20260101, {}, '2026-01-32', '2026-01-00', '2026-01', '2026', '2026-01-0', '+002026-01-01', '2026-01-01Z']) assert.equal(dayNum(bad), null, String(bad));
  assert.equal(typeof dayNum('2026-01-01'), 'number');
});

const good = () => mk({
  bank: [['B1', '2026-11-03', 5000], ['B2', '2026-11-10', -2000], ['B3', '2026-11-12', 300, 'INT'], ['B4', '2026-11-20', 1200, 'FPI'], ['B5', '2026-11-21', -150, 'FEE']],
  book: [['L1', '2026-11-02', 5000], ['L2', '2026-11-10', -2000], ['L3', '2026-11-18', 700], ['L4', '2026-11-19', 500], ['L5', '2026-11-27', -900]],
});
const goodReport = (c) => report(c, { pairs: [{ bank: ['B1'], book: ['L1'] }, { bank: ['B2'], book: ['L2'] }, { bank: ['B4'], book: ['L3', 'L4'] }], bankOnly: ['B3', 'B5'], outstanding: ['L5'] });

test('a whole reconciliation is admitted and its difference is zero', () => {
  const c = good(), r = check(c, goodReport(c));
  assert.deepEqual(r, { ok: true, reasons: [], diff: 0 });
});

test('every way to be wrong has its own reason', () => {
  const c = good(), R = () => goodReport(c), rs = (r, cc = c) => check(cc, r).reasons;
  assert.deepEqual(rs({ ...R(), pairs: [{ bank: ['B1'], book: ['L2'] }, ...R().pairs.slice(1)] }), ['book-uncovered', 'line-reused', 'pair-lag', 'pair-sign', 'pair-unequal']);
  assert.deepEqual(rs({ ...R(), pairs: R().pairs.slice(0, 2), outstanding: ['L5', 'L3', 'L4'] }), ['bank-uncovered', 'outstanding-late']);
  assert.deepEqual(rs({ ...R(), bankOnly: ['B3'] }), ['bank-uncovered']);
  assert.deepEqual(rs({ ...R(), outstanding: [] }), ['book-uncovered']);
  assert.deepEqual(rs({ ...R(), bankOnly: ['B3', 'B5', 'B1'] }), ['line-reused', 'bank-only-code'].sort());
  assert.deepEqual(rs({ ...R(), amounts: { ...R().amounts, B1: 5001 } }), ['amount-claimed']);
  assert.deepEqual(rs({ ...R(), amounts: { B1: 5000 } }), ['amount-claimed']);
  const a = { ...R().amounts }; delete a.B2; assert.deepEqual(rs({ ...R(), amounts: a }), ['amount-claimed']);
  assert.deepEqual(rs({ ...R(), pairs: [...R().pairs, { bank: ['B9'], book: ['L1'] }] }), ['line-reused', 'unknown-line']);
  assert.deepEqual(rs({ ...R(), pairs: [...R().pairs.slice(0, 2), { bank: ['B4'], book: ['L3', 'L9'] }] }), ['book-uncovered', 'unknown-line']);
  assert.deepEqual(rs({ ...R(), outstanding: ['L5', 'L9'] }), ['unknown-line']);
  assert.deepEqual(rs({ ...R(), bankOnly: ['B3', 'B5', 'B9'] }), ['unknown-line']);
  assert.deepEqual(rs({ ...R(), pairs: [{ bank: ['B1', 'B2'], book: ['L1'] }, ...R().pairs.slice(2)], bankOnly: ['B3', 'B5'] }), ['book-uncovered', 'pair-shape', 'pair-unequal'].sort().filter((x) => x !== 'pair-unequal'));
  assert.deepEqual(rs({ ...R(), pairs: [{ bank: [], book: ['L1'] }, ...R().pairs.slice(1)] }), ['bank-uncovered', 'pair-shape']);
  assert.deepEqual(rs({ ...R(), pairs: [{ bank: ['B1'], book: [] }, ...R().pairs.slice(1)] }), ['book-uncovered', 'pair-shape']);
});

test('a pair must agree in pence, in sign and within the lag', () => {
  const c = mk({ bank: [['B1', '2026-11-10', 5000], ['B2', '2026-11-10', -5000]], book: [['L1', '2026-11-05', 5000], ['L2', '2026-11-16', -5000]] });
  assert.deepEqual(check(c, report(c, { pairs: [{ bank: ['B1'], book: ['L1'] }, { bank: ['B2'], book: ['L2'] }] })).reasons, ['pair-lag']);
  const ok = mk({ bank: [['B1', '2026-11-10', 5000], ['B2', '2026-11-10', -5000]], book: [['L1', '2026-11-05', 5000], ['L2', '2026-11-15', -5000]] });
  assert.equal(check(ok, report(ok, { pairs: [{ bank: ['B1'], book: ['L1'] }, { bank: ['B2'], book: ['L2'] }] })).ok, true);
  const s = mk({ bank: [['B1', '2026-11-10', 5000]], book: [['L1', '2026-11-10', 5000]] });
  assert.equal(check(s, report(s, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).ok, true);
  const neg = mk({ bank: [['B1', '2026-11-10', 5000], ['B2', '2026-11-10', 0]], book: [['L1', '2026-11-10', 7000], ['L2', '2026-11-10', -2000], ['L3', '2026-11-10', 0]] });
  assert.deepEqual(check(neg, report(neg, { pairs: [{ bank: ['B1'], book: ['L1', 'L2'] }, { bank: ['B2'], book: ['L3'] }] })).reasons, ['pair-sign']);
  const swap = mk({ bank: [['B1', '2026-11-10', 5000]], book: [['L1', '2026-11-10', -5000]], bankClosing: 105000, bookClosing: 95000 });
  assert.deepEqual(check(swap, report(swap, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['pair-sign', 'pair-unequal']);
  const lagEnd = mk({ bank: [['B1', '2026-11-10', 5000]], book: [['L1', '2026-11-16', 5000]] });
  assert.deepEqual(check(lagEnd, report(lagEnd, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['pair-lag']);
});

test('bank-only needs a fee or interest code; outstanding needs the last days of the period', () => {
  const c = mk({ end: '2026-11-30', bank: [['B1', '2026-11-10', -100, 'FEE'], ['B2', '2026-11-11', 100, 'INT'], ['B3', '2026-11-12', -100, 'DD']], book: [['L1', '2026-11-25', 10], ['L2', '2026-11-24', 20], ['L3', '2026-11-30', 30]] });
  assert.deepEqual(check(c, report(c, { bankOnly: ['B1', 'B2', 'B3'], outstanding: ['L1', 'L3'] })).reasons, ['bank-only-code', 'book-uncovered']);
  assert.deepEqual(check(c, report(c, { bankOnly: ['B1', 'B2'], outstanding: ['L1', 'L2', 'L3'] })).reasons, ['bank-uncovered', 'outstanding-late']);
  const d = mk({ end: '2026-11-30', book: [['L1', '2026-11-25', 10], ['L2', '2026-11-30', 20]] });
  assert.equal(check(d, report(d, { outstanding: ['L1', 'L2'] })).ok, true);
  const after = mk({ end: '2026-11-30', book: [['L1', '2026-12-01', 10]] });
  assert.deepEqual(check(after, report(after, { outstanding: ['L1'] })).reasons, ['outstanding-late']);
  const z = mk({ bank: [['B1', '2026-11-10', 0]], book: [['L1', '2026-11-10', 0]] });
  assert.deepEqual(check(z, report(z, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['pair-sign']);
  const x = mk({ bank: [['B1', '2026-11-10', 100, 'FEE']] });
  assert.equal(check(x, report(x, { bankOnly: ['B1'] })).ok, true);
});

test('the statement must foot, the book must foot, the openings must agree', () => {
  const a = mk({ bank: [['B1', '2026-11-03', 5000]], book: [['L1', '2026-11-03', 5000]], bankClosing: 105001 });
  assert.deepEqual(check(a, report(a, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['bank-misfoot']);
  const b = mk({ bank: [['B1', '2026-11-03', 5000]], book: [['L1', '2026-11-03', 5000]], bookClosing: 104999 });
  assert.deepEqual(check(b, report(b, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['book-misfoot']);
  const c = mk({ bank: [['B1', '2026-11-03', 5000]], book: [['L1', '2026-11-03', 5000]] });
  c.book.opening = 99999; c.book.closing = 104999;
  assert.deepEqual(check(c, report(c, { pairs: [{ bank: ['B1'], book: ['L1'] }] })).reasons, ['opening-differs']);
});

test('the difference is worked out from the figures, not taken from the report', () => {
  const c = mk({ bank: [['B1', '2026-11-03', 5000, 'FEE']], book: [['L1', '2026-11-28', 700]] });
  assert.equal(check(c, report(c, { bankOnly: ['B1'], outstanding: ['L1'] })).diff, 0);
  const wrong = mk({ bank: [['B1', '2026-11-03', 5000, 'FEE']], book: [['L1', '2026-11-28', 700]], bankClosing: 105100 });
  assert.equal(check(wrong, report(wrong, { bankOnly: ['B1'], outstanding: ['L1'] })).diff, -100);
});

test('anything unreadable is refused, never thrown', () => {
  const c = good(), r = goodReport(c);
  const unreadable = { ok: false, reasons: ['unreadable'], diff: null };
  const bump = (f) => { const x = structuredClone(c); f(x); return x; };
  for (const bad of [null, undefined, 7, 'x', [], {}, { bank: {}, book: {}, period: {} }, bump((x) => { x.bank.lines[0].amount = '1.0'; }), bump((x) => { x.bank.lines[0].date = '2026-02-30'; }),
    bump((x) => { x.bank.lines[1].id = 'B1'; }), bump((x) => { x.book.entries[1].id = 'L1'; }), bump((x) => { x.period.end = 'soon'; }), bump((x) => { x.bank.opening = 1.5; }), bump((x) => { x.book.closing = '5'; }),
    bump((x) => { x.book.entries[0].amount = 1.5; }), bump((x) => { x.book.entries[0].date = 'x'; }), bump((x) => { x.bank.lines = null; }), bump((x) => { x.book.entries = 'x'; }), bump((x) => { x.bank.closing = NaN; }), bump((x) => { x.book.opening = Infinity; })]) {
    assert.deepEqual(check(bad, r), unreadable, JSON.stringify(bad)?.slice(0, 60));
  }
  for (const bad of [null, undefined, 7, 'x', [], { pairs: [null] }, { amounts: null }, {}, { amounts: {}, pairs: [{ bank: 'B1', book: 'L1' }] }, { ...r, pairs: [7] }]) assert.equal(check(c, bad).ok, false);
  assert.deepEqual(check(c, { ...r, pairs: [null] }), unreadable);
  assert.deepEqual(check(c, { ...r, pairs: [{ bank: 5 }] }).reasons.includes('pair-shape'), true);
  assert.equal(check(c, { ...r, extra: 1, pairs: r.pairs, bankOnly: r.bankOnly, outstanding: r.outstanding }).ok, true);
  assert.equal(check(c, { ...r, bankOnly: 'B3', outstanding: undefined }).ok, false);
  const proto = Object.create({ B1: 5000 }); assert.equal(check(c, { ...r, amounts: proto }).ok, false);
});

test('oracle is the organ\'s contract: the pool slice only, a held-out slice gets null', () => {
  const c = good(), o = oracle([c, c]), text = JSON.stringify(goodReport(c));
  assert.equal(o.size, 2);
  assert.equal(o.answer('pool', 0), String(100000 + 5000 - 2000 + 300 + 1200 - 150)); assert.equal(o.answer('pool', 1), o.answer('pool', 0));
  for (const [s, i] of [['heldOut', 0], ['labelled', 0], ['pool', 2], ['pool', -1], ['pool', 0.5], ['pool', '0'], ['pool', NaN], [undefined, 0]]) { assert.equal(o.answer(s, i), null, `${s} ${i}`); assert.equal(o.check(s, i, text), null, `${s} ${i}`); }
  assert.equal(o.check('pool', 0, text), true); assert.equal(o.check('pool', 1, text), true);
  assert.equal(o.check('pool', 0, text.replace('L5', 'L1')), false);
  for (const bad of ['', 'not json', '{', 'null', '7', undefined, null, {}]) assert.equal(o.check('pool', 0, bad), false, String(bad));
  const broken = structuredClone(c); broken.bank.lines[0].amount = 'x';
  assert.equal(oracle([broken]).answer('pool', 0), null); assert.equal(oracle([broken]).check('pool', 0, text), false);
  assert.equal(oracle([null]).answer('pool', 0), null); assert.equal(oracle([null]).check('pool', 0, text), false);
  for (const nope of [null, undefined, 7, 'x', {}]) assert.equal(oracle(nope).size, 0);
  assert.equal(oracle(null).check('pool', 0, text), null);
});

test('fuzz: whatever it is given, check answers with a verdict and never throws', () => {
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const junk = [null, undefined, 0, -1, 1.5, '', 'x', '2026-11-03', [], {}, [1], { a: 1 }, 'B1', 'L1', NaN, true];
  const pick = () => junk[Math.floor(rnd() * junk.length)];
  const c = good();
  for (let i = 0; i < 400; i++) {
    const r = { amounts: rnd() < 0.5 ? pick() : { B1: pick() }, pairs: rnd() < 0.5 ? [pick(), { bank: pick(), book: pick() }] : pick(), bankOnly: pick(), outstanding: rnd() < 0.5 ? [pick()] : pick() };
    const x = structuredClone(c); if (rnd() < 0.3) x.bank.lines[Math.floor(rnd() * 5)][['amount', 'date', 'id', 'code'][Math.floor(rnd() * 4)]] = pick();
    const v = check(rnd() < 0.2 ? pick() : x, r);
    assert.equal(typeof v.ok, 'boolean'); assert.ok(Array.isArray(v.reasons)); assert.equal(v.ok, v.reasons.length === 0);
    if (v.ok) assert.equal(v.diff, 0);
  }
});
