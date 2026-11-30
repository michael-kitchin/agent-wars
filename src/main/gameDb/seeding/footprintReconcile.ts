import { logDebug, logError, logInfo } from '../../logger';
import { loadedStrategicFootprint } from '../../../shared/loadedStrategicFootprint';
import {
  ensureTerrainClassificationCacheLoaded,
  getStrategicLandMassByH3,
  getTerrainStrategicKindsFromCache,
} from '../../terrainClassificationCache';
import { getAll, hasDbHandle, run } from '../dbConnection';
import { insertStrategicHexRow } from './infrastructureSeeding';

/**
 * What reconciling a saved match's hexes with the loaded map changed.
 *
 * Purpose: The caller logs it, and tests check each list.
 * When to use: Returned by `reconcileSavedHexesWithFootprint`.
 * Expected outcome: Sorted hex ids in each list. All three are empty when the save already matched the map.
 * Exceptions: None.
 */
export interface FootprintReconcileResult {
  /**
   * Map hexes the save had no row for.
   *
   * Contract: Each one now has a `hexes` row from the pack, with no controller.
   * When to use: Read after `reconcileSavedHexesWithFootprint` returns.
   * Expected outcome: Sorted hex ids; empty when none were missing.
   * Exceptions: None.
   */
  readonly added: readonly string[];
  /**
   * Saved hexes off the map that held no unit.
   *
   * Contract: Each one and its per-hex rows are gone from the save.
   * When to use: Read after `reconcileSavedHexesWithFootprint` returns.
   * Expected outcome: Sorted hex ids; empty when none were removed.
   * Exceptions: None.
   */
  readonly removed: readonly string[];
  /**
   * Saved hexes off the map that still hold a unit.
   *
   * Contract: Each one is left in place and logged as an error.
   * When to use: Read after `reconcileSavedHexesWithFootprint` returns.
   * Expected outcome: Sorted hex ids; empty in a normal save.
   * Exceptions: None.
   */
  readonly keptWithUnits: readonly string[];
}

/**
 * Per-hex tables cleared for a hex that leaves the save, with the column that names the strategic hex.
 *
 * Purpose: A removed hex must not leave control, infrastructure, intel, or build rows behind.
 * When to use: By `removeOffMapHex`, before the `hexes` row itself is deleted.
 * Expected outcome: Each pair is a table and its strategic hex column.
 * Exceptions: None.
 */
const PER_HEX_TABLES: readonly (readonly [table: string, column: string])[] = [
  ['res_s_control', 'h3_index'],
  ['res_s_infrastructure', 'h3_index'],
  ['res_t_feature_overrides', 'parent_h3_index'],
  ['res_s_build_queue', 'h3_index'],
  ['res_s_build_progress', 'h3_index'],
  ['player_hex_intel', 'h3_index'],
];

/**
 * Deletes one off-map hex and its per-hex rows.
 *
 * Purpose: A hex the current map dropped would otherwise stay in the save, which the renderer then draws from.
 * When to use: From `reconcileSavedHexesWithFootprint`, for a hex no unit stands on.
 * Expected outcome: The hex row and its rows in `PER_HEX_TABLES` are gone.
 * Exceptions: Propagates a database error.
 */
function removeOffMapHex(h3Index: string): void {
  for (const [table, column] of PER_HEX_TABLES) {
    run(`DELETE FROM ${table} WHERE ${column} = ?`, [h3Index]);
  }
  run('DELETE FROM hexes WHERE h3_index = ?', [h3Index]);
}

/**
 * Makes a saved regional match's hex rows match the regional map that is loaded now.
 *
 * Purpose: A regenerated regional pack can add or drop hexes. The main process reads the map from the pack while the renderer reads the save's rows, so a save made on the older pack would show hex codes, terrain, and home outlines that disagree with what the commanders are told.
 * When to use: When an existing match database is opened, after its map has loaded and before infrastructure rows are backfilled. A global match has no loaded footprint and is left alone.
 * Expected outcome: A map hex with no row is inserted from the pack with no controller. A saved hex off the map with no unit on it is removed with its per-hex rows. One that still holds a unit is kept and logged. Runs in one transaction.
 * Exceptions: Throws when the pack has no terrain for an added hex; the transaction is rolled back.
 */
export function reconcileSavedHexesWithFootprint(): FootprintReconcileResult {
  logDebug('gameDb reconcileSavedHexesWithFootprint');
  const footprint = loadedStrategicFootprint();
  const empty: FootprintReconcileResult = { added: [], removed: [], keptWithUnits: [] };
  if (!footprint || !hasDbHandle()) return empty;
  const saved = new Set(getAll<{ h3Index: string }>('SELECT h3_index AS h3Index FROM hexes').map((row) => row.h3Index));
  if (saved.size === 0) return empty;
  const onMap = new Set(footprint);
  const missing = footprint.filter((h3Index) => !saved.has(h3Index)).sort();
  const offMap = [...saved].filter((h3Index) => !onMap.has(h3Index)).sort();
  if (missing.length === 0 && offMap.length === 0) return empty;
  const occupied = new Set(getAll<{ h3Index: string }>('SELECT DISTINCT h3_index AS h3Index FROM units').map((row) => row.h3Index));
  const removed = offMap.filter((h3Index) => !occupied.has(h3Index));
  const keptWithUnits = offMap.filter((h3Index) => occupied.has(h3Index));
  let began = false;
  try {
    run('BEGIN');
    began = true;
    if (missing.length > 0) {
      ensureTerrainClassificationCacheLoaded();
      const byH3 = getTerrainStrategicKindsFromCache();
      const landMassByH3 = getStrategicLandMassByH3();
      for (const h3Index of missing) insertStrategicHexRow(h3Index, byH3, landMassByH3);
    }
    for (const h3Index of removed) removeOffMapHex(h3Index);
    run('COMMIT');
  } catch (err) {
    logError('gameDb reconcileSavedHexesWithFootprint: failed', err, { added: missing.length, removed: removed.length });
    if (began) {
      try {
        run('ROLLBACK');
      } catch (rollbackErr) {
        logError('gameDb reconcileSavedHexesWithFootprint: rollback failed', rollbackErr);
      }
    }
    throw err;
  }
  logInfo('gameDb reconcileSavedHexesWithFootprint: saved hexes now match the map', {
    added: missing,
    removed,
    keptWithUnits,
  });
  if (keptWithUnits.length > 0) {
    logError(
      'gameDb reconcileSavedHexesWithFootprint: off-map hexes still hold units',
      new Error(`kept ${keptWithUnits.length} off-map hexes with units: ${keptWithUnits.join(', ')}`)
    );
  }
  return { added: missing, removed, keptWithUnits };
}
