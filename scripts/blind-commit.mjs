// blind-commit.mjs — pre-register H1's blind corpus BY HASH, before any harness run: the generator's bytes, the seed, and the
// hash of the cases and of the planted truth that the sealed seed makes. The hashes are committed; the cases are not printed.
//   node scripts/blind-commit.mjs            write data/blind-commit.json (never remade once it exists)
//   node scripts/blind-commit.mjs --check    the generator, seed and corpus still make exactly the committed hashes
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { generate } from '../blind/gen.mjs';
import { SEEDS, SIZES } from '../src/run.mjs';

export const sha = (x) => createHash('sha256').update(x).digest('hex');
export const hashes = () => {
  const { cases, truth } = generate(SEEDS.h1, SIZES.h1);
  return { v: 'self-optimizing-harness-blind/1', generatorSha256: sha(readFileSync('blind/gen.mjs')), seed: SEEDS.h1, count: SIZES.h1, casesSha256: sha(JSON.stringify(cases)), truthSha256: sha(JSON.stringify(truth)) };
};
if (process.argv[1] && process.argv[1].endsWith('blind-commit.mjs')) {
  const now = hashes();
  if (process.argv[2] === '--check') {
    const then = existsSync('data/blind-commit.json') ? JSON.parse(readFileSync('data/blind-commit.json', 'utf8')) : null;
    const same = then !== null && JSON.stringify(then) === JSON.stringify(now);
    console.log(same ? 'the blind corpus is exactly the one committed before any run' : 'the blind corpus is NOT the committed one');
    process.exit(same ? 0 : 1);
  }
  if (existsSync('data/blind-commit.json')) { console.error('data/blind-commit.json exists: a pre-registration is never remade'); process.exit(1); }
  writeFileSync('data/blind-commit.json', JSON.stringify(now, null, 1) + '\n');
  console.log(`data/blind-commit.json written · generator ${now.generatorSha256.slice(0, 12)} · cases ${now.casesSha256.slice(0, 12)} · truth ${now.truthSha256.slice(0, 12)}`);
}
