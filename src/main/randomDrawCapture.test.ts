/**
 * Contracts for random draw capture.
 * Run with: node dist/main/randomDrawCapture.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureRandomDraws, isCapturingRandomDraws } from './randomDrawCapture';
import { createSeededRng } from './seededRng';

test('interleaved streams come back in call order with purposes and seeds', () => {
  const { log } = captureRandomDraws(() => {
    const a = createSeededRng(1, { purpose: 'combat' });
    const b = createSeededRng(2, { purpose: 'doctrine' });
    a();
    b();
    a();
  });
  assert.deepEqual(log.streams, [
    { purpose: 'combat', seed: 1, skippedDraws: 0 },
    { purpose: 'doctrine', seed: 2, skippedDraws: 0 },
  ]);
  assert.deepEqual(
    log.draws.map(([index]) => index),
    [0, 1, 0],
  );
});

test('a seeded generator gives the same values with and without a capture', () => {
  const plain = createSeededRng(12345);
  const expected = Array.from({ length: 20 }, () => plain());
  // Literals taken from the generator before capture was added.
  assert.deepEqual(expected.slice(0, 3), [0.9797282677609473, 0.3067522644996643, 0.484205421525985]);
  const { result, log } = captureRandomDraws(() => {
    const next = createSeededRng(12345);
    return Array.from({ length: 20 }, () => next());
  });
  assert.deepEqual(result, expected);
  assert.deepEqual(
    log.draws.map(([, value]) => value),
    expected,
  );
  assert.equal(isCapturingRandomDraws(), false);
});

test('skipped draws advance the generator and are not recorded', () => {
  const plain = createSeededRng(77);
  for (let i = 0; i < 5; i += 1) plain();
  const expected = [plain(), plain()];
  const { log } = captureRandomDraws(() => {
    const next = createSeededRng(77, { skippedDraws: 5 });
    next();
    next();
  });
  assert.equal(log.streams[0]!.skippedDraws, 5);
  assert.deepEqual(
    log.draws.map(([, value]) => value),
    expected,
  );
});

test('a throwing work propagates and the next capture starts empty', () => {
  assert.throws(
    () =>
      captureRandomDraws(() => {
        createSeededRng(3)();
        throw new Error('boom');
      }),
    /boom/,
  );
  assert.equal(isCapturingRandomDraws(), false);
  const { log } = captureRandomDraws(() => 1);
  assert.deepEqual(log, { streams: [], draws: [] });
});

test('a nested capture returns an empty log and the outer one keeps the draws', () => {
  const { log } = captureRandomDraws(() => {
    const inner = captureRandomDraws(() => createSeededRng(5)());
    assert.deepEqual(inner.log, { streams: [], draws: [] });
  });
  assert.equal(log.draws.length, 1);
});
