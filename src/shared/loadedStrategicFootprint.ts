/**
 * Strategic hexes of the map that is loaded, in file order.
 *
 * Purpose: A regional match must not treat every cell at its resolution as part of the game.
 * When to use: After a map load, and when a snapshot arrives in the renderer.
 * Expected outcome: Null means the global world grid. An array is that map's footprint.
 * Exceptions: None.
 */

let footprint: readonly string[] | null = null;

/**
 * Membership set for the loaded footprint.
 *
 * Purpose: Neighbor and visibility checks ask this once per hex.
 * When to use: Kept beside `footprint` by `setLoadedStrategicFootprint`.
 * Expected outcome: Null when the global map is loaded.
 * Exceptions: None.
 */
let footprintSet: ReadonlySet<string> | null = null;

/**
 * Role of each loaded strategic hex.
 *
 * Purpose: Neutral-border rules need the manifest role without a second file read.
 * When to use: Set with the footprint. Null on the global map.
 * Expected outcome: Values are `member_land`, `sea`, or `neutral_border`.
 * Exceptions: None.
 */
let hexRoles: ReadonlyMap<string, string> | null = null;

/**
 * Strategic hexes that lie on a named naval passage of the loaded map.
 *
 * Purpose: A passage hex must be stored as coastal so ships can cross it, and seeding and the save reconcile ask this once per hex.
 * When to use: Set with the footprint. Null on the global map and for a pack without passages.
 * Expected outcome: A set of strategic hex ids that are also in the footprint, or null.
 * Exceptions: None.
 */
let navalPassageHexes: ReadonlySet<string> | null = null;

/**
 * Generation of the loaded footprint.
 *
 * Purpose: Battle-footprint cache keys include it, so a cache built for one footprint is never reused for another.
 * When to use: `setLoadedStrategicFootprint` increments it. Readers use `loadedStrategicFootprintVersion`.
 * Expected outcome: Starts at 0 and increases by one on every install, including a null footprint.
 * Exceptions: None.
 */
let footprintVersion = 0;

/**
 * Remembers the loaded map's strategic hexes and their roles.
 *
 * Purpose: Seeding, snapshots, and hex codes walk this list instead of the whole Earth.
 * When to use: When a regional pack is installed, and with null when the global map is installed.
 * Expected outcome: Later reads return the same indexes in the same order. A null list clears roles and passage hexes. Omitted passage hexes mean the map has none.
 * Exceptions: None.
 */
export function setLoadedStrategicFootprint(
  hexes: readonly string[] | null,
  roles?: ReadonlyMap<string, string> | null,
  passageHexes?: ReadonlySet<string> | null
): void {
  footprint = hexes ? [...hexes] : null;
  footprintSet = hexes ? new Set(hexes) : null;
  hexRoles = hexes && roles ? new Map(roles) : null;
  navalPassageHexes = hexes && passageHexes && passageHexes.size > 0 ? new Set(passageHexes) : null;
  footprintVersion += 1;
}

/**
 * Returns the generation of the loaded footprint.
 *
 * Purpose: Cache keys include it, so a cache built for one footprint is never reused for another.
 * When to use: When a cache key must change after `setLoadedStrategicFootprint`, including a call with null.
 * Expected outcome: A number that increases by one on every install. This module does not log.
 * Exceptions: None.
 */
export function loadedStrategicFootprintVersion(): number {
  return footprintVersion;
}

/**
 * Returns the loaded footprint, or null for the global world grid.
 *
 * Purpose: Callers that enumerate strategic cells stay on the match map.
 * When to use: Ordered hex lists and strategic code assignment.
 * Expected outcome: A copy of the stored indexes, or null when no footprint is installed.
 * Exceptions: None.
 */
export function loadedStrategicFootprint(): readonly string[] | null {
  return footprint ? [...footprint] : null;
}

/**
 * Reports whether a strategic hex belongs to the loaded map.
 *
 * Purpose: Movement, vision, ranges, and spawning stay inside the footprint.
 * When to use: After `gridDisk` returns a neighbor. Do not use it to change `gridDisk` itself.
 * Expected outcome: True for every hex on the global map, and for footprint hexes on a regional map.
 * Exceptions: None.
 */
export function isOnMap(h3Index: string): boolean {
  if (!footprintSet) return true;
  return footprintSet.has(h3Index);
}

/**
 * Returns the stored role of one strategic hex.
 *
 * Purpose: Neutral-border checks use the role recorded with the footprint.
 * When to use: When the caller has an H3 index and no database row.
 * Expected outcome: The role string, or null when the map has no roles or the hex is absent.
 * Exceptions: None.
 */
export function loadedHexRole(h3Index: string): string | null {
  return hexRoles?.get(h3Index) ?? null;
}

/**
 * Reports whether a strategic hex lies on a named naval passage of the loaded map.
 *
 * Purpose: Stored-terrain code decides from this whether a hex must be at least coastal.
 * When to use: With `storedKindWithNavalPassage`, once per hex.
 * Expected outcome: True only for a passage hex of a loaded regional map. False on the global map and for any other hex.
 * Exceptions: None.
 */
export function isLoadedNavalPassageHex(h3Index: string): boolean {
  return navalPassageHexes?.has(h3Index) ?? false;
}
