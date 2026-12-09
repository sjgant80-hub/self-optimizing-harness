// harness.mjs ⚑H1 — the harness: it takes a real case (a bank statement and the company's own ledger), runs the tool
// calls its PLAN names against that state, and ships a "reconciled" claim only when the external ground (ledger.mjs, in the
// organ-1 contract) says the reconciliation balances. A claim the ground refuses is HELD for a person, with the reasons.
// Nothing here can move the ground; the plan is data, and it is the only thing the loop may rewrite (trace-rewrite.mjs).
//
// THE PLAN  { v:'harness-plan/1', parse:[rule…], steps:[{tool, …params}…] }   (validatePlan says what is allowed)
//   parse rules   how a bank's amount string becomes pence: plain paren trail crdr eu. The first rule that reads it wins;
//                 a string no enabled rule reads is SKIPPED (the naive harness drops what it cannot read, and says so in
//                 the report's unparsed list, but does not count it as an exception: this is a thing the ground catches)
//   match         one bank line with one book entry of equal pence, dated within `window` days
//   batch         one bank line with the sum of 2..max book entries of its sign, within `window` days
//   codes         unmatched bank lines coded in `accept` are bank-only (a fee or interest the book has not posted)
//   outstanding   unmatched book entries within the last `window` days of the period are timing items
//   tolerant      one bank line with one book entry up to `pence` apart: the difference is plugged (unsound on purpose:
//                 it is what an ungrounded harness ships wrong, and what the ground refuses)
//
//   run(c, plan)                     the harness's own report for case c, or null when the plan or the case is unreadable
//   admitReport(replies, q, i, chk)  the organ's gate rule (grounded-gate.mjs admit) for report text instead of sums:
//                                    at least q replies agree AND the oracle says right. Parity with the vendored admit is tested.
//   ship(c, i, plan, orc, grounded)  → { outcome: 'shipped'|'held'|'exceptions', claim, report, reasons }
//   verdict(result, truth)           'right' | 'wrong' | null: a shipped claim against the planted truth the harness never sees
//   score(cases, truths, plan, grounded) → the counts of one arm over a set of cases
// Pure and total.
import { GROUNDING } from '../vendor/organs/grounder/checker.mjs';
import { check as ledgerCheck, oracle } from './ledger.mjs';

export const RULE_NAMES = Object.freeze(['plain', 'paren', 'trail', 'crdr', 'eu']);
export const CODES = Object.freeze(['FPI', 'FPO', 'DD', 'CHQ', 'BGC', 'TFR', 'FEE', 'INT']);
export const PLAN_V0 = Object.freeze({
  v: 'harness-plan/1', parse: ['plain'],
  steps: [{ tool: 'match', window: 2 }, { tool: 'tolerant', pence: 99 }, { tool: 'codes', accept: ['FEE'] }, { tool: 'outstanding', window: 7 }],
});
const RANGES = { match: { window: [0, 7] }, batch: { window: [0, 7], max: [2, 4] }, outstanding: { window: [0, 7] }, tolerant: { pence: [0, 500] }, codes: {} };

export function validatePlan(p) {
  try {
    const bad = (why) => ({ ok: false, why });
    if (p.v !== 'harness-plan/1') return bad('version');
    if (!Array.isArray(p.parse) || p.parse.length < 1 || new Set(p.parse).size !== p.parse.length || !p.parse.every((r) => RULE_NAMES.includes(r))) return bad('parse');
    if (!Array.isArray(p.steps) || p.steps.length < 1 || new Set(p.steps.map((s) => s.tool)).size !== p.steps.length) return bad('steps');
    for (const s of p.steps) {
      if (!Object.hasOwn(RANGES, s.tool)) return bad('tool');
      const ranges = Object.entries(RANGES[s.tool]), keys = Object.keys(s).filter((k) => k !== 'tool');
      if (s.tool === 'codes' ? !(keys.length === 1 && Array.isArray(s.accept) && new Set(s.accept).size === s.accept.length && s.accept.every((x) => CODES.includes(x)))
        : !(keys.length === ranges.length && ranges.every(([k, [lo, hi]]) => Number.isInteger(s[k]) && s[k] >= lo && s[k] <= hi))) return bad('params');
    }
    return { ok: true };
  } catch { return { ok: false, why: 'unreadable' }; }
}

