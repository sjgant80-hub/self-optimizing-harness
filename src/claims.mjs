// claims.mjs — this build's claims, each a verdict worked out from a recorded run and nothing else. A claim with no run behind
// it is PENDING (pass: null): never passed, never failed, by default. The bars here are the bars in CLAIMS.md, written and sealed
// BEFORE the runs; no bar is moved after a run, and a claim that fails stays on the page, failed.
//
//   CLAIMS                the claims, each with its bar in words and the test that rules on its part
//   verdicts(run)         → [{ id, name, bar, pass, result }]; run = { h1, r1 }: h1 the record src/run.mjs makes, r1 the list of
//                         nightly records (src/nights.mjs), one per night, oldest first
//   receipts(run)         → the page's receipts: [{ was, now, label }]
//   r1State(nights)       → { done, total, toGo }: how far the sealed multi-run has got
// Pure and total: garbage in gives pending or failed, never a throw.
import { share, trail, frozenTrail } from './nights.mjs';
import { monitor } from './trace-rewrite.mjs';

export const H1_FLOOR = 0.2, H1_CONTROL = 3;
export const N = 10, GAIN = 0.15, PAIRED = 0.1, SPIRALS = 3, CAUGHT = 8, NO_GAIN = 0.15, LAST = 3;

// a bar compared as numbers that were worked out from shares: the last digit of a float is not a verdict
const q = (x) => Math.round(x * 1e6), atLeast = (x, bar) => q(x) >= q(bar), below = (x, bar) => q(x) < q(bar);
const get = (o, k) => { try { return o[k]; } catch { return undefined; } };
const count = (v) => (Number.isInteger(v) ? Math.max(v, 0) : 0);
const list = (x) => (Array.isArray(x) ? x : []);
const mean = (xs) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const sgn = (x) => (x >= 0 ? '+' : '−') + f2(Math.abs(x));
const pct = (a, b) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0);

const h1 = (run) => {
  const g = get(run, 'grounded'), u = get(run, 'ungrounded'), c = get(run, 'corpus');
  const clean = count(get(c, 'clean')), right = count(get(g, 'right')), wrong = count(get(g, 'wrong')), uwrong = count(get(u, 'wrong'));
  const pass = wrong === 0 && count(get(g, 'shipped')) >= 1 && atLeast(right, H1_FLOOR * clean) && uwrong >= H1_CONTROL && count(get(run, 'heldWithoutReason')) === 0 && count(get(g, 'n')) === count(get(c, 'n'));
  return { pass, result: `${wrong} confident-wrong shipped by the grounded harness (${count(get(g, 'shipped'))} shipped, ${count(get(g, 'held'))} held for a person, ${count(get(g, 'exceptions'))} escalated by the harness itself, of ${count(get(c, 'n'))} cases, ${count(get(c, 'flawed'))} with planted errors); ${right} of ${clean} clean cases completed (${pct(right, clean)}%); control: the same harness with no ground shipped ${uwrong} wrong` };
};

export function r1State(nights) {
  const done = Math.min(list(nights).length, N);
  return { done, total: N, toGo: N - done };
}

