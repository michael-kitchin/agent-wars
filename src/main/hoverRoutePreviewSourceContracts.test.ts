import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countOccurrences, readRendererSource } from './testSupport/rendererSourceAssertions';

test('hover support targeting uses one publisher and one stale-check field', () => {
  const source = readRendererSource('gameplay', 'hoverRoutePreviewRefresh.ts');
  assert.equal(countOccurrences(source, 'buildGroupedSupportTargetingLinePreview('), 1);
  assert.equal(countOccurrences(source, 'publishGroupedSupportTargetingPreview('), 7);
  assert.equal(countOccurrences(source, 'publishValidatedRangedHover('), 3);
  assert.equal(countOccurrences(source, 'seqAtStart:'), 1);
});
