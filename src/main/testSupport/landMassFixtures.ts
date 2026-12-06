/**
 * Land mass lookups that several tests need before they assign an order.
 *
 * Purpose: Tests that check a land unit cannot walk to a hex pick the hex from the strategic land-mass data the same way, so the choice lives here once.
 * When to use: Import from a test that has opened a match and wants a hex a given unit can never walk to.
 * Expected outcome: A strategic hex id taken from the match's own hex list.
 * Exceptions: None. Nothing here opens a database.
 */

import { gridDisk } from 'h3-js';
import { landUnitCanOccupyHex, type StrategicLandMassRecord } from '../../shared/landTraversalStrategic';
import { getStrategicLandMassByH3 } from '../terrainClassificationCache';

/**
 * The land masses a strategic hex belongs to, as comparable keys.
 *
 * Purpose: Continent ids and island ids are separate number spaces, so each key carries its kind.
 * When to use: Comparing two hexes' land masses.
 * Expected outcome: A key such as `c3` or `i12` for each continent or island the record lists. Empty when the record is missing.
 * Exceptions: None.
 */
function landMassKeys(record: StrategicLandMassRecord | undefined): readonly string[] {
  if (!record) return [];
  return [...record.continentIds.map((id) => `c${id}`), ...record.islandIds.map((id) => `i${id}`)];
}

/**
 * Finds a land hex that lies on no land mass the unit's hex or its neighbours touch.
 *
 * Purpose: A land unit cannot walk to a hex on another land mass, so the route planner reports no path. Tests use that hex as a defend post the unit can never reach.
 * When to use: After a match is open, with the unit's hex and the match's hex list.
 * Expected outcome: The lowest hex id on the list that a land unit can occupy and whose land masses share nothing with the unit's hex or any hex one ring away. A hex that lists an island is preferred. Undefined when no hex qualifies; the test then skips.
 * Exceptions: None.
 */
export function findLandHexOffUnitLandMass(args: {
  readonly unitH3: string;
  readonly hexes: readonly { readonly h3Index: string }[];
}): string | undefined {
  const landMass = getStrategicLandMassByH3();
  const unitMasses = new Set(gridDisk(args.unitH3, 1).flatMap((h3) => landMassKeys(landMass.get(h3))));
  const candidates = args.hexes
    .map((hex) => hex.h3Index)
    .filter((h3) => landUnitCanOccupyHex(h3, landMass))
    .filter((h3) => landMassKeys(landMass.get(h3)).every((key) => !unitMasses.has(key)))
    .sort();
  const island = candidates.find((h3) => (landMass.get(h3)?.islandIds.length ?? 0) > 0);
  return island ?? candidates[0];
}
