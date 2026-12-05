import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countOccurrences, getFunctionSource, readRendererSource } from './testSupport/rendererSourceAssertions';

test('build queue type and count edits share one submit helper', () => {
  const source = readRendererSource('gameplay', 'buildQueuePopup.ts');
  assert.equal(countOccurrences(source, 'function submitBuildQueueEntryEdit'), 1);
  assert.equal(countOccurrences(source, 'restoreRejectedBuildQueueControls('), 2);
  assert.equal(countOccurrences(source, 'Failed to update build queue entry.'), 1);
  assert.equal(countOccurrences(source, 'Failed to update build count.'), 1);
  assert.equal(countOccurrences(source, 'Failed to remove build queue entry.'), 1);
});

test('a queued row keeps its own type in the select when the hex no longer offers it', () => {
  const source = readRendererSource('gameplay', 'buildQueuePopup.ts');
  assert.ok(source.includes('rowTypeOptions(options, entry.unitType)'));
  assert.ok(getFunctionSource(source, 'rowTypeOptions').includes('available.includes(current)'));
});
