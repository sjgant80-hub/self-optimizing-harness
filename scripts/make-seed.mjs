// make-seed.mjs — write seed.json: the genome's birth card for this build. Its good case is a run that meets every bar,
// its bad case is the same run with the grounded harness shipping one wrong result, and a thing that is not a run is out of its lane.
//   node scripts/make-seed.mjs
import { writeFileSync } from 'node:fs';
import { sampleRun } from '../test/helpers.mjs';

const good = sampleRun(), bad = sampleRun();
bad.h1.grounded.wrong = 1;
writeFileSync('seed.json', JSON.stringify({
  genome: '1', name: 'self-optimizing-harness', kind: 'repo',
  purpose: 'A grounded harness for finance reconciliation: it checks every output against the ledger\'s own books, ships nothing the check refuses, and rewrites its own tool calls from its checked traces under an honest monitor. Claims sealed before each run; failures stay on the page.',
  lane: { id: 'self-optimizing-harness-claims', accepts: 'a recorded run: the h1 record and the list of nightly r1 records that src/run.mjs and scripts/night.mjs make', refuses: 'anything that is not a run' },
  interface: { in: JSON.stringify(good), out: 'verified when every claim passes on the run; unverified when any fails; refused when what is given is not a run' },
  judge: { what: 'a run is verified only when every pre-registered claim passes on it', run: 'node genome/judge.mjs', cases: { good, bad } },
  boundary: { run: 'node genome/lane.mjs', inLane: good, outOfLane: { topping: 'cheese' }, escalate: 'kar' },
  health: { run: 'node genome/health.mjs' }, tombstone: { apply: 'node genome/tombstone.mjs apply', restore: 'node genome/tombstone.mjs restore' },
  provenance: { repo: 'sjgant80-hub/self-optimizing-harness', by: 'Kar, for Simon Gant', born: '2026-12-09', grownFrom: 'sjgant80-hub/house-standard' },
}) + '\n');
console.log('seed.json written');
