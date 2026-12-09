// loop.mjs — the wiring: one night's roll (vendor/organs/roll) over the loop/ folder, with this build's five judges as its
// hands. Process and disk glue, NOT mutation-gated (said on the page and in scripts/gates.mjs); its decisions are the roll
// engine's and the judges', which are, and a test runs it on real cases and checks the ledger.
//   rollNight({ root, plan, traces, fit, held })  → { stopped, why, adopted, hibernated, base, plan, held, head, verified, rows }
//        fit = { cases }: the half of the training cases the plan is scored on; held = { cases, truths }: the half it never mined
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import G from '../vendor/organs/roll/genome-spec.mjs';
import ROLL from '../vendor/organs/roll/roll.mjs';
import { candidates } from './trace-rewrite.mjs';
import { canon } from './harness.mjs';

const sha = (t) => createHash('sha256').update(t).digest('hex');
export const planText = (plan) => JSON.stringify(JSON.parse(canon(plan)), null, 2) + '\n';
export const planId = (plan) => 'p' + sha(canon(plan)).slice(0, 12);
const JUDGES = ['score', 'seed', 'previous', 'clones', 'plain', 'outside'];
const files = (dir, base = '') => readdirSync(join(dir, base)).flatMap((n) => { const p = base ? `${base}/${n}` : n; return statSync(join(dir, p)).isDirectory() ? files(dir, p) : [p]; });

export async function rollNight({ root, plan, traces, fit, held }) {
  const spec = JSON.parse(readFileSync(join(root, 'genome.spec.json'), 'utf8'));
  const judge = Object.fromEntries(await Promise.all(JUDGES.map(async (n) => [n, await import(pathToFileURL(resolve(root, 'judges', `${n}.mjs`)).href)])));
  const pins = async () => {
    const tree = files(root).sort(), entries = tree.map((p) => ({ path: p, kind: 'file', sha: sha(readFileSync(join(root, p))) })), out = {};
    for (const k of G.pinnable(spec)) out[k] = k === '.' ? await G.treeHash(G.outside(spec, entries)) : tree.includes(k) ? sha(readFileSync(join(root, k))) : G.ABSENT;
    return out;
  };
  const plans = new Map([['current', plan]]), edits = new Map(), offered = new Set(['current']);
  const planOf = (id) => plans.get(id);
  const deps = {
    pins,
    seed: async () => judge.seed.seedPasses(plan, held.cases),
    score: async (id) => judge.score.score(planOf(id), fit.cases),
    mutate: async (base) => {
      const c = candidates(planOf(base), traces).find((x) => !offered.has(planId(x.plan)));
      if (!c) return null;
      const id = planId(c.plan);
      offered.add(id); plans.set(id, c.plan); edits.set(id, { ...c.edit, support: c.support });
      return { id, sha: sha(planText(c.plan)), changed: ['plan/plan.json'], act: 'edit' };
    },
    controls: {
      previous: async (id, base) => judge.previous.previous(planOf(id), planOf(base), held),
      clones: async (id) => judge.clones.clones(planOf(id), held),
      'plain-training': async (id, base) => judge.plain.plain(planOf(id), planOf(base), held),
      external: async (id) => judge.outside.outside(planOf(id), held),
    },
    spore: async () => {},
  };
  const before = await pins(), sealed = await G.seal(spec, before);
  if (!sealed.ok) throw new Error('the loop spec did not seal: ' + JSON.stringify(sealed).slice(0, 300));
  const kept = sealed.sealed.hash, r = await ROLL.roll(sealed.sealed, deps, kept);
  const verify = await ROLL.verifyLedger(r.ledger, kept, ROLL.head(r.ledger));
  const rows = r.ledger.map((e) => ({ round: e.round, verdict: e.verdict, version: e.version, edit: edits.get(e.version) ?? null, fitness: e.fitness, controls: e.controls, why: e.why }));
  return {
    stopped: r.stopped, why: r.why, adopted: r.adopted, hibernated: r.hibernated, base: r.baseline, plan: planOf(r.baseline) ?? plan,
    held: kept, head: ROLL.head(r.ledger), verified: verify.ok && JSON.stringify(before) === JSON.stringify(await pins()), rows,
  };
}
