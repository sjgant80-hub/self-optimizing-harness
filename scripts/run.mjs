// run.mjs — make H1's sealed run and write data/run-h1.json.
//   node scripts/run.mjs h1            only when the seal holds, the commit that holds it is on GitHub, and the blind corpus is the one
//                                      whose hashes were committed before any run
//   node scripts/run.mjs h1 --check    CI: make it again and compare with the committed file, byte for byte
// R1 is not made here: it is made one night at a time by scripts/night.mjs, and judged from data/nights.json by src/claims.mjs.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { generate } from '../blind/gen.mjs';
import { SEEDS, SIZES, runH1 } from '../src/run.mjs';
import { broken, sealHash } from './seal.mjs';
import { hashes } from './blind-commit.mjs';

const part = process.argv[2], check = process.argv.includes('--check');
const stop = (why) => { console.error(`not run: ${why}`); process.exit(1); };
if (part !== 'h1') stop('usage: node scripts/run.mjs h1 [--check]');
const changed = broken();
if (changed === null || changed.length) stop(changed === null ? 'the claims are not sealed yet' : `changed after the seal: ${changed.join(', ')}`);
const committed = JSON.parse(readFileSync('data/blind-commit.json', 'utf8'));
if (JSON.stringify(committed) !== JSON.stringify(hashes())) stop('the blind corpus is not the one committed before any run (data/blind-commit.json): refusing to run');
if (!check) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  const sealCommit = git('log', '--diff-filter=A', '--format=%H', '--', 'SEAL.json').split('\n').pop();
  if (!sealCommit) stop('the seal is not committed');
  git('fetch', '--quiet', 'origin');
  try { git('merge-base', '--is-ancestor', sealCommit, 'origin/main'); } catch { stop(`the seal commit ${sealCommit.slice(0, 7)} is not on GitHub yet: push it first`); }
}
const { cases, truth } = generate(SEEDS.h1, SIZES.h1);
const run = { v: 'self-optimizing-harness-run-h1/1', seal: sealHash(), committedOk: true, ...runH1(cases, truth, SEEDS.h1) };
const text = JSON.stringify(run, null, 1) + '\n';
if (check) {
  const same = existsSync('data/run-h1.json') && readFileSync('data/run-h1.json', 'utf8') === text;
  console.log(same ? 'H1 made again: byte for byte the committed data/run-h1.json' : 'H1 made again DIFFERS from data/run-h1.json');
  process.exit(same ? 0 : 1);
}
writeFileSync('data/run-h1.json', text);
console.log(`data/run-h1.json written · grounded wrong ${run.grounded.wrong}, shipped ${run.grounded.shipped}, held ${run.grounded.held} · ungrounded wrong ${run.ungrounded.wrong}`);