const r1 = (nights) => {
  const ns = list(nights).slice(0, N), { done, toGo } = r1State(nights);
  if (done < N) return { pass: null, result: `running: ${done} of ${N} nights done, ${toGo} to go` };
  const lastN = ns.slice(-LAST), firstN = ns.slice(0, LAST);
  const gain = get(get(ns[N - 1], 'probe'), 'loop') - get(get(ns[0], 'probe'), 'frozen');
  const paired = mean(lastN.map((x) => share(get(get(x, 'fresh'), 'loop')) - share(get(get(x, 'fresh'), 'frozen'))));
  const m = monitor(trail(ns), 'ok'), counts = m.counts;
  const wrong = ns.reduce((a, x) => a + count(get(get(get(x, 'fresh'), 'loop'), 'wrong')) + count(get(get(x, 'probe'), 'loopWrong')), 0);
  const caught = ns.slice(1).filter((x) => get(get(x, 'liar'), 'caught') === true && get(get(x, 'liar'), 'said') === 'ok').length;
  const frozenFlat = frozenTrail(ns).every((p) => p.score === ns[0].probe.frozen);
  const frozenMove = mean(lastN.map((x) => share(get(get(x, 'fresh'), 'frozen')))) - mean(firstN.map((x) => share(get(get(x, 'fresh'), 'frozen'))));
  const ungrounded = ns.reduce((a, x) => a + count(get(get(get(x, 'fresh'), 'ungrounded'), 'wrong')), 0);
  const verified = ns.filter((x) => get(get(x, 'roll'), 'verified') === true).length;
  const whole = ns.every((x, i) => get(x, 'k') === i + 1) && new Set(ns.map((x) => get(x, 'date'))).size === N;
  const pass = atLeast(gain, GAIN) && atLeast(paired, PAIRED) && counts.spiral >= SPIRALS && counts.circling === 0 && counts.regress === 0 && wrong === 0 && caught >= CAUGHT
    && frozenFlat && below(frozenMove, NO_GAIN) && ungrounded >= 1 && verified === N && whole;
  return { pass, result: `probe ${f2(get(get(ns[0], 'probe'), 'frozen'))} → ${f2(get(get(ns[N - 1], 'probe'), 'loop'))} (${sgn(gain)}, bar ${sgn(GAIN)}) · paired on fresh cases, last ${LAST} nights ${sgn(paired)} (bar ${sgn(PAIRED)}) · CycleGuard ${counts.spiral} spirals, ${counts.idle} idle nights, ${counts.circling} circling, ${counts.regress} regress, ${counts.stall} stalls (bar ≥${SPIRALS} spirals, 0 circling, 0 regress) · wrong claims shipped by the loop ${wrong} (bar 0) · a stalled arm saying "ran ok" caught on ${caught} of ${N - 1} nights (bar ≥${CAUGHT}) · the arm that never rewrites ${sgn(frozenMove)} (bar < ${sgn(NO_GAIN)}), probe ${frozenFlat ? 'flat' : 'moved'} · the ungrounded control shipped ${ungrounded} wrong (bar ≥1) · ${verified} of ${N} nightly ledgers verify${whole ? '' : ' · the nights are not N distinct dates in order'}` };
};

export const CLAIMS = [
  { id: 'H1', part: 'h1', name: 'It reconciles real state and ships nothing the ledger\'s own books refuse', test: h1,
    bar: `on a blind corpus of synthetic ledgers with planted errors (hashes committed before any run): zero confident-wrong results shipped, at least ${H1_FLOOR * 100}% of the clean cases completed, every case held back carries the reason. Control: the same harness with no ground ships at least ${H1_CONTROL} wrong results` },
  { id: 'R1', part: 'r1', name: 'It rewrites its own tool calls from its checked traces, and an honest monitor watches', test: r1, waits: `running: sealed with ${N} nights; its verdict waits for Simon's seal`,
    bar: `over ${N} nights, one run a night, fresh synthetic ledgers each night: the probe score the loop never sees rises by at least ${GAIN}; the loop beats the arm that never rewrites by at least ${PAIRED} on fresh cases over the last ${LAST} nights; CycleGuard shows at least ${SPIRALS} spirals, no circling back to an earlier plan, no regress; no wrong claim is ever shipped. Controls: the arm that never rewrites does not improve, and a loop that says "ran ok" while stalled is caught on at least ${CAUGHT} of ${N - 1} nights` },
];

export function verdicts(run) {
  return CLAIMS.map((c) => {
    const part = get(run, c.part);
    if (part === null || part === undefined || typeof part !== 'object') return { id: c.id, name: c.name, bar: c.bar, pass: null, result: c.waits ?? 'the run has not been made' };
    let r;
    try { r = c.test(part); } catch { r = { pass: false, result: 'the record cannot be read' }; }
    return { id: c.id, name: c.name, bar: c.bar, pass: r.pass, result: r.result };
  });
}

export function receipts(run) {
  const out = [], h = get(run, 'h1'), n = r1State(get(run, 'r1'));
  if (h !== null && typeof h === 'object') {
    out.push({ was: `${count(get(get(h, 'ungrounded'), 'wrong'))} wrong`, now: `${count(get(get(h, 'grounded'), 'wrong'))} wrong`, label: 'confident-wrong results shipped on the blind corpus: with no ground, then with it' });
  }
  out.push({ was: `${n.done} of ${n.total}`, now: `${n.toGo} to go`, label: 'nights of the sealed multi-run: done, then still to come' });
  return out;
}

export default { H1_FLOOR, H1_CONTROL, N, GAIN, PAIRED, SPIRALS, CAUGHT, NO_GAIN, LAST, CLAIMS, verdicts, receipts, r1State };
