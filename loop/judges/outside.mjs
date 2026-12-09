// outside.mjs — control "external": a check from outside the loop. It reads the PLANTED TRUTH, which the loop never sees, and
// refuses any rewrite that ships a single wrong claim on the held half. Success bought by weakening safety fails here.
import { score } from '../../src/harness.mjs';

export const outside = (cand, held) => score(held.cases, held.truths, cand, true).wrong === 0;
