// score.mjs — the fitness: the share of the cases a plan reconciles AND the external ground admits. It sees no planted truth.
import { ship } from '../../src/harness.mjs';
import { oracle } from '../../src/ledger.mjs';

export const admitted = (plan, cases) => { const orc = oracle(cases); return cases.filter((c, i) => ship(c, i, plan, orc, true).outcome === 'shipped').length; };
export const score = (plan, cases) => admitted(plan, cases) / cases.length;