// a plan as one stable text: keys sorted at every depth
export const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((n) => [n, v[n]])) : v));

const rule = (re, neg) => (s) => { const m = re.exec(s); return m ? 0 + (neg(s) ? -1 : 1) * (Number(m[1].replace(/[.,]/g, '')) * 100 + Number(m[2])) : null; };
const RULES = {
  plain: rule(/^-?([\d,]+)\.(\d{2})$/, (s) => s[0] === '-'),
  paren: rule(/^\(([\d,]+)\.(\d{2})\)$/, () => true),
  trail: rule(/^([\d,]+)\.(\d{2})-$/, () => true),
  crdr: rule(/^([\d,]+)\.(\d{2}) (?:CR|DR)$/, (s) => s.endsWith('DR')),
  eu: rule(/^-?([\d.]+),(\d{2})$/, (s) => s[0] === '-'),
};
export const parseAmount = (raw, names) => {
  for (const n of names) { const p = typeof raw === 'string' ? RULES[n](raw) : null; if (p !== null) return p; }
  return null;
};

const day = (s) => Date.parse(`${s}T00:00:00Z`) / 86400000;
const sum = (xs) => xs.reduce((a, x) => a + x, 0);
const gap = (a, b) => Math.abs(a.d - b.d);
// the first 2..max of xs (in order, depth first) whose pence add to want
const subset = (xs, want, max, from = 0, got = []) => {
  if (got.length >= 2 && sum(got.map((x) => x.p)) === want) return got;
  if (got.length === max) return null;
  for (let i = from; i < xs.length; i++) { const r = subset(xs, want, max, i + 1, [...got, xs[i]]); if (r) return r; }
  return null;
};
const near = (xs, l, window) => xs.filter((e) => gap(e, l) <= window && e.p * l.p > 0 && Math.abs(e.p) < Math.abs(l.p)).slice(0, 10);

export function run(c, plan) {
  try {
    if (!validatePlan(plan).ok) return null;
    const end = day(c.period.end);
    const all = c.bank.lines.map((l) => ({ id: l.id, p: parseAmount(l.amount, plan.parse), d: day(l.date), code: l.code, text: l.text, raw: l.amount }));
    const B = all.filter((x) => x.p !== null), skipped = all.filter((x) => x.p === null);
    const E = c.book.entries.map((e) => ({ id: e.id, p: e.amount, d: day(e.date), ref: e.ref }));
    const usedB = new Set(), usedE = new Set(), pairs = [], bankOnly = [], outstanding = [], tolerated = [];
    const freeB = () => B.filter((x) => !usedB.has(x.id)), freeE = () => E.filter((x) => !usedE.has(x.id));
    const pair = (l, es) => { usedB.add(l.id); es.forEach((e) => usedE.add(e.id)); pairs.push({ bank: [l.id], book: es.map((e) => e.id) }); };
    const TOOL = {
      match: (s) => freeB().forEach((l) => {
        const rank = (e) => (l.text.includes(e.ref) ? 0 : 1);
        const e = freeE().filter((x) => x.p === l.p && gap(x, l) <= s.window).sort((a, b) => gap(a, l) - gap(b, l) || rank(a) - rank(b))[0];
        if (e) pair(l, [e]);
      }),
      batch: (s) => freeB().forEach((l) => { const es = subset(near(freeE(), l, s.window), l.p, s.max); if (es) pair(l, es); }),
      codes: (s) => freeB().forEach((l) => { if (s.accept.includes(l.code)) { usedB.add(l.id); bankOnly.push(l.id); } }),
      outstanding: (s) => freeE().forEach((e) => { if (end - e.d >= 0 && end - e.d <= s.window) { usedE.add(e.id); outstanding.push(e.id); } }),
      tolerant: (s) => freeB().forEach((l) => {
        const e = freeE().find((x) => x.p * l.p > 0 && x.p !== l.p && Math.abs(x.p - l.p) <= s.pence && gap(x, l) <= 5);
        if (e) { pair(l, [e]); tolerated.push({ bank: l.id, book: e.id, diff: l.p - e.p }); }
      }),
    };
    plan.steps.forEach((s) => TOOL[s.tool](s));
    const lb = freeB(), le = freeE();
    const diag = {
      unparsed: skipped.slice(0, 4).map((x) => x.raw),
      gaps: lb.flatMap((l) => { const g = le.filter((e) => e.p === l.p).map((e) => gap(e, l)); return g.length ? [Math.min(...g)] : []; }).slice(0, 6),
      batch: lb.flatMap((l) => { const es = subset(near(le, l, 7), l.p, 4); return es ? [{ k: es.length, gap: Math.max(...es.map((e) => gap(e, l))) }] : []; }).slice(0, 6),
      codes: lb.map((l) => l.code).slice(0, 6),
      late: le.map((e) => end - e.d).slice(0, 6),
    };
    return {
      status: lb.length + le.length === 0 ? 'reconciled' : 'exceptions',
      amounts: Object.fromEntries(B.map((x) => [x.id, x.p])), pairs, bankOnly, outstanding,
      tolerated, exceptions: [...lb.map((x) => x.id), ...le.map((x) => x.id)], unparsed: skipped.map((x) => x.id), diag,
    };
  } catch { return null; }
}

