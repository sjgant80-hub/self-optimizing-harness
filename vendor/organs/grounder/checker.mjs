// checker.mjs — the external oracle: code's own answer to each sum, worked out from the genome's law, never from any
// model. It answers only on the GROUNDING slice (the pool sums the gate checks). The held-out sums are the test: the
// oracle refuses to be asked about them, so grounding can never leak into the measure (the DSI-bridge guard: train,
// ground and test are three slices that never meet).
//   oracle(genome)              → { size, answer(slice, i), check(slice, i, reply) }
//        answer: the checked answer for pool sum i, or null when the slice is not 'pool' or i is not one of its sums
//        check:  true when the reply writes that answer, false when it does not, null when the oracle was not allowed
// Pure and total.
import { problems, want, read } from './genesis.mjs';

export const GROUNDING = 'pool';

export function oracle(genome) {
  const answers = problems(genome).pool.map((p) => want(genome, p));
  const answer = (slice, i) => (slice === GROUNDING && Number.isInteger(i) && i >= 0 && i < answers.length ? answers[i] : null);
  const check = (slice, i, reply) => { const a = answer(slice, i); return a === null ? null : read(reply) === a; };
  return { size: answers.length, answer, check };
}

export default { GROUNDING, oracle };
