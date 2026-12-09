# The law of the loop (read-only to the loop)

The loop may change ONE file: plan/plan.json, the harness's tool calls and context rules, as data.
It may not change the harness code, the ground (the ledger checker), the generator of cases, any judge below,
this folder, or the spec. The roll engine refuses a change outside plan/ and refuses a spec that lets the loop edit its own judge.

Fitness: the share of the training cases that the external ground ADMITS (judges/score.mjs).
A rewrite is kept only if its fitness beats the baseline by more than 0.003 AND all four controls say yes:
- previous        judges/previous.mjs   it does no worse on the held half of the same traces
- clones          judges/clones.mjs     two fresh copies of it, in any order, give the same answers
- plain-training  judges/plain.mjs      it does at least as well as the best plain tuning of the baseline's own numbers
- external        judges/outside.mjs    the planted truth, which the loop never sees, finds no wrong claim among what it ships
Stop: at most 8 rounds a night, and 2 rounds in a row with no change kept.
