import { cellToLatLng } from 'h3-js';
import { LATLNG_DECIMAL_PLACES, getOrderedHexList } from '../mapData';
import { computeVisibleHexesForSide } from '../visibility';
import type { BuildQueueItemType } from '../productionRules';
import type { GameStateSnapshot } from '../../shared/ipcTypes';
import {
  computeContestedHomeRegionHexes,
  computeIntersectingHomeRegionHexes,
  getForcedVisibleHomeRegionHexesForPlayer,
} from '../../shared/homeRegionRules';
import { activeGameMap } from '../../shared/activeGameMap';
import { loadedStrategicFootprint } from '../../shared/loadedStrategicFootprint';
import { logDebug, logError, logTrace } from '../logger';
import type { StrategicInfrastructureRow } from './controlInfrastructure';
import type { GuardedDbOps } from './dbOps';
import { readTurnNumberOrFirst, readTurnStateRow } from './turnStateReads';
import { deleteGameConfigRow, selectGameConfigValue, upsertGameConfigValue } from './gameConfigRows';
import { getScenarioHomeRegionHexes } from '../regionScenario';
import { gameMapLoadError } from '../gameMap/loadGameMap';
import { strategicTerrainFlagsFor } from '../../shared/strategicTerrainFlags';
import { loadScenarioState, REGION_VS_REGION_SCENARIO_ID } from './scenarioState';
import { readSeatRoster } from './seatRosterStore';
import { readSeatHasApiKey } from './seatApiKeyFlags';
import { activeSeats, toSeatSnapshot } from '../../shared/seatRoster';
import type { SeatId } from '../../shared/seatIds';
import { readPersistedGameSize } from './gameSizeConfig';
import { readAiMessagesEnabled, readAiOnlyBattles, readAiOnlyBeatLimit, readGameEndReason, readSightCuesEnabled, readVictorySettings } from './gameConfigKv';
import { readPersistedOriginBonusSettings } from './originBonusConfig';
import { readSideAgreementOptions } from './sideAgreementOptionsConfig';
import { formatGameDateForTurn, gameCalendarKindForMap, parseStartMonth } from '../../shared/gameCalendar';
import { techLevelForBirthHex } from '../techBonus/techLevelForBirthHex';
import { displayWeatherForHex, weatherTagsForBirthHex } from '../weather/weatherPackLoad';
import { getStrategicMajorityCountryNamesFromSnapshot } from '../unitOrigin/tacticalBirthCountryCache';
import { strategicMajorityOriginIds, tacticalOriginAreasLoaded } from '../unitOrigin/tacticalOriginAreas';

/**
 * How many turns a last-known enemy position remains visible after contact is lost.
 *
 * Purpose: The prompt's fog-on staleness sentence must quote this number, not a copy of it.
 * When to use: Intel expiry in this module, and `buildIntelStalenessRule` in the prompt spec pack.
 * Expected outcome: A last-known row older than this window is dropped rather than shown as old.
 * Exceptions: None.
 */
