import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { gridDisk } from 'h3-js';
import { REGIONAL_RULES_BY_ID } from '../../shared/regionalRulesCatalog';
import { regionManifestTextFromZip } from './regionPackExtract';

/**
 * Splits a shipped manifest's strategic cells into pieces a unit can walk within.
 *
 * Purpose: Movement and naval routes never leave the footprint, so a second piece is a part of the map no unit can enter or leave.
 * When to use: Once per catalog region in the test below.
 * Expected outcome: Piece sizes, largest first. A connected map returns one size.
 * Exceptions: Throws when the zip has no manifest member or the JSON is malformed.
 */
function footprintPieceSizes(regionId: string): readonly number[] {
  const zipPath = path.join(process.cwd(), 'data', 'generated', 'regions', regionId, 'region_manifest.json.zip');
  const manifest = JSON.parse(regionManifestTextFromZip(zipPath)) as { readonly hexes: readonly { readonly h3_index: string }[] };
  const remaining = new Set(manifest.hexes.map((hex) => hex.h3_index));
  const sizes: number[] = [];
  for (const start of manifest.hexes.map((hex) => hex.h3_index)) {
    if (!remaining.delete(start)) continue;
    const stack = [start];
    let size = 1;
    while (stack.length > 0) {
      for (const neighbor of gridDisk(stack.pop()!, 1)) {
        if (!remaining.delete(neighbor)) continue;
        stack.push(neighbor);
        size += 1;
      }
    }
    sizes.push(size);
  }
  return sizes.sort((a, b) => b - a);
}

test('every shipped regional map is one connected piece', () => {
  const split = Object.keys(REGIONAL_RULES_BY_ID)
    .map((regionId) => ({ regionId, sizes: footprintPieceSizes(regionId) }))
    .filter(({ sizes }) => sizes.length > 1)
    .map(({ regionId, sizes }) => `${regionId} ${sizes.join('/')}`);
  assert.deepEqual(split, [], 'run npm run regional:repair-connectivity');
});
