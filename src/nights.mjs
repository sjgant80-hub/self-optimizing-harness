// nights.mjs — one night's record, and what CycleGuard is shown of the nights so far. A night's record holds numbers and ids only.
//   share(t)                      the share of a score's cases that were shipped right: right / n
//   trail(nights)                 the passes CycleGuard judges: the starting plan on the probe, then each night's plan on the probe
//   frozenTrail(nights)           the same for the arm that never rewrites: one state, one score, every night "ran ok"
//   nightRecord(parts)            the record of night k, with every field named
// Pure and total.
export const share = (t) => (t && t.n > 0 ? t.right / t.n : 0);

export function trail(nights) {
  const first = nights[0];
  return [{ state: first.plan.before, score: first.probe.frozen }, ...nights.map((x) => ({ state: x.plan.after, score: x.probe.loop }))];
}

export const frozenTrail = (nights) => [{ state: nights[0].plan.before, score: nights[0].probe.frozen }, ...nights.map((x) => ({ state: nights[0].plan.before, score: x.probe.frozen }))];

export function nightRecord(p) {
  return {
    v: 'harness-night/1', k: p.k, date: p.date, seed: p.seed,
    fresh: { n: p.fresh.n, loop: p.fresh.loop, frozen: p.fresh.frozen, ungrounded: p.fresh.ungrounded },
    probe: { n: p.probe.n, loop: p.probe.loop, frozen: p.probe.frozen, loopWrong: p.probe.loopWrong },
    plan: { before: p.plan.before, after: p.plan.after },
    roll: p.roll, monitor: p.monitor, liar: p.liar, said: p.said,
  };
}

export default { share, trail, frozenTrail, nightRecord };
