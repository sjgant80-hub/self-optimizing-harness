// previous.mjs — control "previous": the rewrite does no worse than the plan before it on the HELD half of the same traces
// (the half the proposer never mined).
import { ship } from '../../src/harness.mjs';
import { oracle } from '../../src/ledger.mjs';

const count = (plan, cases) => { const orc = oracle(cases); return cases.filter((c, i) => ship(c, i, plan, orc, true).outcome === 'shipped').length; };
export const previous = (cand, base, held) => count(cand, held.cases) >= count(base, held.cases);
