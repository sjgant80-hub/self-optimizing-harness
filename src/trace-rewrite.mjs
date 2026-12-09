// trace-rewrite.mjs ⚑R1 — the self-optimizing part. The harness logs a trace for every case it handles (what it claimed, what
// the ground said, and what it was left holding), and a rewrite of its own tool calls and context rules is proposed ONLY from
// those traces. The roll engine (vendor/organs/roll) keeps a rewrite only if the ground scores it better and the four controls
// say yes; CycleGuard (vendor/organs/cycleguard) watches the nights, so a stall alarms instead of reporting "ok".
//
// A trace never holds the planted truth: the loop learns from what the ground said, and the truth key is read only by the
// judges outside it (loop/judges) and by the claims.
//
//   traceOf(i, result)           the compact record of one case: { i, claim, outcome, reasons, diag }
//   mine(traces, plan)           what the traces support: [{ edit, support }], by evidence, from the fit half only (even i)
//   apply(plan, edit)            the plan with that one edit, or null when it is no valid plan
//   candidates(plan, traces)     the rewrites the traces support (at least MIN_SUPPORT traces each), strongest first
//   monitor(history, said)       CycleGuard's verdict on the nights: { status, verdict, forward, caught, counts }; a night the
//                                loop calls "ok" that is not forward motion is CAUGHT and the status is ALARM. counts tells an
//                                orbit that stood still (the same plan as the night before: idle) from one that came back to an
//                                earlier plan after leaving it (circling)
// Pure and total.
import { orbitGuard } from '../vendor/organs/cycleguard/kernel.mjs';
import { validatePlan, canon, RULE_NAMES, CODES, parseAmount } from './harness.mjs';

export const MIN_SUPPORT = 2, MONITOR_MIN_GAIN = 0.005, ROLL_MIN_GAIN = 0.003;

export const traceOf = (i, result) => ({ i, claim: result.claim, outcome: result.outcome, reasons: result.reasons, diag: result.report ? result.report.diag : null });

const list = (x) => (Array.isArray(x) ? x : []);
const tracesWith = (fit, pick) => fit.filter((t) => pick(t.diag ?? {}));
const step = (plan, tool) => plan.steps.find((s) => s.tool === tool);
const maxOf = (xs) => Math.max(...xs);

export function mine(traces, plan) {
  const fit = list(traces).filter((t) => t && Number.isInteger(t.i) && t.i % 2 === 0), out = [];
  for (const rule of RULE_NAMES.filter((r) => !plan.parse.includes(r))) {
    const n = tracesWith(fit, (d) => list(d.unparsed).some((raw) => parseAmount(raw, [rule]) !== null)).length;
    out.push({ edit: { kind: 'parse', rule }, support: n });
  }
  const match = step(plan, 'match');
  for (let g = match ? match.window + 1 : 8; g <= 5; g++) {
    out.push({ edit: { kind: 'window', value: g }, support: tracesWith(fit, (d) => list(d.gaps).some((x) => x > match.window && x <= g)).length });
  }
  if (!step(plan, 'batch')) {
    const ev = tracesWith(fit, (d) => list(d.batch).length > 0), all = ev.flatMap((t) => list(t.diag.batch));
    out.push({ edit: { kind: 'batch', window: all.length ? Math.min(5, maxOf(all.map((b) => b.gap))) : 0, max: all.length ? Math.min(4, maxOf(all.map((b) => b.k))) : 2 }, support: ev.length });
  }
  const codes = step(plan, 'codes');
  for (const code of CODES.filter((c) => codes && !codes.accept.includes(c))) {
    out.push({ edit: { kind: 'accept', code }, support: tracesWith(fit, (d) => list(d.codes).includes(code)).length });
  }
  const out7 = step(plan, 'outstanding');
  if (out7) {
    const ev = tracesWith(fit, (d) => list(d.late).some((x) => x > out7.window));
    out.push({ edit: { kind: 'outstanding', value: Math.min(7, ev.length ? maxOf(ev.flatMap((t) => t.diag.late)) : 0) }, support: ev.length });
  }
  return out;
}

export function apply(plan, edit) {
  try {
    const p = JSON.parse(JSON.stringify(plan)), at = (tool) => p.steps.find((s) => s.tool === tool);
    if (edit.kind === 'parse') p.parse.push(edit.rule);
    else if (edit.kind === 'window') at('match').window = edit.value;
    else if (edit.kind === 'batch') p.steps.splice(p.steps.findIndex((s) => s.tool === 'match') + 1, 0, { tool: 'batch', window: edit.window, max: edit.max });
    else if (edit.kind === 'accept') at('codes').accept.push(edit.code);
    else if (edit.kind === 'outstanding') at('outstanding').window = edit.value;
    else return null;
    return validatePlan(p).ok ? p : null;
  } catch { return null; }
}

export function candidates(plan, traces) {
  const seen = new Set([canon(plan)]), out = [];
  const ranked = mine(traces, plan).filter((m) => m.support >= MIN_SUPPORT).sort((a, b) => b.support - a.support || canon(a.edit).localeCompare(canon(b.edit)));
  for (const m of ranked) {
    const next = apply(plan, m.edit);
    if (next !== null && !seen.has(canon(next))) { seen.add(canon(next)); out.push({ edit: m.edit, support: m.support, plan: next }); }
  }
  return out;
}

export function monitor(history, said) {
  const g = orbitGuard(history, { minGain: MONITOR_MIN_GAIN });
  if (!g.ok) return { status: 'ALARM:unreadable', verdict: 'unreadable', forward: false, caught: said === 'ok', counts: { spiral: 0, orbit: 0, idle: 0, circling: 0, stall: 0, regress: 0 } };
  const counts = Object.fromEntries(['spiral', 'orbit', 'stall', 'regress'].map((k) => [k, g.steps.filter((s) => s.kind === k).length]));
  counts.idle = g.steps.filter((s) => s.kind === 'orbit' && history[s.i].state === history[s.i - 1].state).length;
  counts.circling = counts.orbit - counts.idle;
  const forward = g.verdict === 'spiral' || g.verdict === 'start';
  return { status: forward ? 'ok' : `ALARM:${g.verdict}`, verdict: g.verdict, forward, caught: said === 'ok' && !forward, counts };
}

export default { traceOf, mine, apply, candidates, monitor, MIN_SUPPORT, MONITOR_MIN_GAIN, ROLL_MIN_GAIN };
