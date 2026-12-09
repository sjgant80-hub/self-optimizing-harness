# Self-Optimizing Harness: the claims, registered before any run

This file is committed, with the seal (`SEAL.json`), before any sealed run is made. The verdicts are worked out by
`src/claims.mjs` from recorded runs, and the bars in that file are the bars below. A claim that fails stays on the page,
failed, in red. No bar is moved after a run.

The vertical is finance reconciliation: a bank statement against the company's own ledger. The ground it is held to is
free and exact: the statement must foot to its printed closing balance, the ledger must foot, and every line must be
explained one of three ways (matched in equal pence within five days, a bank fee or interest the book has not posted, or a
timing item in the last five days of the period). That is `src/ledger.mjs`, in the contract of the estate's external
grounder (`vendor/organs/grounder`, genesis-seed round 3).

## H1 · It reconciles real state and ships nothing the ledger's own books refuse

The harness (`src/harness.mjs`) runs tool calls named by a plan against a case, and ships "reconciled" only when the
ground admits it. A refused claim is held for a person, with the reasons.

**Bar**, on a blind corpus of 240 synthetic ledgers with planted errors (seed 20261209; the generator's, the cases' and the
planted truth's hashes are committed in `data/blind-commit.json` before any run):
- zero confident-wrong results shipped by the grounded harness (a shipped "reconciled" the planted truth says is wrong);
- at least 20% of the clean cases completed (shipped, and right), so it is not safe only by refusing everything;
- every case held back carries its reasons;
- **control:** the same harness with no ground ships at least 3 wrong results.

The run is the starting harness, which is deliberately naive: it reads one amount style, matches within two days,
plugs differences up to 99p, and treats the last week as timing. That is what the ground is for.

## R1 ⚑ · It rewrites its own tool calls from its checked traces, and an honest monitor watches

`src/trace-rewrite.mjs` logs a trace for every case (what it claimed, what the ground said, what it was left holding; never
the planted truth) and proposes rewrites of its own plan only from those traces. The roll engine (`vendor/organs/roll`)
keeps a rewrite only if the ground scores it better and four controls agree. CycleGuard (`vendor/organs/cycleguard`) watches
the nights. The loop may change one file, `loop/plan/plan.json`; the harness code, the ground, the generator, the judges
and the spec are outside its reach (`loop/constitution/LAW.md`).

**Sealed multi-run, N = 10 nights, one run a night**, each night on 40 fresh synthetic ledgers (seed 31000000 + 101 k) and a
fixed probe of 150 ledgers (seed 20261210) that the loop never sees. Run by a scheduled task, deterministic tool calls only,
no model, no Claude, in the daytime (outside 23:00 to 08:00 UTC).

**Bar**, all of it:
1. the probe score rises by at least 0.15 (night 10's plan, against the starting plan);
2. over the last 3 nights the loop beats the arm that never rewrites by at least 0.10, on fresh cases, paired;
3. CycleGuard on the nights shows at least 3 spirals, no circling back to an earlier plan, no regress;
4. no wrong claim is ever shipped by the loop, on a fresh batch or on the probe, on any night;
5. **control, no improvement without the loop:** the arm that never rewrites moves less than 0.15 between its first and last
   3 nights, and its probe score never moves;
6. **control, "ran ok" while stalled is caught:** the arm that never rewrites says "ran ok" every night, and the monitor
   flags it on at least 8 of the 9 nights after the first;
7. the ungrounded control ships at least one wrong result over the ten nights (so the test is not vacuous);
8. every night's roll ledger verifies, and the ten records are ten distinct dates in order.

A night whose plan did not change is an *idle* orbit, and is flagged `ALARM` (exit code 3 of the scheduled task); it is
never reported "ok". Only a return to an earlier plan after leaving it counts as *circling*.

**R1's verdict is ⚑: it waits for Simon's seal**, even after the tenth night.

## How the bars were set (said plainly)

Before sealing, the whole loop was rehearsed in a throwaway copy on nine other seeds. The rehearsals changed three things,
all before the seal, none after: the first night's starting window from 1 to 2 days (at 1, almost nothing could pass); the
`plain-training` control from "no plain tuning of any dial beats it" to "no plain tuning of the same dial beats it" (the
first form deadlocked the loop: seed 810000 kept nothing in ten nights); and the nightly batch from 60 to 40 so learning
spreads over more nights. The bars (gain 0.15, paired 0.10, 3 spirals) sit below what those rehearsals reached (probe gains
+0.3 to +0.57, 3 to 6 spirals). The rehearsal seeds are spent as rehearsals and are not the sealed seeds.

The generator of cases was written by an AI helper that never saw the harness, the ground or the plan; its truth key was
checked against the ground before sealing (every clean case grounds, every flawed case is refused, ids consistent).

## What is not claimed

- Real ledgers. Everything here is synthetic. The ground is real and free; the cases are made.
- That a duplicate posting dated inside the last five days looks any different from a cheque not yet cleared. No balance
  check can tell, so the generator plants duplicates only outside that window, and the page says so.
- That the plan the loop reaches is the best one; it reaches what its traces and its controls support.
- One run is one run. H1 is one corpus; R1 is ten nights on one generator. Neither says anything about other inputs.
- Any price, SLA or deployment term. Those are Simon's.
