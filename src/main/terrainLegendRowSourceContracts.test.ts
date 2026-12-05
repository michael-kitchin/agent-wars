/**
 * Source contracts for the shared terrain-legend row.
 * Run: `node dist/main/terrainLegendRowSourceContracts.test.js`
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countOccurrences, readRendererSource } from './testSupport/rendererSourceAssertions';

test('terrain legend rows share swatch chrome and row layout', () => {
  const styles = readRendererSource('rendering', 'terrainVisualStyles.ts');
  const urban = readRendererSource('rendering', 'terrainLegendUrban.ts');
  const rubble = readRendererSource('rendering', 'terrainLegendRubble.ts');
  const fortified = readRendererSource('rendering', 'terrainLegendFortified.ts');
  const row = readRendererSource('rendering', 'terrainLegendRow.ts');
  for (const source of [styles, urban, rubble, fortified]) {
    assert.equal(countOccurrences(source, "style.gap = '6px'"), 0);
    assert.equal(countOccurrences(source, "'1px solid #d5deea'"), 0);
    assert.equal(countOccurrences(source, 'appendLegendRow('), 1);
    assert.equal(countOccurrences(source, 'applyLegendSwatchChrome('), 1);
  }
  assert.equal(countOccurrences(row, "style.gap = '6px'"), 1);
  assert.equal(countOccurrences(row, "'1px solid #d5deea'"), 1);
});
