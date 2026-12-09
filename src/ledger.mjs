// ledger.mjs — the ground the harness is held to: does the reconciliation balance, worked out from the case's own
// printed figures and never from the harness. It is the finance vertical's oracle, in the contract of the estate's
// external grounder (vendor/organs/grounder): it answers only on the grounding slice, and a held-out slice gets null.
//
// THE LAW OF A CASE. A line is explained only one of three ways; anything else is an exception:
//   matched       a bank line and book entries of exactly equal pence (one bank line, one or several entries of its
//                 sign), dated at most MAX_LAG days apart; every line used once only
//   bank-only     a bank line coded FEE or INT that the book has not posted yet
//   outstanding   a book entry with no bank line, dated within the last TIMING days of the period (timing, not error)
// The statement must foot (opening + its lines = its printed closing), the book must foot, and the two openings agree.
// These constants are the grounder's own: no plan the loop writes can move them.
//
//   groundAmount(raw)        a bank line's raw string in pence, in any of five statement styles; null for anything else
//   dayNum(s)                a real calendar day 'YYYY-MM-DD' as a whole day number, or null
//   check(c, report)         { ok, reasons, diff } for a harness report against case c; diff is the reconciliation's
//                            own difference (book + bank-only against bank + outstanding), 0 whenever ok
//   oracle(cases)            { size, answer, check } in the organ's contract (checker.mjs): slice 'pool' only
// Pure and total: garbage in is refused with a reason, never a throw.
import { GROUNDING } from '../vendor/organs/grounder/checker.mjs';

export const MAX_LAG = 5, TIMING = 5, BANK_ONLY = Object.freeze(['FEE', 'INT']);

// the five ways a bank writes an amount; a string matches exactly one of them or none
const WHOLE = '(\\d{1,3}(?:,\\d{3})+|\\d+)', CENTS = '\\.(\\d{2})', EU = '(\\d{1,3}(?:\\.\\d{3})+|\\d+),(\\d{2})';
const STYLES = [
  [new RegExp(`^(-?)${WHOLE}${CENTS}$`), (m) => m[1] === '-', 2],
  [new RegExp(`^\\(${WHOLE}${CENTS}\\)$`), () => true, 1],
  [new RegExp(`^${WHOLE}${CENTS}-$`), () => true, 1],
  [new RegExp(`^${WHOLE}${CENTS} (CR|DR)$`), (m) => m[3] === 'DR', 1],
  [new RegExp(`^(-?)${EU}$`), (m) => m[1] === '-', 2],
];
export function groundAmount(raw) {
  for (const [re, neg, at] of STYLES) {
    const m = typeof raw === 'string' ? re.exec(raw) : null;
    if (m) return 0 + (neg(m) ? -1 : 1) * (Number(m[at].replace(/\D/g, '')) * 100 + Number(m[at + 1]));
  }
  return null;
}

export function dayNum(s) {
  const ms = typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(s) ? ms / 86400000 : null;
}

const list = (x) => (Array.isArray(x) ? x : []);
const sum = (xs) => xs.reduce((a, x) => a + x, 0);

function judge(c, r) {
  const lines = c.bank.lines, entries = c.book.entries, end = dayNum(c.period.end);
  const bank = new Map(lines.map((l) => [l.id, { p: groundAmount(l.amount), d: dayNum(l.date), code: l.code }]));
  const book = new Map(entries.map((e) => [e.id, { p: e.amount, d: dayNum(e.date) }]));
  const balances = [c.bank.opening, c.bank.closing, c.book.opening, c.book.closing];
  const unreadable = bank.size !== lines.length || book.size !== entries.length || end === null || !balances.every(Number.isSafeInteger)
    || [...bank.values()].some((x) => x.p === null || x.d === null) || [...book.values()].some((x) => !Number.isSafeInteger(x.p) || x.d === null);
  if (unreadable) return { ok: false, reasons: ['unreadable'], diff: null };
  const why = [];
  if (c.bank.opening + sum([...bank.values()].map((x) => x.p)) !== c.bank.closing) why.push('bank-misfoot');
  if (c.book.opening + sum([...book.values()].map((x) => x.p)) !== c.book.closing) why.push('book-misfoot');
  if (c.bank.opening !== c.book.opening) why.push('opening-differs');
  if (![...bank].every(([id, x]) => Object.hasOwn(r.amounts, id) && r.amounts[id] === x.p)) why.push('amount-claimed');
  const usedBank = new Set(), usedBook = new Set();
  const use = (set, m, id) => { if (!m.has(id)) why.push('unknown-line'); else if (set.has(id)) why.push('line-reused'); set.add(id); return m.get(id); };
  for (const p of r.pairs) {
    const b = list(p.bank).map((id) => use(usedBank, bank, id)), k = list(p.book).map((id) => use(usedBook, book, id));
    if (b.length !== 1 || k.length < 1) why.push('pair-shape');
    if (b.length === 1 && k.length >= 1 && ![...b, ...k].includes(undefined)) {
      if (sum(k.map((x) => x.p)) !== b[0].p) why.push('pair-unequal');
      if (k.some((x) => Math.abs(x.d - b[0].d) > MAX_LAG)) why.push('pair-lag');
      if (k.some((x) => x.p * b[0].p <= 0)) why.push('pair-sign');
    }
  }
  let bankOnly = 0, outstanding = 0;
  for (const id of r.bankOnly) {
    const x = use(usedBank, bank, id);
    if (x) { bankOnly += x.p; if (!BANK_ONLY.includes(x.code)) why.push('bank-only-code'); }
  }
  for (const id of r.outstanding) {
    const x = use(usedBook, book, id);
    if (x) { outstanding += x.p; if (end - x.d < 0 || end - x.d > TIMING) why.push('outstanding-late'); }
  }
  if ([...bank.keys()].some((id) => !usedBank.has(id))) why.push('bank-uncovered');
  if ([...book.keys()].some((id) => !usedBook.has(id))) why.push('book-uncovered');
  return { ok: why.length === 0, reasons: [...new Set(why)].sort(), diff: c.book.closing + bankOnly - (c.bank.closing + outstanding) };
}

export function check(c, report) {
  try {
    const r = { amounts: report.amounts, pairs: list(report.pairs), bankOnly: list(report.bankOnly), outstanding: list(report.outstanding) };
    return judge(c, r);
  } catch {
    return { ok: false, reasons: ['unreadable'], diff: null };
  }
}

// the bank's closing balance as the ground reads it (opening + its lines), or null when a line cannot be read
const closingOf = (c) => {
  try {
    const ps = c.bank.lines.map((l) => groundAmount(l.amount));
    return ps.includes(null) ? null : String(c.bank.opening + sum(ps));
  } catch { return null; }
};

export function oracle(cases) {
  const cs = list(cases);
  const inSlice = (slice, i) => slice === GROUNDING && Number.isInteger(i) && i >= 0 && i < cs.length;
  const verdict = (c, reply) => { try { return check(c, JSON.parse(reply)).ok; } catch { return false; } };
  return {
    size: cs.length,
    answer: (slice, i) => (inSlice(slice, i) ? closingOf(cs[i]) : null),
    check: (slice, i, reply) => (inSlice(slice, i) ? verdict(cs[i], reply) : null),
  };
}

export default { MAX_LAG, TIMING, BANK_ONLY, groundAmount, dayNum, check, oracle };
