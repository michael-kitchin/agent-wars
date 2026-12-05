/**
 * Scenario lookups that several tests need before they start a match.
 *
 * Purpose: Tests that seat sides on the global map or on a regional map pick regions and side groups the same way, so the choice lives here once.
 * When to use: Import from a test that builds a seated match with `withSeatedTempGameDb` or `withTempGameDb`.
 * Expected outcome: Region names and a map description that exist in the shipped scenario data.
 * Exceptions: None. Nothing here opens a database.
 */

import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../gameDb';
import { listGameMaps } from '../gameMap/listGameMaps';

/**
 * The largest listed home regions.
 *
 * Purpose: A global start needs regions that can hold opening units, and the largest ones always can.
 * When to use: Before a seated start on the global map.
 * Expected outcome: Up to `count` region names, largest first. Names of equal size are in alphabetical order.
 * Exceptions: None.
 */
export function largestHomeRegions(count: number): string[] {
  return listScenarioHomeRegions()
    .map((name) => ({ name, hexes: getScenarioHomeRegionHexes(name).length }))
    .filter((region) => region.hexes > 0)
    .sort((left, right) => right.hexes - left.hexes || left.name.localeCompare(right.name))
    .slice(0, count)
    .map((region) => region.name);
}

/**
 * A regional map with at least three side groups.
 *
 * Purpose: Turn-resolution and roster tests need a match with a second AI seat.
 * When to use: Before starting a regional match with three seats.
 * Expected outcome: The map id and the first three side group ids, preferring `western_asia_north`. Null when no listed pack has three side groups.
 * Exceptions: None.
 */
export function threeGroupMap(): { id: string; sideGroupIds: string[] } | null {
  const map = listGameMaps().find((entry) => entry.id === 'western_asia_north' && entry.sideGroups.length >= 3)
    ?? listGameMaps().find((entry) => entry.sideGroups.length >= 3);
  if (!map) return null;
  return { id: map.id, sideGroupIds: map.sideGroups.slice(0, 3).map((group) => group.id) };
}
