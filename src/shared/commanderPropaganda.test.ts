import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROPAGANDA_MAX_CHARS, cleanPropagandaText } from './commanderPropaganda';

test('a non-string broadcast cleans to an empty string', () => {
  assert.equal(cleanPropagandaText(undefined), '');
  assert.equal(cleanPropagandaText(42), '');
});

test('a long broadcast is cut to the limit in code points', () => {
  const cleaned = cleanPropagandaText('x'.repeat(300));
  assert.equal(Array.from(cleaned).length, PROPAGANDA_MAX_CHARS);
  assert.equal(PROPAGANDA_MAX_CHARS, 280);
});

test('control and zero-width characters are removed', () => {
  assert.equal(cleanPropagandaText('  We\u200B stand\u0007 firm.\n'), 'We stand firm.');
});
