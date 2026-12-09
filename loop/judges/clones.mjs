// clones.mjs — control "clones": two fresh copies of the rewrite, one run in the order given and one in reverse, give the
// same outcome for every case. A plan whose answers depend on the order or on leftover state is not one plan.
import { ship, canon } from '../../src/harness.mjs';
import { oracle } from '../../src/ledger.mjs';

const outcomes = (plan, cases, order) => { const orc = oracle(cases), out = []; for (const i of order) out[i] = ship(cases[i], i, plan, orc, true).outcome; return out; };
export const clones = (cand, held) => {
  const a = JSON.parse(JSON.stringify(cand)), b = JSON.parse(JSON.stringify(cand)), fwd = held.cases.map((_, i) => i);
  return canon(outcomes(a, held.cases, fwd)) === canon(outcomes(b, held.cases, [...fwd].reverse()));
};