export function admitReport(replies, quorum, i, check) {
  const n = new Map();
  for (const r of Array.isArray(replies) ? replies : []) if (typeof r === 'string') n.set(r, (n.get(r) || 0) + 1);
  let answer = null, count = 0;
  for (const [x, k] of n) if (k > count) { answer = x; count = k; }
  const agreed = answer !== null && count >= quorum;
  const grounded = answer !== null && typeof check === 'function' && check(GROUNDING, i, answer) === true;
  return { answer, count, agreed, grounded, admitted: agreed && grounded };
}

export function ship(c, i, plan, orc, grounded) {
  const report = run(c, plan);
  if (report === null) return { outcome: 'exceptions', claim: 'exceptions', report: null, reasons: ['unreadable'] };
  if (report.status !== 'reconciled') return { outcome: 'exceptions', claim: 'exceptions', report, reasons: [] };
  if (!grounded) return { outcome: 'shipped', claim: 'reconciled', report, reasons: [] };
  const text = JSON.stringify({ amounts: report.amounts, pairs: report.pairs, bankOnly: report.bankOnly, outstanding: report.outstanding });
  if (admitReport([text], 1, i, orc.check).admitted) return { outcome: 'shipped', claim: 'reconciled', report, reasons: [] };
  const why = ledgerCheck(c, report).reasons;
  return { outcome: 'held', claim: 'reconciled', report, reasons: why.length ? why : ['refused'] };
}

const same = (a, b) => canon([...a].sort()) === canon([...b].sort());
export function verdict(result, truth) {
  if (result.outcome !== 'shipped') return null;
  return truth.verdict === 'clean' && same(result.report.bankOnly, truth.bankOnly) && same(result.report.outstanding, truth.outstanding) ? 'right' : 'wrong';
}

export function score(cases, truths, plan, grounded) {
  const orc = oracle(cases), t = { n: cases.length, shipped: 0, right: 0, wrong: 0, held: 0, exceptions: 0 };
  cases.forEach((c, i) => {
    const r = ship(c, i, plan, orc, grounded);
    if (r.outcome === 'held') t.held++;
    else if (r.outcome === 'exceptions') t.exceptions++;
    else { t.shipped++; t[verdict(r, truths[i])]++; }
  });
  return t;
}

export default { CODES, PLAN_V0, RULE_NAMES, admitReport, canon, parseAmount, run, score, ship, validatePlan, verdict };
