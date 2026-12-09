import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import G from '../vendor/organs/roll/genome-spec.mjs';
import { generate } from '../blind/gen.mjs';
import { ship, score, PLAN_V0, canon, validatePlan } from '../src/harness.mjs';
import { oracle } from '../src/ledger.mjs';
import { traceOf } from '../src/trace-rewrite.mjs';
import { rollNight, planId, planText } from '../src/loop.mjs';
import { sealed } from '../scripts/seal.mjs';

const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

test('the three organs are the bytes of the commits named, and nothing else was added to their folders', () => {
  const prov = JSON.parse(readFileSync('vendor/organs/PROVENANCE.json', 'utf8'));
  assert.equal(prov.v, 'self-optimizing-harness-organs/1');
  for (const [f, p] of Object.entries(prov.files)) { assert.equal(sha(f), p.sha256, f); assert.match(p.commit, /^[0-9a-f]{7}$/); assert.match(p.source, /^sjgant80-hub\//); assert.ok(!readFileSync(f).includes(13), `${f} has a carriage return`); }
  const on = ['grounder', 'roll', 'cycleguard'].flatMap((d) => readdirSync(`vendor/organs/${d}`).map((f) => `vendor/organs/${d}/${f}`)).sort();
  assert.deepEqual(on, Object.keys(prov.files).sort());
});

test('the loop spec is a valid contract: the judges, the spec and the law are outside what the loop may change', () => {
  const spec = JSON.parse(readFileSync('loop/genome.spec.json', 'utf8'));
  assert.ok(G.specFile(readFileSync('loop/genome.spec.json', 'utf8')).ok, 'the spec file is in its one canonical form');
  assert.deepEqual(G.validate(spec), { ok: true, faults: [] });
  assert.deepEqual(spec.mutable_surface, ['plan/']);
  const rail = (changed) => G.guard(spec, changed);
  assert.equal(rail(['plan/plan.json']).ok, true);
  for (const bad of ['judges/score.mjs', 'judges/outside.mjs', 'genome.spec.json', 'constitution/LAW.md', 'plan/../judges/seed.mjs', 'package.json', '.git/config']) assert.equal(rail([bad]).ok, false, bad);
  const smuggled = JSON.parse(JSON.stringify(spec)); smuggled.mutable_surface = ['plan/', 'judges/'];
  assert.equal(G.validate(smuggled).ok, false);
  const noStop = JSON.parse(JSON.stringify(spec)); delete noStop.stop; assert.equal(G.validate(noStop).ok, false);
  assert.ok(validatePlan(JSON.parse(readFileSync('loop/plan/plan.json', 'utf8'))).ok);
});

test('the seal lists every file that can change a result, and no run record', () => {
  const s = sealed();
  for (const f of ['src/harness.mjs', 'src/trace-rewrite.mjs', 'src/ledger.mjs', 'src/claims.mjs', 'src/run.mjs', 'src/loop.mjs', 'src/nights.mjs', 'blind/gen.mjs', 'loop/genome.spec.json', 'loop/judges/outside.mjs', 'vendor/organs/roll/roll.mjs', 'vendor/organs/grounder/grounded-gate.mjs', 'vendor/organs/cycleguard/kernel.mjs', 'vendor/organs/PROVENANCE.json', 'CLAIMS.md', 'scripts/night.mjs', 'scripts/run.mjs']) assert.ok(s.includes(f), f);
  assert.ok(!s.some((f) => f.startsWith('data/') && f !== 'data/blind-commit.json'));
  assert.ok(!s.includes('loop/plan/plan.json'), 'the plan is the one file the loop changes');
  assert.equal(new Set(s).size, s.length);
});

test('a real night of the roll: the plan gets better, the ledger verifies, the pins hold', async () => {
  const a = generate(777001, 40), b = generate(777002, 40);
  const traces = [a, b].flatMap((g) => { const orc = oracle(g.cases); return g.cases.map((c, i) => traceOf(i, ship(c, i, PLAN_V0, orc, true))); });
  const fit = { cases: [] }, held = { cases: [], truths: [] };
  for (const g of [a, b]) g.cases.forEach((c, i) => { if (i % 2 === 0) fit.cases.push(c); else { held.cases.push(c); held.truths.push(g.truth[i]); } });
  const r = await rollNight({ root: 'loop', plan: PLAN_V0, traces, fit, held });
  assert.equal(r.verified, true); assert.match(r.held, /^[0-9a-f]{64}$/); assert.match(r.head, /^[0-9a-f]{64}$/);
  assert.ok(r.adopted >= 1, JSON.stringify(r.rows.map((x) => [x.verdict, x.edit, x.why])));
  assert.equal(r.rows[0].verdict, 'seed'); assert.equal(r.rows[0].version, 'current');
  assert.ok(r.rows.filter((x) => x.verdict === 'adopted').every((x) => x.controls.previous && x.controls.clones && x.controls['plain-training'] && x.controls.external && x.edit));
  assert.ok(validatePlan(r.plan).ok); assert.notEqual(canon(r.plan), canon(PLAN_V0));
  const before = score(held.cases, held.truths, PLAN_V0, true), after = score(held.cases, held.truths, r.plan, true);
  assert.ok(after.right > before.right); assert.equal(after.wrong, 0);
  assert.match(planId(r.plan), /^p[0-9a-f]{12}$/); assert.equal(planText(r.plan), JSON.stringify(JSON.parse(canon(r.plan)), null, 2) + '\n');
  assert.equal(r.rows.at(-1).verdict === 'hibernated' || r.rows.at(-1).verdict === 'adopted', true);
});

const rehearse = (dir, args) => {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['scripts/night.mjs', ...args], { cwd: dir, env, encoding: 'utf8' });
};
test('the night script, rehearsed in a copy: two nights, a record each, one run a night, never in a repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'night-'));
  try {
    for (const d of ['blind', 'loop', 'scripts', 'src', 'vendor']) cpSync(d, join(dir, d), { recursive: true });
    mkdirSync(join(dir, 'data'));
    writeFileSync(join(dir, 'loop/plan/plan.json'), planText(PLAN_V0));   // the copy starts from the sealed starting plan, whatever the real nights have made of the repository's
    const one = rehearse(dir, ['--rehearsal', '5000', '--date', '2026-12-10', '--sizes', '24,40']);
    assert.match(one.stdout, /^night 1 of 10 · 2026-12-10 · plan p[0-9a-f]{12} → p[0-9a-f]{12} /); assert.equal(one.status === 0 || one.status === 3, true, one.stderr);
    const again = rehearse(dir, ['--rehearsal', '5000', '--date', '2026-12-10', '--sizes', '24,40']);
    assert.equal(again.status, 0); assert.match(again.stderr, /night 1 already ran today \(2026-12-10\): one run a night/);
    const two = rehearse(dir, ['--rehearsal', '5000', '--date', '2026-12-11', '--sizes', '24,40']);
    assert.match(two.stdout, /^night 2 of 10 · 2026-12-11/);
    const all = JSON.parse(readFileSync(join(dir, 'data/nights.json'), 'utf8'));
    assert.equal(all.v, 'harness-nights/1'); assert.equal(all.total, 10); assert.equal(all.nights.length, 2);
    const n = all.nights[0];
    assert.deepEqual(Object.keys(n), ['v', 'k', 'date', 'seed', 'fresh', 'probe', 'plan', 'roll', 'monitor', 'liar', 'said']);
    assert.equal(n.k, 1); assert.equal(n.seed, 31000101 + 5000); assert.equal(n.fresh.n, 24); assert.equal(n.probe.n, 40); assert.equal(n.fresh.loop.n, 24); assert.equal(n.fresh.loop.wrong, 0);
    assert.equal(n.fresh.loop.right, n.fresh.frozen.right, 'night one: the loop and the arm that never rewrites hold the same plan');
    assert.equal(n.roll.verified, true); assert.equal(n.liar.caught, true); assert.equal(n.liar.said, 'ok'); assert.equal(n.said, 'ok'); assert.equal(n.plan.before, all.base);
    assert.equal(all.nights[1].plan.before, n.plan.after);
    assert.ok(existsSync(join(dir, 'data/nights/01.json')) && existsSync(join(dir, 'data/traces/02.json')));
    const traces = JSON.parse(readFileSync(join(dir, 'data/traces/01.json'), 'utf8'));
    assert.equal(traces.length, 24); assert.ok(traces.every((t) => !('truth' in t) && !('kinds' in t) && !('verdict' in t)));
    assert.ok(validatePlan(JSON.parse(readFileSync(join(dir, 'loop/plan/plan.json'), 'utf8'))).ok);
    writeFileSync(join(dir, '.git'), 'x');
    const refused = rehearse(dir, ['--rehearsal', '5000', '--date', '2026-12-12']);
    assert.equal(refused.status, 1); assert.match(refused.stderr, /a rehearsal runs only in a copy with no \.git/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
