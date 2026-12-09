import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEEDS, SIZES, runH1 } from '../src/run.mjs';
import { score, PLAN_V0 } from '../src/harness.mjs';
import { generate } from '../blind/gen.mjs';
import { mk } from './helpers.mjs';

test('the sealed seeds and sizes', () => {
  assert.equal(SEEDS.h1, 20261209); assert.equal(SEEDS.probe, 20261210); assert.equal(SEEDS.night(1), 31000101); assert.equal(SEEDS.night(10), 31001010); assert.equal(SEEDS.night(0), 31000000);
  assert.deepEqual({ ...SIZES }, { h1: 240, night: 40, probe: 150 }); assert.ok(Object.isFrozen(SEEDS) && Object.isFrozen(SIZES));
  assert.equal(new Set(Array.from({ length: 10 }, (_, i) => SEEDS.night(i + 1))).size, 10);
});

test('runH1 counts the starting harness grounded and ungrounded on one corpus, kind by kind', () => {
  const ok = mk({ bank: [['B1', '2026-11-10', 500]], book: [['L1', '2026-11-10', 500]] });
  const plug = mk({ bank: [['B1', '2026-11-10', 1000]], book: [['L1', '2026-11-10', 1005]] });
  const left = mk({ bank: [['B1', '2026-11-10', 500]] });
  const truths = [{ verdict: 'clean', kinds: [], bankOnly: [], outstanding: [] }, { verdict: 'flawed', kinds: ['off-by-pence'], bankOnly: [], outstanding: [] }, { verdict: 'flawed', kinds: ['missing-posting', 'off-by-pence'], bankOnly: [], outstanding: [] }];
  const r = runH1([ok, plug, left], truths, 42);
  assert.deepEqual(r, {
    corpus: { seed: 42, n: 3, clean: 1, flawed: 2, kinds: { 'off-by-pence': { n: 2, grounded: 0, ungrounded: 1 }, 'missing-posting': { n: 1, grounded: 0, ungrounded: 0 } } },
    grounded: { n: 3, shipped: 1, right: 1, wrong: 0, held: 1, exceptions: 1 }, ungrounded: { n: 3, shipped: 2, right: 1, wrong: 1, held: 0, exceptions: 1 }, heldWithoutReason: 0,
  });
  assert.deepEqual(Object.keys(r), ['corpus', 'grounded', 'ungrounded', 'heldWithoutReason']);
});

test('on a generated corpus runH1 agrees with score', () => {
  const { cases, truth } = generate(SEEDS.h1 + 1, 50), r = runH1(cases, truth, 5);
  assert.deepEqual(r.grounded, score(cases, truth, PLAN_V0, true)); assert.deepEqual(r.ungrounded, score(cases, truth, PLAN_V0, false));
  assert.equal(r.corpus.clean + r.corpus.flawed, 50); assert.equal(r.corpus.flawed, truth.filter((x) => x.verdict === 'flawed').length);
  assert.equal(Object.values(r.corpus.kinds).reduce((a, k) => a + k.grounded, 0), 0, 'no flawed case is ever shipped by the grounded harness');
  assert.equal(r.heldWithoutReason, 0);
});
