// run.mjs — the sealed numbers and the H1 run. Everything that can change a result is fixed here, in a sealed file, before any
// sealed run: the seeds, the sizes, and the one plan the first night starts from (harness.mjs PLAN_V0).
//   SEEDS            H1's blind corpus seed, the fixed probe's seed (the exam the loop never sees), and each night's seed
//   SIZES            H1's cases, a night's fresh cases, the probe's cases
//   runH1(cases, truths, seed)   the record of H1: the starting harness, grounded and ungrounded, on one corpus
// Pure and total on cases it is given.
import { score, ship, PLAN_V0 } from './harness.mjs';
import { oracle } from './ledger.mjs';

export const SEEDS = Object.freeze({ h1: 20261209, probe: 20261210, night: (k) => 31000000 + 101 * k });
export const SIZES = Object.freeze({ h1: 240, night: 40, probe: 150 });

export function runH1(cases, truths, seed) {
  const kinds = {}, flawed = truths.filter((t) => t.verdict === 'flawed');
  const orc = oracle(cases);
  const shippedWith = (grounded) => cases.map((c, i) => ship(c, i, PLAN_V0, orc, grounded));
  const g = shippedWith(true), u = shippedWith(false);
  truths.forEach((t, i) => t.kinds.forEach((k) => {
    kinds[k] ??= { n: 0, grounded: 0, ungrounded: 0 };
    kinds[k].n++;
    if (g[i].outcome === 'shipped') kinds[k].grounded++;
    if (u[i].outcome === 'shipped') kinds[k].ungrounded++;
  }));
  return {
    corpus: { seed, n: cases.length, clean: cases.length - flawed.length, flawed: flawed.length, kinds },
    grounded: score(cases, truths, PLAN_V0, true), ungrounded: score(cases, truths, PLAN_V0, false),
    heldWithoutReason: g.filter((r) => r.outcome === 'held' && r.reasons.length === 0).length,
  };
}