export const STALE_INTEL_TURNS = 2;
/**
 * Documents the module-scope binding `FOG_OF_WAR_ENABLED_KEY` (FOG_OF_WAR_ENABLED_KEY).

 * Purpose: Supports maintainability by documenting why `FOG_OF_WAR_ENABLED_KEY` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
const FOG_OF_WAR_ENABLED_KEY = 'fog_of_war_enabled';
/**
 * Documents the `FogDbOps` type alias (type FogDbOps).

 * Purpose: Supports maintainability by documenting why `FogDbOps` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
type FogDbOps = GuardedDbOps;

/**
 * Documents the `FogDeps` interface as a named contract surface (interface FogDeps).

 * Purpose: Supports maintainability by documenting why `FogDeps` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
interface FogDeps {
    /**
   * Specifies the contract for the `ops` member (ops: FogDbOps;).

   * Contract: Describes stable behavior for callers of `ops` in this codebase.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
ops: FogDbOps;
    /**
   * Specifies the contract for the `listUnitsForSnapshot` member (listUnitsForSnapshot: () => GameStateSnapshot['units'];).

   * Contract: Describes stable behavior for callers of `listUnitsForSnapshot` in this codebase.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
listUnitsForSnapshot: () => GameStateSnapshot['units'];
    /**
   * Specifies the contract for the `listStrategicInfrastructureRows` member (listStrategicInfrastructureRows: () => StrategicInfrastructureRow[];).

   * Contract: Describes stable behavior for callers of `listStrategicInfrastructureRows` in this codebase.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
listStrategicInfrastructureRows: () => StrategicInfrastructureRow[];
}

/**
 * Defines the `withFogMetadata` function shape (function withFogMetadata(snapshot: GameStateSnapshot, fogOfWarEnabled: boolean): GameStateSnapshot).

 * Purpose: Supports maintainability by documenting why `withFogMetadata` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
function withFogMetadata(snapshot: GameStateSnapshot, fogOfWarEnabled: boolean): GameStateSnapshot {
  return { ...snapshot, fogOfWarEnabled };
}

/**
 * Defines the `withScenarioMetadata` function shape (function withScenarioMetadata(snapshot: GameStateSnapshot, ops: FogDbOps): GameStateSnapshot).

 * Purpose: Supports maintainability by documenting why `withScenarioMetadata` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
function withScenarioMetadata(snapshot: GameStateSnapshot, ops: FogDbOps): GameStateSnapshot {
  const scenario = loadScenarioState(ops);
  const roster = readSeatRoster(ops);
  const seats = roster.map((seat) => toSeatSnapshot(seat, snapshot.gameOver === true, readSeatHasApiKey(seat.seatId)));
  const homeRegionHexesBySeat: Record<string, readonly string[]> = {};
  for (const seat of roster) {
    homeRegionHexesBySeat[seat.seatId] = getScenarioHomeRegionHexes(seat.homeRegion);
  }
  if (scenario.scenarioId !== REGION_VS_REGION_SCENARIO_ID) {
    return { ...snapshot, seats, homeRegionHexesBySeat };
  }
  const homeLists = Object.values(homeRegionHexesBySeat);
  const intersectingHomeRegionHexes = computeIntersectingHomeRegionHexes(homeLists);
  const contestedHomeRegionHexes = computeContestedHomeRegionHexes(snapshot.units, homeLists.flat());
  return {
    ...snapshot,
    scenarioId: 'region_vs_region',
    intersectingHomeRegionHexes,
    contestedHomeRegionHexes,
    seats,
    homeRegionHexesBySeat,
  };
}

/**
 * Whether this match hides unexplored places.
 *
 * Purpose: Fog is on unless the row is `'0'` or `'false'`. A missing row is on.
 * When to use: Before a read that should show the whole map when fog is off.
 * Expected outcome: `false` only for those two stored values.
 * Exceptions: None.
 */
export function isFogOfWarEnabled(ops: Pick<FogDbOps, 'getOne'>): boolean {
  const stored = selectGameConfigValue(ops, FOG_OF_WAR_ENABLED_KEY);
  if (!stored) return true;
  return stored !== '0' && stored.toLowerCase() !== 'false';
}

/**
 * Whether this side has a fog row for a hex, including a stale sighting.
 *
 * Purpose: A missile may target any hex its side has explored. Fog off allows every hex.
 * When to use: Launch validation.
 * Expected outcome: True when fog is off, or when `player_hex_intel` has any row for the pair.
 * Exceptions: None.
 */
export function isHexExploredForPlayer(ops: FogDbOps, playerId: string, h3Index: string): boolean {
  logTrace('fogState isHexExploredForPlayer', { playerId, h3Index });
  if (!isFogOfWarEnabled(ops)) return true;
  const row = ops.getOne<{ one: number }>(
    'SELECT 1 AS one FROM player_hex_intel WHERE player_id = ? AND h3_index = ?',
    [playerId, h3Index]
  );
  return row != null;
}

/**
 * Defines the `getCurrentTurnNumberFromDb` function shape (function getCurrentTurnNumberFromDb(ops: FogDbOps): number).

 * Purpose: Supports maintainability by documenting why `getCurrentTurnNumberFromDb` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
function getCurrentTurnNumberFromDb(ops: FogDbOps): number {
  return readTurnNumberOrFirst(ops.getOne);
}

/**
 * Builds the unfiltered game-state snapshot from the database.
 *
 * Purpose: The base every player view, AI consultation, and renderer update starts from.
 * When to use: Through `getGameStateForPlayer` for player-facing views; directly only when omniscient state is intended.
 * Expected outcome: All hexes, units, turn, scenario, size, the stored match options (win rule, AI-only battles and beat limit,
 *   sight cues), and the bonus flags. With the origin bonus on,
 *   each hex also carries its majority `countryName` (`null` when it has none).
 * Exceptions: Propagates SQLite errors from `deps.ops`.
 */
