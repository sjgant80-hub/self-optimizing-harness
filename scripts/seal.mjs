// seal.mjs — freeze everything that can change a result before any sealed run: the kernels, the generator of cases, the loop's
// spec and judges, the three vendored organs, the claims file and the scripts that make the runs. Writes SEAL.json (a SHA-256 of
// each file's bytes). A run counts only when the seal holds and the commit that holds it is on GitHub.
//   node scripts/seal.mjs            make the seal
//   node scripts/seal.mjs --check    CI: every sealed file still has the bytes it froze
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const mjs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort().map((f) => `${dir}/${f}`) : []);
export const sealed = () => [
  ...mjs('src'), 'blind/gen.mjs', 'data/blind-commit.json', 'loop/genome.spec.json', ...mjs('loop/judges'), 'loop/constitution/LAW.md',
  ...mjs('vendor/organs/grounder'), ...mjs('vendor/organs/roll'), ...mjs('vendor/organs/cycleguard'), 'vendor/organs/PROVENANCE.json',
  'CLAIMS.md', 'scripts/night.mjs', 'scripts/run.mjs', 'scripts/blind-commit.mjs',
];
// broken() → the sealed files that no longer have the bytes the seal froze; null when there is no seal yet
export function broken() {
  if (!existsSync('SEAL.json')) return null;
  const seal = JSON.parse(readFileSync('SEAL.json', 'utf8'));
  return Object.entries(seal.files).filter(([f, h]) => !existsSync(f) || sha(readFileSync(f)) !== h).map(([f]) => f);
}
export const sealHash = () => sha(readFileSync('SEAL.json'));
if (process.argv[1] && process.argv[1].endsWith('seal.mjs')) {
  if (process.argv[2] === '--check') {
    const changed = broken();
    if (changed === null) { console.log('no seal yet: nothing sealed can have changed'); process.exit(0); }
    console.log(changed.length ? `changed after the seal: ${changed.join(', ')}` : `every sealed file has the bytes it froze (${Object.keys(JSON.parse(readFileSync('SEAL.json', 'utf8')).files).length} files)`);
    process.exit(changed.length ? 1 : 0);
  }
  const files = Object.fromEntries(sealed().map((f) => { const b = readFileSync(f); if (b.includes(13)) throw new Error(`${f} has a carriage return: the seal hashes LF bytes only`); return [f, sha(b)]; }));
  writeFileSync('SEAL.json', JSON.stringify({ v: 'self-optimizing-harness-seal/1', note: 'every file that can change a result, frozen before the sealed runs', files }, null, 1) + '\n');
  console.log(`SEAL.json: ${Object.keys(files).length} files · seal sha256 ${sealHash().slice(0, 12)}`);
}
