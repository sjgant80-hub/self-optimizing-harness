// night.mjs — ONE night of the sealed multi-run (R1). No model, no Claude, no network except git: deterministic tool calls only.
//   node scripts/night.mjs [--push]                 the real night (a Windows scheduled task runs this once a day, in the daytime)
//   node scripts/night.mjs --rehearsal <base> --date YYYY-MM-DD [--sizes <night>,<probe>]   a rehearsal in a COPY of this repository (no .git): other seeds, no guards
// What a night does, in this order:
//   1 refuses unless the seal holds, its commit is on GitHub, the hour is outside 23:00-08:00 UTC and no night has run today
//   2 makes the night's fresh synthetic ledgers (sealed seed) and the fixed probe the loop never sees
//   3 runs three arms on the fresh cases: the loop's plan grounded, the never-rewriting starting plan grounded, the loop's plan with no ground
//   4 logs the loop arm's traces (no planted truth in them) and rolls one night: the roll engine keeps a rewrite only if the ground scores it
//     better and four controls agree (src/loop.mjs); the adopted plan is written to loop/plan/plan.json
//   5 scores the new plan on the probe, shows CycleGuard the nights, writes the night's record and data/nights.json
//   6 a night that is not forward motion exits 3 with ALARM: it is never reported "ok"
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { generate } from '../blind/gen.mjs';
import { ship, score, PLAN_V0, validatePlan, canon } from '../src/harness.mjs';
import { oracle } from '../src/ledger.mjs';
import { SEEDS, SIZES } from '../src/run.mjs';
import { traceOf, monitor } from '../src/trace-rewrite.mjs';
import { share, trail, frozenTrail, nightRecord } from '../src/nights.mjs';
import { rollNight, planId, planText } from '../src/loop.mjs';
import { N } from '../src/claims.mjs';
import { broken } from './seal.mjs';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
const rehearsal = opt('--rehearsal'), push = args.includes('--push');
const stop = (why, code = 1) => { console.error(`night not run: ${why}`); process.exit(code); };
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const seedOf = (k) => SEEDS.night(k) + (rehearsal ? Number(rehearsal) : 0);
const git = (...a) => execFileSync('git', ['-c', 'user.name=Simon Gant', '-c', 'user.email=sjgant80-hub@users.noreply.github.com', ...a], { encoding: 'utf8' }).trim();

if (rehearsal !== null) {
  if (existsSync('.git')) stop('a rehearsal runs only in a copy with no .git: it must never write into the real record');
} else {
  const hour = new Date().getUTCHours();
  if (hour >= 23 || hour < 8) stop('the night run owns this machine from 23:00 to 08:00 UTC: this runs in the daytime');
  const changed = broken();
  if (changed === null || changed.length) stop(changed === null ? 'the claims are not sealed yet' : `changed after the seal: ${changed.join(', ')}`);
  try {
    if (push) git('pull', '--ff-only', '--quiet');
    git('fetch', '--quiet', 'origin');
    const sealCommit = git('log', '--diff-filter=A', '--format=%H', '--', 'SEAL.json').split('\n').pop();
    git('merge-base', '--is-ancestor', sealCommit, 'origin/main');
  } catch { stop('the seal commit is not on GitHub (or git could not be reached): the night is not counted'); }
}
for (const d of ['data/nights', 'data/traces']) mkdirSync(d, { recursive: true });
const done = readdirSync('data/nights').filter((f) => /^\d+\.json$/.test(f)).sort().map((f) => read(`data/nights/${f}`));
const k = done.length + 1, date = rehearsal !== null ? opt('--date') : new Date().toISOString().slice(0, 10);
if (k > N) { console.log(`all ${N} nights are done: the multi-run is over and waits for judging`); process.exit(0); }
if (done.length && done[done.length - 1].date === date) stop(`night ${done.length} already ran today (${date}): one run a night`, 0);

let plan = read('loop/plan/plan.json');
if (!validatePlan(plan).ok) stop('loop/plan/plan.json is not a valid plan');
if (k === 1 && canon(plan) !== canon(PLAN_V0)) stop('the first night starts from the sealed starting plan, and loop/plan/plan.json is not it');
const before = planId(plan), base = planId(PLAN_V0);