export function getGameStateSnapshot(deps: FogDeps): GameStateSnapshot {
  const { ops } = deps;
  logTrace('getGameState');
  if (!ops.hasDb()) {
    return { hexes: [], units: [], phase: 'planning', turnNumber: 1, pendingOrders: [] };
  }
  const loadError = gameMapLoadError();
  if (loadError) {
    logError('getGameStateSnapshot: map load error', new Error(loadError));
    return { hexes: [], units: [], phase: 'planning', turnNumber: 1, pendingOrders: [], gameMapLoadError: loadError };
  }

  const hexCount = ops.getOne<{ c: number }>('SELECT COUNT(*) AS c FROM hexes');
  const hasHexes = !!hexCount && hexCount.c > 0;
  const ordered = hasHexes ? getOrderedHexList() : [];
  const footprint = loadedStrategicFootprint();
  if (footprint && hasHexes) {
    const databaseHexes = new Set(ops.getAll<{ h3_index: string }>('SELECT h3_index FROM hexes').map((row) => row.h3_index));
    const footprintHexes = new Set(footprint);
    let missing = 0;
    let extra = 0;
    for (const h3Index of footprint) if (!databaseHexes.has(h3Index)) missing += 1;
    for (const h3Index of databaseHexes) if (!footprintHexes.has(h3Index)) extra += 1;
    if (missing > 0 || extra > 0) {
      logError(
        'getGameStateSnapshot: footprint does not match hexes',
        new Error(`${missing} footprint hexes are missing from the database; ${extra} database hexes are off the footprint`)
      );
    }
  }
  const originBonusSettings = readPersistedOriginBonusSettings(ops);
  const countryNames = originBonusSettings.originBonusEnabled
    ? tacticalOriginAreasLoaded()
      ? strategicMajorityOriginIds()
      : getStrategicMajorityCountryNamesFromSnapshot()
    : null;
  const hexRows: GameStateSnapshot['hexes'] = [];
  for (const h3Index of ordered) {
    const row = ops.getOne<{ terrain: string; terrain_kind: string; map_role: string | null }>(
      'SELECT terrain, terrain_kind, map_role FROM hexes WHERE h3_index = ?',
      [h3Index]
    );
    if (!row) continue;
    const flags = strategicTerrainFlagsFor(h3Index);
    hexRows.push({
      h3Index,
      terrain: row.terrain,
      terrainKind: row.terrain_kind,
      ...(row.map_role ? { mapRole: row.map_role } : {}),
      ...(flags.rugged ? { rugged: true } : {}),
      ...(flags.arctic ? { arctic: true } : {}),
      ...(flags.city ? { city: true } : {}),
      ...(countryNames ? { countryName: countryNames.get(h3Index) ?? null } : {}),
    });
  }
  const unitRows = deps.listUnitsForSnapshot();
  const turnRow = readTurnStateRow(ops.getOne);
  const orderRows = ops.getAll<{ unitId: string; toH3Index: string }>('SELECT unit_id AS unitId, to_h3_index AS toH3Index FROM pending_orders');
  const gameOverRow = ops.getOne<{ value: string }>("SELECT value FROM game_config WHERE key = 'game_over'");
  const winnerRow = ops.getOne<{ value: string }>("SELECT value FROM game_config WHERE key = 'winner'");
  const controlRows = ops.getAll<{ h3Index: string; controllerPlayerId: string | null }>(
    'SELECT h3_index AS h3Index, controller_player_id AS controllerPlayerId FROM res_s_control'
  );
  const queueTotalRows = ops.getAll<{
    h3Index: string;
    queuedUnits: number;
    nextUnitType: BuildQueueItemType | null;
    nextRemainingCount: number | null;
    storedPoints: number;
  }>(
    `SELECT q.h3_index AS h3Index,
            COALESCE(SUM(q.remaining_count), 0) AS queuedUnits,
            (
              SELECT qh.unit_type
              FROM res_s_build_queue qh
              WHERE qh.h3_index = q.h3_index
              ORDER BY qh.queue_index ASC, qh.id ASC
              LIMIT 1
            ) AS nextUnitType,
            (
              SELECT qh.remaining_count
              FROM res_s_build_queue qh
              WHERE qh.h3_index = q.h3_index
              ORDER BY qh.queue_index ASC, qh.id ASC
              LIMIT 1
            ) AS nextRemainingCount,
            COALESCE(
              (
                SELECT p.stored_points
                FROM res_s_build_progress p
                WHERE p.h3_index = q.h3_index
              ),
              0
            ) AS storedPoints
     FROM res_s_build_queue q
     GROUP BY q.h3_index`
  );
  const infrastructureRows = deps.listStrategicInfrastructureRows();
  const gameOver = gameOverRow?.value === '1';
  const winner = winnerRow?.value ?? undefined;
  const weatherOn = originBonusSettings.weatherBonusEnabled === true;
  const techOn = originBonusSettings.techBonusEnabled === true;
  const startMonth = parseStartMonth(originBonusSettings.startMonth);
  const turnNumber = turnRow?.turn_number ?? 1;
  const calendarKind = gameCalendarKindForMap(activeGameMap().id);
  const currentDateLabel = formatGameDateForTurn(turnNumber, startMonth, calendarKind);
  const aiOnlyBeatLimit = readAiOnlyBeatLimit(ops);
  logDebug('fogState getGameStateSnapshot date', { turnNumber, calendarKind, currentDateLabel, aiOnlyBeatLimit });
  const originFlags = {
    originBonusEnabled: originBonusSettings.originBonusEnabled,
    terrainBonusEnabled: originBonusSettings.terrainBonusEnabled,
    ...(originBonusSettings.originBonusEnabled ? { originBonusLevel: originBonusSettings.originBonusLevel ?? 'low' } : {}),
    ...(originBonusSettings.terrainBonusEnabled ? { terrainBonusLevel: originBonusSettings.terrainBonusLevel ?? 'low' } : {}),
    ...(techOn ? { techBonusEnabled: true as const, techBonusLevel: originBonusSettings.techBonusLevel ?? 'low' } : {}),
  };
  const gameEndReason = readGameEndReason(ops);
  const snapshot = {
    hexes: weatherOn
      ? hexRows.map((hex) => ({ ...hex, weather: displayWeatherForHex(hex.h3Index, turnNumber, startMonth) }))
      : hexRows,
    units: unitRows.map((unit) => ({
      ...unit,
      ...(weatherOn ? { weatherTags: weatherTagsForBirthHex(unit.origin?.birthH3Index) } : {}),
      ...(techOn ? { techLevel: techLevelForBirthHex(unit.origin?.birthH3Index) } : {}),
    })),
    phase: turnRow?.phase ?? 'planning',
    turnNumber,
    pendingOrders: orderRows,
    strategicControl: controlRows,
    strategicBuildQueueTotals: queueTotalRows,
    strategicInfrastructure: infrastructureRows,
    gameOver: gameOver || undefined,
    winner,
    gameSize: readPersistedGameSize(ops),
    victory: readVictorySettings(ops),
    aiOnlyBattles: readAiOnlyBattles(ops),
    sideAgreementOptions: readSideAgreementOptions(ops),
    aiOnlyBeatLimit,
    sightCues: readSightCuesEnabled(ops),
    aiMessages: readAiMessagesEnabled(ops),
    ...(gameEndReason ? { gameEndReason } : {}),
    ...originFlags,
    startMonth,
    currentDateLabel,
    ...(weatherOn
      ? {
          weatherBonusEnabled: true as const,
          weatherBonusLevel: originBonusSettings.weatherBonusLevel ?? 'low',
        }
      : {}),
  };
  return withFogMetadata(withScenarioMetadata({ ...snapshot, gameMap: activeGameMap() }, ops), isFogOfWarEnabled(ops));
}

