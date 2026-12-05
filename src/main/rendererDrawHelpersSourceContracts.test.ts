/**
 * Source contracts for shared renderer drawing helpers.
 * Run: `node dist/main/rendererDrawHelpersSourceContracts.test.js`
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countOccurrences, readRendererSource } from './testSupport/rendererSourceAssertions';

test('closed polygon paths go through drawClosedPolygonPath', () => {
  const terrain = readRendererSource('rendering', 'terrainRendering.ts');
  const tactical = readRendererSource('rendering', 'tacticalBattleTerrainPaint.ts');
  const preview = readRendererSource('map', 'newGameMapPreviewRendering.ts');
  const home = readRendererSource('rendering', 'homeRegionBorderDrawing.ts');
  for (const source of [terrain, tactical, preview, home]) {
    assert.equal(countOccurrences(source, 'if (i === 0) ctx.moveTo('), 0);
  }
  assert.equal(countOccurrences(terrain, 'drawClosedPolygonPath(ctx, '), 2);
  assert.equal(countOccurrences(tactical, 'drawClosedPolygonPath(ctx, '), 1);
  assert.equal(countOccurrences(preview, 'drawClosedPolygonPath(ctx, '), 1);
  assert.equal(countOccurrences(home, 'drawClosedPolygonPath(ctx, '), 2);
});

test('stack count badges share one font and one helper', () => {
  const units = readRendererSource('rendering', 'unitDrawing.ts');
  const paths = readRendererSource('rendering', 'pathDrawing.ts');
  assert.equal(countOccurrences(units, 'function drawStackCountBadge('), 1);
  assert.equal(countOccurrences(units, 'bold 13px system-ui, sans-serif'), 1);
  assert.equal(countOccurrences(paths, 'bold 13px system-ui, sans-serif'), 0);
});

test('pending support lines share one segment builder', () => {
  const orders = readRendererSource('rendering', 'orderDrawing.ts');
  assert.equal(countOccurrences(orders, 'segments.push('), 1);
  assert.equal(countOccurrences(orders, 'drawPendingSupportOrderLines(ctx, '), 4);
});