// 2 · the fresh cases and the probe
const [sn, sp] = rehearsal !== null && opt('--sizes') ? opt('--sizes').split(',').map(Number) : [SIZES.night, SIZES.probe];
const batch = (kk) => generate(seedOf(kk), sn), probe = generate(SEEDS.probe + (rehearsal ? Number(rehearsal) : 0), sp);
const fresh = batch(k), orc = oracle(fresh.cases);
// 3 · three arms
const arms = { n: sn, loop: score(fresh.cases, fresh.truth, plan, true), frozen: score(fresh.cases, fresh.truth, PLAN_V0, true), ungrounded: score(fresh.cases, fresh.truth, plan, false) };
// 4 · the traces, then one night's roll
const traces = fresh.cases.map((c, i) => traceOf(i, ship(c, i, plan, orc, true)));
writeFileSync(`data/traces/${String(k).padStart(2, '0')}.json`, JSON.stringify(traces) + '\n');
const all = Array.from({ length: k }, (_, j) => (j + 1 === k ? traces : read(`data/traces/${String(j + 1).padStart(2, '0')}.json`))).flat();
const fit = { cases: [] }, held = { cases: [], truths: [] };
for (let j = 1; j <= k; j++) { const g = j === k ? fresh : batch(j); g.cases.forEach((c, i) => { if (i % 2 === 0) fit.cases.push(c); else { held.cases.push(c); held.truths.push(g.truth[i]); } }); }
const roll = await rollNight({ root: 'loop', plan, traces: all, fit, held });
if (roll.adopted > 0) { plan = roll.plan; writeFileSync('loop/plan/plan.json', planText(plan)); }
// 5 · the probe, the monitor, the record
const after = planId(plan), p = (pl) => score(probe.cases, probe.truth, pl, true);
const pLoop = p(plan), pFrozen = p(PLAN_V0);
const rec = nightRecord({
  k, date, seed: seedOf(k), fresh: arms, plan: { before, after },
  probe: { n: sp, loop: share(pLoop), frozen: share(pFrozen), loopWrong: pLoop.wrong },
  roll: { stopped: roll.stopped, adopted: roll.adopted, hibernated: roll.hibernated, held: roll.held, head: roll.head, verified: roll.verified, rows: roll.rows },
  monitor: null, liar: null, said: 'ok',
});
const nights = [...done, rec];
const mon = monitor(trail(nights), rec.said), liar = monitor(frozenTrail(nights), 'ok');
rec.monitor = mon;
rec.liar = { said: 'ok', status: liar.status, verdict: liar.verdict, caught: liar.caught };
writeFileSync(`data/nights/${String(k).padStart(2, '0')}.json`, JSON.stringify(rec, null, 1) + '\n');
writeFileSync('data/nights.json', JSON.stringify({ v: 'harness-nights/1', total: N, base, nights: [...done, rec] }, null, 1) + '\n');
console.log(`night ${k} of ${N} · ${date} · plan ${before} → ${after} (${roll.adopted} kept, ${roll.hibernated} set aside, roll ${roll.stopped}) · fresh loop ${share(arms.loop).toFixed(2)} vs never-rewriting ${share(arms.frozen).toFixed(2)} · probe ${share(pLoop).toFixed(2)} · wrong shipped ${arms.loop.wrong} · CycleGuard: ${mon.status}`);
if (push) {
  try {
    const kk = String(k).padStart(2, '0');
    // the page bakes the nights into itself, so it is rebuilt with them: a page that fails to build is left as it was and the night still counts
    try { const { page } = await import('./make-page.mjs'); writeFileSync('index.html', await page('.')); } catch (e) { console.error(`the page was not rebuilt: ${String(e.message).split('\n')[0]}`); }
    git('add', `data/nights/${kk}.json`, `data/traces/${kk}.json`, 'data/nights.json', 'loop/plan/plan.json', 'index.html');
    git('commit', '--quiet', '-m', `Night ${k} of ${N}: ${mon.status}, probe ${share(pLoop).toFixed(2)}`);
    git('push', '--quiet');
  } catch (e) { console.error(`the night is recorded here but could not be pushed: ${String(e.message).split('\n')[0]}`); }
}
if (!mon.forward) { console.error(`ALARM night ${k}: ${mon.status}: the loop said "ran ok" and CycleGuard says it did not move forward`); process.exit(3); }
