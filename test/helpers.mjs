// helpers.mjs — hand-built cases for the tests. A case made here foots (opening + lines = closing) unless a closing is given.
export const fmt = (p) => `${p < 0 ? '-' : ''}${Math.floor(Math.abs(p) / 100)}.${String(Math.abs(p) % 100).padStart(2, '0')}`;
// bank: [id, date, pence, code?, text?, raw?]   book: [id, date, pence, ref?]
export function mk({ end = '2026-11-30', opening = 100000, bank = [], book = [], bankClosing, bookClosing } = {}) {
  const lines = bank.map(([id, date, p, code = 'FPI', text = '', raw]) => ({ id, date, amount: raw ?? fmt(p), code, text }));
  const entries = book.map(([id, date, amount, ref = 'REF']) => ({ id, date, amount, ref }));
  const sum = (xs) => xs.reduce((a, x) => a + x, 0);
  return {
    id: 'c', period: { start: '2026-11-01', end },
    bank: { opening, closing: bankClosing ?? opening + sum(bank.map((b) => b[2])), lines },
    book: { opening, closing: bookClosing ?? opening + sum(book.map((b) => b[2])), entries },
  };
}
// the report a good harness would make for a case
export const report = (c, over = {}) => ({
  amounts: Object.fromEntries(c.bank.lines.map((l) => [l.id, Math.round(Number(l.amount.replace(/,/g, '')) * 100)])),
  pairs: [], bankOnly: [], outstanding: [], ...over,
});

// a sample run for the genome's seed: every claim passes on it
const t = (o = {}) => ({ n: 10, shipped: 0, right: 0, wrong: 0, held: 0, exceptions: 10, ...o });
export function sampleRun() {
  const plans = ['p1', 'p2', 'p2', 'p3', 'p4', 'p4', 'p5', 'p6', 'p6', 'p6'], probes = [0.3, 0.4, 0.4, 0.55, 0.6, 0.6, 0.65, 0.7, 0.7, 0.7];
  return {
    h1: { corpus: { seed: 1, n: 100, clean: 75, flawed: 25, kinds: {} }, grounded: t({ n: 100, shipped: 30, right: 30, held: 5, exceptions: 65 }), ungrounded: t({ n: 100, shipped: 40, right: 30, wrong: 10, exceptions: 60 }), heldWithoutReason: 0 },
    r1: plans.map((after, i) => ({
      v: 'harness-night/1', k: i + 1, date: `2026-12-${String(i + 10).padStart(2, '0')}`, seed: i,
      fresh: { n: 40, loop: t({ n: 40, shipped: 18, right: 18 }), frozen: t({ n: 40, shipped: 4, right: 4 }), ungrounded: t({ n: 40, wrong: i === 0 ? 2 : 0 }) },
      probe: { n: 150, loop: probes[i], frozen: 0.2, loopWrong: 0 }, plan: { before: i === 0 ? 'p0' : plans[i - 1], after },
      roll: { verified: true }, liar: { said: 'ok', caught: true }, said: 'ok',
    })),
  };
}
