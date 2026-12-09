// plain.mjs — control "plain-training": plain tuning of the same knob does not beat the rewrite. Every window the rewrite set or
// added is swept over its whole range (0 to 7), the rest of the rewrite held as it is; the rewrite must score at least as well
// on the held half as the best of those sweeps. A rewrite that only turned a dial has to have turned it to the best place.
import { ship, canon } from '../../src/harness.mjs';
import { oracle } from '../../src/ledger.mjs';

const count = (plan, cases) => { const orc = oracle(cases); return cases.filter((c, i) => ship(c, i, plan, orc, true).outcome === 'shipped').length; };
const moved = (cand, base) => cand.steps.flatMap((s, at) => (Number.isInteger(s.window) && canon(s) !== canon(base.steps.find((b) => b.tool === s.tool)) ? [at] : []));
const sweeps = (cand, base) => moved(cand, base).flatMap((at) => Array.from({ length: 8 }, (_, w) => { const p = JSON.parse(JSON.stringify(cand)); p.steps[at].window = w; return p; }));
export const plain = (cand, base, held) => count(cand, held.cases) >= Math.max(0, ...sweeps(cand, base).map((p) => count(p, held.cases)));
