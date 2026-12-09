// nights-check.mjs — CI: the nightly record is whole. Each night's file is the one data/nights.json carries, the nights run 1, 2, 3
// in order on distinct dates, each night starts from the plan the night before ended on, the first from the sealed starting plan's
// id, every roll ledger verified, and no night is past the sealed N. Nothing here judges R1: src/claims.mjs does, from this record.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { N } from '../src/claims.mjs';

const files = existsSync('data/nights') ? readdirSync('data/nights').filter((f) => /^\d+\.json$/.test(f)).sort() : [];
const nights = files.map((f) => JSON.parse(readFileSync(`data/nights/${f}`, 'utf8')));
const all = JSON.parse(readFileSync('data/nights.json', 'utf8'));
const bad = [];
if (JSON.stringify(all.nights) !== JSON.stringify(nights)) bad.push('data/nights.json is not the nights');
if (nights.length > N) bad.push(`more than ${N} nights`);
nights.forEach((n, i) => {
  if (n.k !== i + 1) bad.push(`night file ${i + 1} says k=${n.k}`);
  if (i > 0 && n.plan.before !== nights[i - 1].plan.after) bad.push(`night ${n.k} does not start from the plan night ${n.k - 1} ended on`);
  if (i > 0 && !(n.date > nights[i - 1].date)) bad.push(`night ${n.k} is not on a later date than night ${n.k - 1}`);
  if (n.roll.verified !== true) bad.push(`night ${n.k}: the roll ledger did not verify`);
  if (nights[0].plan.before !== all.base) bad.push('the first night does not start from the base plan');
});
console.log(bad.length ? bad.join('\n') : `the nightly record is whole: ${nights.length} of ${N} nights`);
process.exit(bad.length ? 1 : 0);
