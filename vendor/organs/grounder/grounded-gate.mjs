// grounded-gate.mjs — the gate with an external ground. Agreement is necessary and not sufficient: an answer enters the
// minds' memory only if at least quorum of them wrote it AND the oracle says it is right. On round 1 and 2's agreement
// gate (and on the anchor arm's 15%) only the first half held for most sums; here both halves hold for every sum.
//   admit(replies, quorum, i, check)   check = the oracle's check(slice, i, reply), slice fixed to the grounding slice
//        → { answer, count, agreed, grounded, admitted }
//   audit(rec, quorum, oracle)         one round of a record's arm: every sum the record kept must be admitted (else a
//        leak); every admitted sum must be kept (else a miss); every agreed sum the oracle refused must be on the
//        record's refused list, and nothing else (else the record says something its votes do not)
//        → { kept, admitted, refused, leaks, misses, wrongRefusals }
//   filter(rec, quorum, oracle)        of the sums whose most-written answer is wrong (the gate off), how many the arm
//        kept out of memory → { wrongOff, wrongKept, keptOut, share }
// Pure and total.
import { vote, read } from './genesis.mjs';
import { GROUNDING } from './checker.mjs';

const isList = Array.isArray;
const column = (pool, i, n) => (pool.length === 1 ? Array.from({ length: n }, () => pool[0][i]) : pool.map((l) => l[i]));

export function admit(replies, quorum, i, check) {
  const v = vote(replies, quorum);
  const grounded = v.answer !== null && typeof check === 'function' && check(GROUNDING, i, `${v.answer}\n`) === true;
  return { answer: v.answer, count: v.count, agreed: v.kept, grounded, admitted: v.kept && grounded };
}

export function audit(rec, quorum, oracle, minds) {
  if (!rec || !isList(rec.pool) || !rec.pool.length || !isList(rec.kept) || !oracle) return { ok: false, why: 'a round of an arm and the oracle are needed' };
  const kept = new Set(rec.kept), dropped = new Set(isList(rec.droppedByAnchor) ? rec.droppedByAnchor : []);
  let admitted = 0, refused = 0, leaks = 0, misses = 0, wrongRefusals = 0;
  Array.from({ length: oracle.size }, (_, i) => i).forEach((i) => {
    const a = admit(column(rec.pool, i, minds), quorum, i, oracle.check);
    if (a.admitted) admitted++;
    if (a.agreed && !a.grounded) refused++;
    if (kept.has(i) && !a.admitted) leaks++;
    if (a.admitted && !kept.has(i)) misses++;
    if (dropped.has(i) !== (a.agreed && !a.grounded)) wrongRefusals++;
  });
  return { ok: true, kept: kept.size, admitted, refused, leaks, misses, wrongRefusals };
}

export function filter(rec, quorum, oracle, minds) {
  if (!rec || !isList(rec.pool) || !rec.pool.length || !isList(rec.kept) || !oracle) return { ok: false, why: 'a round of an arm and the oracle are needed' };
  const kept = new Set(rec.kept);
  let wrongOff = 0, wrongKept = 0;
  for (let i = 0; i < oracle.size; i++) {
    const v = vote(column(rec.pool, i, minds), 1);
    const right = v.answer !== null && oracle.check(GROUNDING, i, `${v.answer}\n`) === true;
    if (!right) wrongOff++;
    if (kept.has(i) && !right) wrongKept++;
  }
  return { ok: true, wrongOff, wrongKept, keptOut: wrongOff - wrongKept, share: wrongOff ? (wrongOff - wrongKept) / wrongOff : 0 };
}

export default { admit, audit, filter };
