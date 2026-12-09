**Live: https://sjgant80-hub.github.io/self-optimizing-harness/**

# Self-Optimizing Harness

A grounded harness for finance reconciliation. It runs tool calls against a bank statement and the company's own ledger, checks
every output against the books' own figures, ships nothing the check refuses, and rewrites its own tool calls from its checked
traces, under a monitor that cannot be told "ran ok" while the loop is standing still.

| claim | state |
| --- | --- |
| **H1** · ships nothing the ledger's own books refuse | run on a blind corpus; result on the page, pass or fail |
| **R1** ⚑ · rewrites its own tool calls from its checked traces; an honest monitor watches | **running**: sealed with 10 nights, one run a night; the verdict waits for Simon's seal |

```
node --test test/*.test.mjs          # the tests, the page build, the house standard
node scripts/make-page.mjs           # build index.html from page/ and the kernels
node scripts/seal.mjs --check        # nothing that can change a result has changed since the seal
node scripts/blind-commit.mjs --check
node scripts/run.mjs h1 --check      # H1 made again, byte for byte
node scripts/night.mjs               # one night of R1 (only after 08:00 and before 23:00 UTC; the seal must hold)
```

<details><summary>How it is built</summary>

- `src/ledger.mjs`: the ground. Five statement styles read to the penny, the statement and the book must foot, every line is
  matched, a fee or interest, or a timing item. It is in the contract of the estate's external grounder (genesis-seed).
- `src/harness.mjs` (H1): the plan's tool calls, the grounded gate, and the control with no ground.
- `src/trace-rewrite.mjs` (R1): traces, proposals mined from them, and CycleGuard on the nights.
- `loop/`: the sealed contract of the loop. The loop may change `loop/plan/plan.json` and nothing else.
- `vendor/organs/`: the three organs this stands on, byte for byte (grounder, roll engine and genome-spec, CycleGuard).
- Claims are registered in [CLAIMS.md](CLAIMS.md) before any run; a seal freezes everything that can change a result; every kernel
  is mutation-gated; the page re-derives every number in your browser.

</details>

MIT licence (holder Simon Gant). Built by Kar. Supplied by [AI Native Solutions](https://www.ai-nativesolutions.com).

Powered by the Konomi architecture, created by Thomas Frumkin.
