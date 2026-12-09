// make-examples.mjs — pick three real cases from H1's blind corpus for the page: one the harness reconciles and the check admits, one the
// harness with no check would ship wrong (a plugged difference) and the check refuses, one in a statement style it cannot read.
// The picks are the first of each kind in the corpus's own order; nothing is chosen by hand.
//   node scripts/make-examples.mjs     write data/examples.json
import { writeFileSync } from 'node:fs';
import { generate } from '../blind/gen.mjs';
import { ship, run, verdict, PLAN_V0 } from '../src/harness.mjs';
import { oracle } from '../src/ledger.mjs';
import { SEEDS, SIZES } from '../src/run.mjs';

const { cases, truth } = generate(SEEDS.h1, SIZES.h1), orc = oracle(cases);
const g = cases.map((c, i) => ship(c, i, PLAN_V0, orc, true)), u = cases.map((c, i) => ship(c, i, PLAN_V0, orc, false));
const first = (f) => cases.findIndex((c, i) => f(c, i));
const pick = {
  clean: first((c, i) => truth[i].verdict === 'clean' && g[i].outcome === 'shipped' && g[i].report.pairs.length >= 4),
  plug: first((c, i) => u[i].outcome === 'shipped' && verdict(u[i], truth[i]) === 'wrong' && g[i].outcome === 'held' && u[i].report.tolerated.length > 0 && truth[i].kinds.length === 1),
  unread: first((c, i) => truth[i].verdict === 'clean' && run(c, PLAN_V0).unparsed.length > 0),
};
const out = { v: 'self-optimizing-harness-examples/1', note: 'the first case of each kind in the blind corpus, in its own order', seed: SEEDS.h1, cases: Object.fromEntries(Object.entries(pick).map(([k, i]) => [k, { index: i, case: cases[i], truth: truth[i] }])) };
writeFileSync('data/examples.json', JSON.stringify(out) + '\n');
console.log('data/examples.json', JSON.stringify(pick));
