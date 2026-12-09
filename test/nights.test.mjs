import { test } from 'node:test';
import assert from 'node:assert/strict';
import N, { share, trail, frozenTrail, nightRecord } from '../src/nights.mjs';

test('share is right over n, and nothing for what has no cases', () => {
  assert.equal(share({ n: 40, right: 10 }), 0.25); assert.equal(share({ n: 3, right: 3 }), 1); assert.equal(share({ n: 0, right: 0 }), 0); assert.equal(share({ n: -2, right: 1 }), 0);
  for (const bad of [null, undefined, 7, 'x', {}, []]) assert.equal(share(bad), 0);
  assert.deepEqual(Object.keys(N), ['share', 'trail', 'frozenTrail', 'nightRecord']);
});

const night = (p0, p1, probe, frozen) => ({ plan: { before: p0, after: p1 }, probe: { loop: probe, frozen } });
test('trail is the starting plan on the probe, then each night\'s plan on the probe', () => {
  const ns = [night('a', 'b', 0.4, 0.2), night('b', 'c', 0.5, 0.2), night('c', 'c', 0.5, 0.2)];
  assert.deepEqual(trail(ns), [{ state: 'a', score: 0.2 }, { state: 'b', score: 0.4 }, { state: 'c', score: 0.5 }, { state: 'c', score: 0.5 }]);
  assert.deepEqual(trail([ns[0]]), [{ state: 'a', score: 0.2 }, { state: 'b', score: 0.4 }]);
});

test('the arm that never rewrites has one state and one score, night after night', () => {
  const ns = [night('a', 'b', 0.4, 0.2), night('b', 'c', 0.5, 0.25)];
  assert.deepEqual(frozenTrail(ns), [{ state: 'a', score: 0.2 }, { state: 'a', score: 0.2 }, { state: 'a', score: 0.25 }]);
});

test('a night\'s record names every field it keeps', () => {
  const p = { k: 3, date: '2026-12-12', seed: 31000303, fresh: { n: 40, loop: { right: 1 }, frozen: { right: 0 }, ungrounded: { wrong: 2 }, extra: 1 }, probe: { n: 150, loop: 0.5, frozen: 0.2, loopWrong: 0, extra: 1 }, plan: { before: 'a', after: 'b', extra: 1 }, roll: { adopted: 1 }, monitor: { status: 'ok' }, liar: { caught: true }, said: 'ok', extra: 1 };
  const r = nightRecord(p);
  assert.deepEqual(r, { v: 'harness-night/1', k: 3, date: '2026-12-12', seed: 31000303, fresh: { n: 40, loop: { right: 1 }, frozen: { right: 0 }, ungrounded: { wrong: 2 } }, probe: { n: 150, loop: 0.5, frozen: 0.2, loopWrong: 0 }, plan: { before: 'a', after: 'b' }, roll: { adopted: 1 }, monitor: { status: 'ok' }, liar: { caught: true }, said: 'ok' });
  assert.deepEqual(Object.keys(r), ['v', 'k', 'date', 'seed', 'fresh', 'probe', 'plan', 'roll', 'monitor', 'liar', 'said']);
});
