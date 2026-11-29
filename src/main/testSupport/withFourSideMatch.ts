/**
 * A temporary match with one human and three AI sides.
 *
 * Purpose: Agreement limits only differ from one another once a commander has three other sides.
 * When to use: A test of the agreement limits or of the options that set them.
 * Expected outcome: `runCase` sees the seats `human`, `opponent`, `opponent2`, and `opponent3` on the four largest home regions.
 * Exceptions: Propagates a reset or case error.
 */

import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../gameDb';
import { withSeatedTempGameDb } from './withSeatedTempGameDb';

/**
 * Runs a case on a fresh four-side global match.
 *
 * Purpose: Several agreement tests need the same match.
 * When to use: Wrapping one test case.
 * Expected outcome: The case runs inside the match, and the temporary files are removed afterward.
 * Exceptions: Propagates a reset or case error after cleanup.
 */
export function withFourSideMatch(prefix: string, runCase: () => void): void {
  const regions = listScenarioHomeRegions()
    .map((name) => ({ name, hexes: getScenarioHomeRegionHexes(name).length }))
    .filter((region) => region.hexes > 0)
    .sort((a, b) => b.hexes - a.hexes || a.name.localeCompare(b.name))
    .slice(0, 4)
    .map((region) => region.name);
  withSeatedTempGameDb(prefix, {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
      { kind: 'ai', homeRegion: regions[3] },
    ],
  }, runCase);
}