/**
 * Defines the `refreshFogOfWarIntelForPlayer` function shape (function refreshFogOfWarIntelForPlayer( deps: FogDeps, state: GameStateSnapshot, playerId: string, currentTurn: number, traversedHexes: Set<strin).

 * Purpose: Supports maintainability by documenting why `refreshFogOfWarIntelForPlayer` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
function refreshFogOfWarIntelForPlayer(
  deps: FogDeps,
  state: GameStateSnapshot,
  playerId: SeatId,
  currentTurn: number,
  traversedHexes: Set<string> | undefined
): void {
  const { ops } = deps;
  logDebug('gameDb refreshFogOfWarIntelForPlayer', { playerId, currentTurn });
  const mapHexSet = new Set(state.hexes.map((h) => h.h3Index));
  const visibleHexes = computeVisibleHexesForSide(state, playerId, mapHexSet);
  const forcedVisibleHomeHexes = getForcedVisibleHomeRegionHexesForPlayer(state, playerId, mapHexSet);
  for (const h3 of forcedVisibleHomeHexes) visibleHexes.add(h3);
  logDebug('gameDb refreshFogOfWarIntelForPlayer: forced home-region visibility', {
    playerId,
    forcedVisibleHexCount: forcedVisibleHomeHexes.size,
  });
  const ownOccupiedHexes = new Set(state.units.filter((u) => u.player === playerId).map((u) => u.h3Index));
  for (const h3 of ownOccupiedHexes) {
    ops.run(`INSERT OR IGNORE INTO player_hex_intel (player_id, h3_index, seen_state, last_seen_turn) VALUES (?, ?, 'visible', ?)`, [playerId, h3, currentTurn]);
  }
  for (const h3 of forcedVisibleHomeHexes) {
    ops.run(`INSERT OR IGNORE INTO player_hex_intel (player_id, h3_index, seen_state, last_seen_turn) VALUES (?, ?, 'visible', ?)`, [playerId, h3, currentTurn]);
    ops.run(`UPDATE player_hex_intel SET seen_state = 'visible', last_seen_turn = ? WHERE player_id = ? AND h3_index = ?`, [currentTurn, playerId, h3]);
  }
  for (const h3 of traversedHexes ?? []) {
    if (!mapHexSet.has(h3)) continue;
    ops.run(`INSERT OR IGNORE INTO player_hex_intel (player_id, h3_index, seen_state, last_seen_turn) VALUES (?, ?, 'visible', ?)`, [playerId, h3, currentTurn]);
    ops.run(`UPDATE player_hex_intel SET seen_state = 'visible', last_seen_turn = ? WHERE player_id = ? AND h3_index = ?`, [currentTurn, playerId, h3]);
  }
  // Persist every hex currently in unit vision disks (armor/naval radius > 1, etc.) so `exploredHexes` drives terrain
  // and production overlays, not only own-occupancy cells and march trajectories.
  for (const h3 of visibleHexes) {
    if (!mapHexSet.has(h3)) continue;
    ops.run(`INSERT OR IGNORE INTO player_hex_intel (player_id, h3_index, seen_state, last_seen_turn) VALUES (?, ?, 'visible', ?)`, [playerId, h3, currentTurn]);
    ops.run(`UPDATE player_hex_intel SET seen_state = 'visible', last_seen_turn = ? WHERE player_id = ? AND h3_index = ?`, [currentTurn, playerId, h3]);
  }
  const exploredRows = ops.getAll<{ h3_index: string; last_seen_turn: number | null }>('SELECT h3_index, last_seen_turn FROM player_hex_intel WHERE player_id = ?', [playerId]);
  for (const row of exploredRows) {
    if (visibleHexes.has(row.h3_index)) ops.run(`UPDATE player_hex_intel SET seen_state = 'visible', last_seen_turn = ? WHERE player_id = ? AND h3_index = ?`, [currentTurn, playerId, row.h3_index]);
    else ops.run(`UPDATE player_hex_intel SET seen_state = 'stale' WHERE player_id = ? AND h3_index = ?`, [playerId, row.h3_index]);
  }
  const enemyUnits = state.units.filter((u) => u.player !== playerId);
  const enemyById = new Map(enemyUnits.map((u) => [u.id, u]));
  const existingIntelRows = ops.getAll<{ enemy_unit_id: string }>('SELECT enemy_unit_id FROM player_unit_intel WHERE player_id = ?', [playerId]);
  const existingIntelIds = new Set(existingIntelRows.map((r) => r.enemy_unit_id));
  const newContactIds: string[] = [];
  const currentEnemyHexes = new Set<string>();
  for (const enemy of enemyUnits) {
    if (!visibleHexes.has(enemy.h3Index)) continue;
    if (!existingIntelIds.has(enemy.id)) newContactIds.push(enemy.id);
    currentEnemyHexes.add(enemy.h3Index);
    ops.run(
      `INSERT INTO player_unit_intel (player_id, enemy_unit_id, last_known_h3_index, intel_state, last_seen_turn, stale_until_turn, enemy_player)
       VALUES (?, ?, ?, 'current', ?, ?, ?)
       ON CONFLICT(player_id, enemy_unit_id) DO UPDATE SET
         last_known_h3_index = excluded.last_known_h3_index,
         intel_state = 'current',
         last_seen_turn = excluded.last_seen_turn,
         stale_until_turn = excluded.stale_until_turn,
         enemy_player = excluded.enemy_player`,
      [playerId, enemy.id, enemy.h3Index, currentTurn, currentTurn + STALE_INTEL_TURNS, enemy.player]
    );
  }
  const intelRows = ops.getAll<{ enemy_unit_id: string; last_known_h3_index: string; stale_until_turn: number | null }>(
    'SELECT enemy_unit_id, last_known_h3_index, stale_until_turn FROM player_unit_intel WHERE player_id = ?',
    [playerId]
  );
  for (const row of intelRows) {
    const enemy = enemyById.get(row.enemy_unit_id);
    if (enemy && visibleHexes.has(enemy.h3Index)) continue;
    if (currentEnemyHexes.has(row.last_known_h3_index)) {
      ops.run('DELETE FROM player_unit_intel WHERE player_id = ? AND enemy_unit_id = ?', [playerId, row.enemy_unit_id]);
      continue;
    }
    if (visibleHexes.has(row.last_known_h3_index) && (!enemy || enemy.h3Index !== row.last_known_h3_index)) {
      ops.run('DELETE FROM player_unit_intel WHERE player_id = ? AND enemy_unit_id = ?', [playerId, row.enemy_unit_id]);
      continue;
    }
    const staleUntil = row.stale_until_turn ?? Number.MIN_SAFE_INTEGER;
    if (currentTurn > staleUntil) {
      ops.run('DELETE FROM player_unit_intel WHERE player_id = ? AND enemy_unit_id = ?', [playerId, row.enemy_unit_id]);
      continue;
    }
    ops.run(`UPDATE player_unit_intel SET intel_state = 'stale' WHERE player_id = ? AND enemy_unit_id = ?`, [playerId, row.enemy_unit_id]);
  }
  upsertGameConfigValue(ops, `fog_new_contacts_${playerId}`, JSON.stringify(newContactIds));
}

/**
 * Defines the `refreshFogOfWarIntelFromCurrentState` function shape (export function refreshFogOfWarIntelFromCurrentState( deps: FogDeps, options?: { traversedHexesByPlayer?: Partial<Record<SeatId, string[]>>).

 * Purpose: Supports maintainability by documenting why `refreshFogOfWarIntelFromCurrentState` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
export function refreshFogOfWarIntelFromCurrentState(
  deps: FogDeps,
  options?: { traversedHexesByPlayer?: Readonly<Partial<Record<SeatId, readonly string[]>>> }
): void {
  const { ops } = deps;
  const seats = ops.hasDb() ? activeSeats(readSeatRoster(ops)) : [];
  logDebug('gameDb refreshFogOfWarIntelFromCurrentState', {
    seatIds: seats.map((seat) => seat.seatId),
  });
  if (!ops.hasDb()) return;
  if (!isFogOfWarEnabled(ops)) {
    ops.run('DELETE FROM player_hex_intel');
    ops.run('DELETE FROM player_unit_intel');
    for (const seat of seats) {
      deleteGameConfigRow(ops, `fog_new_contacts_${seat.seatId}`);
    }
    return;
  }
  const state = getGameStateSnapshot(deps);
  const currentTurn = getCurrentTurnNumberFromDb(ops);
  for (const seat of seats) {
    refreshFogOfWarIntelForPlayer(
      deps,
      state,
      seat.seatId,
      currentTurn,
      new Set(options?.traversedHexesByPlayer?.[seat.seatId] ?? [])
    );
  }
}

/**
 * Defines the `consumeFogNewContactsForPlayer` function shape (export function consumeFogNewContactsForPlayer(ops: FogDbOps, playerId: SeatId): string[]).

 * Purpose: Supports maintainability by documenting why `consumeFogNewContactsForPlayer` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
export function consumeFogNewContactsForPlayer(ops: FogDbOps, playerId: SeatId): string[] {
  logDebug('gameDb consumeFogNewContactsForPlayer', { playerId });
  if (!ops.hasDb()) return [];
  const key = `fog_new_contacts_${playerId}`;
  const stored = selectGameConfigValue(ops, key);
  deleteGameConfigRow(ops, key);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Defines the `getGameStateForPlayer` function shape (export function getGameStateForPlayer( deps: FogDeps, playerId: SeatId, options?: { maskUnexploredTerrain?: boolean } ): GameStateSnapsh).

 * Purpose: Supports maintainability by documenting why `getGameStateForPlayer` exists.
 * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
 * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
 * Exceptions: None.
 */
