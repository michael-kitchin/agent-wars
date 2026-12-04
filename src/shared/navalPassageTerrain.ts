import type { PipelineTerrainKind } from './pipelineTerrain';

/**
 * Chooses the stored terrain kind of a strategic hex that sits on a named naval passage.
 *
 * Purpose: A strait or canal hex is mostly land, so its most common child kind blocks ships. A passage must carry them without letting land units onto open water.
 * When to use: Wherever a stored strategic kind is computed: new-match seeding, the tactical override rows, and the save reconcile. The flag comes from `isLoadedNavalPassageHex`.
 * Expected outcome: `coastal` when the hex is on a passage and its kind is neither `water` nor `coastal`. Every other input comes back unchanged, so water stays water.
 * Exceptions: None.
 */
export function storedKindWithNavalPassage(
  storedKind: PipelineTerrainKind,
  isNavalPassage: boolean
): PipelineTerrainKind {
  if (!isNavalPassage) return storedKind;
  return storedKind === 'water' || storedKind === 'coastal' ? storedKind : 'coastal';
}
