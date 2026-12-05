/**
 * Contract tests for the stored kind of a naval passage hex.
 * Run with: node dist/shared/navalPassageTerrain.test.js
 */

import * as assert from 'assert';
import { storedKindWithNavalPassage } from './navalPassageTerrain';
import type { PipelineTerrainKind } from './pipelineTerrain';

/**
 * Guards the passage rule for every terrain kind.
 *
 * Purpose: Land kinds on a passage must become coastal, while water stays water and non-passage hexes never change.
 * When to use: After changes to `storedKindWithNavalPassage`.
 * Expected outcome: Desert, forest, plains, wetlands and mountain become coastal on a passage and are unchanged off one. Water and coastal are unchanged.
 * Exceptions: Propagates assertion failures to the process exit code.
 */
function testPassageRule(): void {
  const landKinds: PipelineTerrainKind[] = ['desert', 'forest', 'plains', 'wetlands', 'mountain'];
  for (const kind of landKinds) {
    assert.strictEqual(storedKindWithNavalPassage(kind, true), 'coastal');
    assert.strictEqual(storedKindWithNavalPassage(kind, false), kind);
  }
  assert.strictEqual(storedKindWithNavalPassage('water', true), 'water');
  assert.strictEqual(storedKindWithNavalPassage('coastal', true), 'coastal');
  assert.strictEqual(storedKindWithNavalPassage('water', false), 'water');
}

testPassageRule();
console.log('navalPassageTerrain.test.ts passed');