export function getGameStateForPlayer(
  deps: FogDeps,
  playerId: SeatId,
  options?: { maskUnexploredTerrain?: boolean }
): GameStateSnapshot {
  const { ops } = deps;
  logTrace('gameDb getGameStateForPlayer', { playerId });
  const state = getGameStateSnapshot(deps);
  const fogEnabled = isFogOfWarEnabled(ops);
  if (!ops.hasDb()) return withFogMetadata({ ...state, playerPerspective: playerId }, fogEnabled);
  if (!fogEnabled) {
    const allHexes = state.hexes.map((h) => h.h3Index);
    const enemyIntel = state.units.filter((u) => u.player !== playerId).map((u) => {
      const [lat, lng] = cellToLatLng(u.h3Index);
      return {
        unitId: u.id,
        lastKnownH3Index: u.h3Index,
        lastKnownLatLng: [Number(lat.toFixed(LATLNG_DECIMAL_PLACES)), Number(lng.toFixed(LATLNG_DECIMAL_PLACES))] as [number, number],
        intelState: 'current' as const,
        lastSeenTurn: state.turnNumber,
        staleUntilTurn: state.turnNumber + STALE_INTEL_TURNS,
        player: u.player,
      };
    });
    return withFogMetadata({ ...state, visibleHexes: allHexes, exploredHexes: allHexes, staleHexes: [], enemyIntel, playerPerspective: playerId }, false);
  }
  const mapHexSet = new Set(state.hexes.map((h) => h.h3Index));
  const visibleHexes = computeVisibleHexesForSide(state, playerId, mapHexSet);
  const forcedVisibleHomeHexes = getForcedVisibleHomeRegionHexesForPlayer(state, playerId, mapHexSet);
  for (const h3 of forcedVisibleHomeHexes) visibleHexes.add(h3);
  const visibleHexList = state.hexes.map((h) => h.h3Index).filter((h3) => visibleHexes.has(h3));
  const exploredRows = ops.getAll<{ h3_index: string }>('SELECT h3_index FROM player_hex_intel WHERE player_id = ?', [playerId]);
  const exploredHexes = new Set(exploredRows.map((r) => r.h3_index));
  for (const h3 of forcedVisibleHomeHexes) exploredHexes.add(h3);
  const staleHexes = [...exploredHexes].filter((h3) => !visibleHexes.has(h3));
  const filteredHexes = options?.maskUnexploredTerrain === false
    ? state.hexes
    : state.hexes.map((h) => {
        if (exploredHexes.has(h.h3Index)) return h;
        const hidden = { ...h, terrain: 'unknown' as const, terrainKind: 'unknown' };
        delete hidden.weather;
        return hidden;
      });
  const filteredUnits = state.units.filter((u) => u.player === playerId || visibleHexes.has(u.h3Index));
  const intelRows = ops.getAll<{
    enemy_unit_id: string;
    last_known_h3_index: string;
    intel_state: 'current' | 'stale';
    last_seen_turn: number;
    stale_until_turn: number;
    enemy_player: string | null;
  }>(
    `SELECT enemy_unit_id, last_known_h3_index, intel_state, last_seen_turn, stale_until_turn, enemy_player
     FROM player_unit_intel WHERE player_id = ? ORDER BY enemy_unit_id`,
    [playerId]
  );
  const enemyIntel = intelRows.map((row) => {
    const [lat, lng] = cellToLatLng(row.last_known_h3_index);
    return {
      unitId: row.enemy_unit_id,
      lastKnownH3Index: row.last_known_h3_index,
      lastKnownLatLng: [Number(lat.toFixed(LATLNG_DECIMAL_PLACES)), Number(lng.toFixed(LATLNG_DECIMAL_PLACES))] as [number, number],
      intelState: row.intel_state,
      lastSeenTurn: row.last_seen_turn,
      staleUntilTurn: row.stale_until_turn,
      ...(row.enemy_player ? { player: row.enemy_player } : {}),
    };
  });
  return withFogMetadata({
    ...state,
    hexes: filteredHexes,
    units: filteredUnits,
    visibleHexes: visibleHexList,
    exploredHexes: [...exploredHexes],
    staleHexes,
    enemyIntel,
    playerPerspective: playerId,
  }, true);
}
