import { randomUUID } from 'node:crypto';
import { clearAttackMixOnNewGame } from '../attackMixReset';
import { logDebug, logError } from '../logger';
import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../regionScenario';
import type { GuardedDbRunAndGetAllOps } from './dbOps';
import { runInTransaction } from './dbTransaction';
import { deleteGameConfigRow, upsertGameConfigValue } from './gameConfigRows';
import { MATCH_ID_CONFIG_KEY, PLAYTHROUGH_ID_CONFIG_KEY } from './gameConfigKv';
import { persistGameSize } from './gameSizeConfig';
import { persistOriginBonusSettings } from './originBonusConfig';
import { parseBonusLevel } from '../../shared/bonusLevel';
import { parseGameSize } from '../../shared/gameSize';
import { originBonusSettingsFromLevels } from '../../shared/originBonusRules';
import { logHomeRegionControlParity } from './seeding/initialFlexAirSlot';
import { persistRegionVsRegionScenarioId } from './scenarioState';
import { replaceSeatRoster } from './seatRosterStore';
import { resolveNewMatchSeats, type ResolvedNewMatchSeat } from './seatResolution';
import { createSeededRng } from '../seededRng';
import { DEFAULT_PROVIDER_SORT } from '../../shared/openRouterProviderSort';
import { AI_SEAT_KIND, DEFAULT_DOCTRINE, DOCTRINES, HUMAN_SEAT_KIND, type Doctrine, type SeatCommander, type SeatRecord } from '../../shared/seatRoster';
import { AI_ONLY_BEAT_LIMIT_CONFIG_KEY, aiOnlyBeatLimitForRequest, aiOnlyBeatLimitToStored } from '../../shared/aiOnlyBeatLimit';
import { aiOnlyBattlesForRequest } from '../../shared/aiOnlyBattles';
import { sideAgreementOptionsForRequest } from '../../shared/sideAgreementOptions';
import { persistSideAgreementOptions } from './sideAgreementOptionsConfig';
import { clearSideAgreementLimitNotes } from './sideAgreementLimitNotes';
import { AI_MESSAGES_CONFIG_KEY, aiMessagesForRequest } from '../../shared/aiMessagesSetting';
import { SIGHT_CUE_SEEN_UNITS_CONFIG_KEY, SIGHT_CUES_CONFIG_KEY, sightCuesForRequest } from '../../shared/sightCueSettings';
import { CAMPAIGN_OBJECTIVES_CONFIG_KEY } from './campaignObjectiveMemory';
import { OPERATION_EVENTS_CONFIG_KEY, OPERATION_NOTES_CONFIG_KEY, OPERATION_OFFERS_CONFIG_KEY, OPERATIONS_CONFIG_KEY } from './operationMemory';
import { POSTURES_CONFIG_KEY } from './postureMemory';
import { HOLD_AUTOMATIC_FIRE_AGAINST_CONFIG_KEY } from './holdAutomaticFireAgainstMemory';
import { HOLD_AUTOMATIC_FIRE_AGAINST_PLAN_PICKS_CONFIG_KEY } from './holdAutomaticFireAgainstPlanPicks';
import { QUEUE_PAUSED_HEXES_CONFIG_KEY } from './queuePauseMemory';
import { victorySettingsForRequest } from '../../shared/victoryRules';
import type { NewGameSeatInput } from '../../shared/ipc/ordersTypes';
import type { ResetGameForNewMatchOptions } from './resetGameOptions';
import {
  ensureGameMapLoaded,
  loadedGameMapId,
  requireGameMapId,
} from '../gameMap/loadGameMap';
/**
 * Database steps a new-match reset calls while it wipes and reseeds the match.
 *
 * Purpose: The reset sequence stays in this file, and the database operations stay injectable.
 * When to use: The argument of the seed helpers and `resetGameForNewMatch`.
 * Expected outcome: Each member runs one step of the wipe and seed.
 * Exceptions: Members propagate SQLite errors from the operations they call.
 */
interface ResetGameDeps extends GuardedDbRunAndGetAllOps {
    /**
   * Clears the stored game-over flag before the new match is written.
   *
   * Contract: Called once at the start of a reset, before seats and units are seeded.
   * When to use: `resetGameForNewMatch` only.
   * Expected outcome: A later read does not treat the new match as already over.
   * Exceptions: Propagates a database error.
   */
clearGameOver: () => void;
    /**
   * Stores a match seed when the caller did not supply one.
   *
   * Contract: Leaves a seed that was already stored in place.
   * When to use: After optional `gameSeed` persistence, before units are seeded.
   * Expected outcome: `game_seed` is present for doctrine draws and combat.
   * Exceptions: Propagates a database error.
   */
seedGameSeedIfMissing: () => void;
    /**
   * Writes hex rows from the loaded map's terrain metadata.
   *
   * Contract: Replaces hex rows for the map that reset just loaded.
   * When to use: After the previous match's rows are deleted.
   * Expected outcome: The `hexes` table matches the loaded map.
   * Exceptions: Propagates a database error.
   */
seedHexesFromTerrainMetadata: () => void;
    /**
   * Writes infrastructure rows from the loaded map's metadata.
   *
   * Contract: Replaces infrastructure state for the map that reset just loaded.
   * When to use: After hexes are seeded and before units are seeded.
   * Expected outcome: Roads, rail, and other infrastructure match the loaded map.
   * Exceptions: Propagates a database error.
   */
seedInfrastructureStateFromMetadata: () => void;
    /**
   * Places the starting units for the new match.
   *
   * Contract: Uses the seed, game size, and roster already stored by this reset.
   * When to use: After hexes, infrastructure, and the roster are in place.
   * Expected outcome: The `units` table holds the opening forces.
   * Exceptions: Propagates a database error.
   */
seedUnits: () => void;
    /**
   * Rebuilds fog-of-war intel from the units just seeded.
   *
   * Contract: Reads current unit positions and writes the intel tables.
   * When to use: After `seedUnits`, before the database is saved.
   * Expected outcome: The opening snapshot's fog matches the new unit positions.
   * Exceptions: Propagates a database error.
   */
refreshFogOfWarIntelFromCurrentState: () => void;
    /**
   * Persists the SQLite file after the new match is seeded.
   *
   * Contract: Writes the database that the preceding members just filled.
   * When to use: The last step of `resetGameForNewMatch`.
   * Expected outcome: A process restart reopens this match.
   * Exceptions: Propagates a database error.
   */
saveDatabase: () => void;
}

/**
 * Gives each hex a controller when only one seat's infantry, armor, or naval occupies it.
 *
 * Purpose: Opening control follows the forces on the map before home-region ownership is applied.
 * When to use: `resetGameForNewMatch`, after units are seeded.
 * Expected outcome: `res_s_control` is replaced. A hex with zero or several occupiers gets no row.
 * Exceptions: Propagates a database error from `deps.run` or `deps.getAll`.
 */
function seedInitialHexControlFromUnitOccupancy(deps: ResetGameDeps): void {
  const { run, getAll } = deps;
  logDebug('gameDb seedInitialHexControlFromUnitOccupancy');
  run('DELETE FROM res_s_control');
  const rows = getAll<{ h3Index: string; distinctPlayers: number; solePlayer: string | null }>(
    `SELECT h3_index AS h3Index,
            COUNT(DISTINCT player) AS distinctPlayers,
            CASE WHEN COUNT(DISTINCT player) = 1 THEN MIN(player) ELSE NULL END AS solePlayer
     FROM units
     WHERE unit_type IN ('infantry', 'armor', 'naval')
     GROUP BY h3_index`
  );
  for (const row of rows) {
    if (row.distinctPlayers === 1 && row.solePlayer) {
      run('INSERT INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [row.h3Index, row.solePlayer]);
    }
  }
}

/**
 * Sets control of a home hex to the one seat whose home contains it.
 *
 * Purpose: A home hex belongs to its seat even when opening forces do not occupy it. A hex in two homes stays as the occupancy pass left it.
 * When to use: `resetGameForNewMatch`, after `seedInitialHexControlFromUnitOccupancy`.
 * Expected outcome: One-owner home hexes are inserted or replaced. Shared home hexes are left unchanged and counted in the debug log.
 * Exceptions: Propagates a database error from `deps.run`.
 */
function seedInitialHexControlFromHomeRegions(deps: ResetGameDeps, seats: readonly SeatRecord[]): void {
  const { run } = deps;
  logDebug('gameDb seedInitialHexControlFromHomeRegions', { seatCount: seats.length });
  const ownersByHex = new Map<string, string[]>();
  for (const seat of seats) {
    for (const h3Index of getScenarioHomeRegionHexes(seat.homeRegion)) {
      const owners = ownersByHex.get(h3Index) ?? [];
      owners.push(seat.seatId);
      ownersByHex.set(h3Index, owners);
    }
  }
  let forcedControlCount = 0;
  let sharedHexCount = 0;
  for (const [h3Index, owners] of ownersByHex) {
    if (owners.length !== 1) {
      sharedHexCount += 1;
      continue;
    }
    run('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [h3Index, owners[0]]);
    forcedControlCount += 1;
  }
  logDebug('gameDb seedInitialHexControlFromHomeRegions: done', { forcedControlCount, sharedHexCount });
}

export type { ResetGameForNewMatchOptions } from './resetGameOptions';

/**
 * A human seat and one AI seat when the start did not name sides.
 *
 * Purpose: A reset with no seat list still starts two sides on homes that can hold the opening army.
 * When to use: `resetGameForNewMatch` when `options.seats` is absent.
 * Expected outcome: Global homes are the first two listed regions other than Antarctica. A regional map ignores those names and takes the first two side groups.
 * Exceptions: None. An empty region list leaves the names blank for the resolver.
 */
function defaultTwoSeatInputs(): NewGameSeatInput[] {
  const names = listScenarioHomeRegions();
  const preferred = names.filter((name) => name.trim().toLowerCase() !== 'antarctica');
  const humanHome = preferred[0] ?? names[0] ?? '';
  const aiHome = preferred.find((name) => name !== humanHome)
    ?? names.find((name) => name !== humanHome)
    ?? humanHome;
  logDebug('gameDb defaultTwoSeatInputs', { humanHome, aiHome });
  return [
    { kind: HUMAN_SEAT_KIND, homeRegion: humanHome },
    { kind: AI_SEAT_KIND, homeRegion: aiHome },
  ];
}

/**
 * Doctrine drawn for one random commander.
 *
 * Purpose: The same match seed and seat order always pick the same doctrine.
 * When to use: After `game_seed` has been stored, once per AI seat whose choice is random.
 * Expected outcome: One of `DOCTRINES`. Balanced is included; the choice stays `'random'`.
 * Exceptions: None.
 */
export function drawDoctrineForSeat(gameSeed: number, seatOrder: number): Doctrine {
  const rng = createSeededRng((gameSeed + seatOrder * 104729) >>> 0, { purpose: 'doctrine' });
  const doctrine = DOCTRINES[Math.floor(rng() * DOCTRINES.length)] ?? DEFAULT_DOCTRINE;
  logDebug('gameDb drawDoctrineForSeat', { seatOrder, doctrine });
  return doctrine;
}

/**
 * Stores the drawn doctrine of every random commander.
 *
 * Purpose: The prompt teaches the draw. The choice stays random so the snapshot can hide it until the match is over.
 * When to use: `resetGameForNewMatch`, after the match seed exists.
 * Expected outcome: Each random AI seat's `doctrine` column is the draw. Named choices are left as stored.
 * Exceptions: None. A missing seed draws from 0.
 */
function drawRandomDoctrines(deps: ResetGameDeps): void {
  const rows = deps.getAll<{ value: string }>("SELECT value FROM game_config WHERE key = 'game_seed'");
  const parsed = Number.parseInt(rows[0]?.value ?? '', 10);
  const gameSeed = Number.isNaN(parsed) ? 0 : parsed;
  const seats = deps.getAll<{ seat_id: string; seat_order: number; doctrine_choice: string }>(
    'SELECT seat_id, seat_order, doctrine_choice FROM seats WHERE kind = ? AND doctrine_choice = ?',
    ['ai', 'random']
  );
  logDebug('gameDb drawRandomDoctrines', { gameSeed, count: seats.length });
  for (const seat of seats) {
    const doctrine = drawDoctrineForSeat(gameSeed, seat.seat_order);
    deps.run('UPDATE seats SET doctrine = ? WHERE seat_id = ?', [doctrine, seat.seat_id]);
  }
}

/**
 * Stores the commander for one new AI seat.
 *
 * Purpose: A missing commander stays Balanced with no model. Random stays a choice and plays Balanced until a draw replaces it.
 * When to use: While turning a resolved seat into a roster row.
 * Expected outcome: A `SeatCommander`. The human seat does not call this.
 * Exceptions: None.
 */
function commanderForNewAiSeat(input: NewGameSeatInput['commander'] | null): SeatCommander {
  if (!input) {
    return {
      modelId: null,
      reasoningEffort: null,
      providerSort: DEFAULT_PROVIDER_SORT,
      doctrineChoice: 'balanced',
      hasApiKey: false,
      doctrine: DEFAULT_DOCTRINE,
    };
  }
  return {
    modelId: input.modelId,
    reasoningEffort: input.reasoningEffort,
    providerSort: input.providerSort,
    doctrineChoice: input.doctrineChoice,
    hasApiKey: false,
    doctrine: input.doctrineChoice === 'random' ? DEFAULT_DOCTRINE : input.doctrineChoice,
  };
}

/**
 * Copies a resolved seat into the row that is stored.
 *
 * Purpose: The human row has no commander. Each AI row gets the commander from the input.
 * When to use: After `resolveNewMatchSeats`.
 * Expected outcome: A `SeatRecord` whose outcome fields are still empty.
 * Exceptions: None.
 */
function seatRecordFromResolved(seat: ResolvedNewMatchSeat): SeatRecord {
  const { commanderInput, ...stored } = seat;
  return {
    ...stored,
    commander: seat.kind === HUMAN_SEAT_KIND ? null : commanderForNewAiSeat(commanderInput),
  };
}

/**
 * Wipes the current match and seeds a new one from the new-game choices.
 *
 * Purpose: The single reset path behind the new-game dialog, so every per-match table and setting starts clean.
 * When to use: Through the `gameDb` facade when the player starts a match.
 * Expected outcome: Persists fog, size, every bonus flag and level (missing levels mean off), and home regions; reseeds
 *   hexes, infrastructure, units, and control; clears orders, AI state, intel, and any tactical session; saves.
 *   No-op apart from logging when there is no database.
 * Exceptions: Propagates SQLite errors from `deps.run`.
 */
export function resetGameForNewMatch(deps: ResetGameDeps, options?: ResetGameForNewMatchOptions): void {
  const fogOfWarEnabled = options?.fogOfWarEnabled !== false;
  const gameSize = parseGameSize(options?.gameSize);
  const originBonusSettings = originBonusSettingsFromLevels({
    origin: parseBonusLevel(options?.originBonusLevel, 'off'),
    terrain: parseBonusLevel(options?.terrainBonusLevel, 'off'),
    weather: parseBonusLevel(options?.weatherBonusLevel, 'off'),
    startMonth: options?.startMonth,
    tech: parseBonusLevel(options?.techBonusLevel, 'off'),
  });
  clearAttackMixOnNewGame();
  const aiOnlyBattles = aiOnlyBattlesForRequest(options?.aiOnlyBattles);
  const sideAgreementOptions = sideAgreementOptionsForRequest(options?.sideAgreementOptions);
  const aiOnlyBeatLimit = aiOnlyBeatLimitForRequest(options?.aiOnlyBeatLimit);
  const sightCues = sightCuesForRequest(options?.sightCues);
  const aiMessages = aiMessagesForRequest(options?.aiMessages);
  logDebug('gameDb resetGameForNewMatch', {
    fogOfWarEnabled,
    gameSize,
    ...originBonusSettings,
    gameMapId: options?.gameMapId ?? null,
    aiOnlyBattles,
    aiOnlyBeatLimit,
    sightCues,
    aiMessages,
    sideAgreementOptions,
  });
  if (!deps.hasDb()) return;
  const mapId = requireGameMapId(options?.gameMapId);
  const previousMapId = loadedGameMapId();
  ensureGameMapLoaded(mapId);
  const { run } = deps;
  try {
    const mapKind = mapId === 'global' ? 'global' : 'regional';
    const resolved = resolveNewMatchSeats({
      mapKind,
      seats: options?.seats ?? defaultTwoSeatInputs(),
      humanNickname: options?.humanNickname,
    }).map(seatRecordFromResolved);
    logDebug('gameDb resetGameForNewMatch: map', {
      mapId,
      previousMapId,
      seatIds: resolved.map((seat) => seat.seatId),
    });
    runInTransaction({
      ops: deps,
      label: 'gameDb resetGameForNewMatch',
      change: () => {
        run('DELETE FROM units');
        run('DELETE FROM hexes');
        upsertGameConfigValue({ run }, 'game_map_id', mapId);
        upsertGameConfigValue({ run }, 'fog_of_war_enabled', fogOfWarEnabled ? '1' : '0');
        const victory = victorySettingsForRequest(options?.victoryRule, options?.turnLimit);
        upsertGameConfigValue({ run }, 'victory_rule', victory.rule);
        if (victory.turnLimit === null) {
          run("DELETE FROM game_config WHERE key = 'turn_limit'");
        } else {
          upsertGameConfigValue({ run }, 'turn_limit', String(victory.turnLimit));
        }
        upsertGameConfigValue({ run }, 'ai_only_battles', aiOnlyBattles);
        persistSideAgreementOptions({ run }, sideAgreementOptions);
        upsertGameConfigValue({ run }, AI_ONLY_BEAT_LIMIT_CONFIG_KEY, aiOnlyBeatLimitToStored(aiOnlyBeatLimit));
        upsertGameConfigValue({ run }, SIGHT_CUES_CONFIG_KEY, sightCues ? '1' : '0');
        upsertGameConfigValue({ run }, AI_MESSAGES_CONFIG_KEY, aiMessages ? '1' : '0');
        persistGameSize({ run, hasDb: deps.hasDb }, gameSize);
        persistOriginBonusSettings({ run, hasDb: deps.hasDb }, originBonusSettings);
        persistRegionVsRegionScenarioId({ run });
        run('DELETE FROM seats');
        replaceSeatRoster({ run }, resolved);
        run("DELETE FROM game_config WHERE key = 'game_seed'");
        if (typeof options?.gameSeed === 'number' && Number.isFinite(options.gameSeed)) {
          run("INSERT INTO game_config (key, value) VALUES ('game_seed', ?)", [String(options.gameSeed >>> 0)]);
        }
        run("DELETE FROM game_config WHERE key LIKE 'unit_display_sequence_%'");
        // Identifier ordinals may restart at 1 because `DELETE FROM units` already ran above.
        run("DELETE FROM game_config WHERE key LIKE 'unit_id_sequence_%'");
        deps.seedGameSeedIfMissing();
        drawRandomDoctrines(deps);
        deps.seedHexesFromTerrainMetadata();
        deps.seedInfrastructureStateFromMetadata();
        deps.seedUnits();
        run('DELETE FROM pending_orders');
        run('DELETE FROM pending_ranged_orders');
        run('DELETE FROM pending_air_orders');
        run('DELETE FROM pending_missile_launches');
        run('DELETE FROM pending_ferry_orders');
        run('DELETE FROM pending_air_drop_orders');
        run('DELETE FROM match_records');
        run('DELETE FROM side_messages');
        run('DELETE FROM side_stances');
        run('DELETE FROM side_agreements');
        run('DELETE FROM commander_propaganda');
        upsertGameConfigValue({ run }, MATCH_ID_CONFIG_KEY, randomUUID());
        upsertGameConfigValue({ run }, PLAYTHROUGH_ID_CONFIG_KEY, randomUUID());
        run('DELETE FROM unit_transport_assignments');
        run('UPDATE turn_state SET phase = ?, turn_number = 1 WHERE id = 1', ['planning']);
        deps.clearGameOver();
        run("DELETE FROM game_config WHERE key LIKE 'ai_tool_limit_exceeded_last_turn_%'");
        run('DELETE FROM ai_callback_subscriptions');
        run('DELETE FROM ai_pending_orders');
        run('DELETE FROM ai_combat_since_consultation');
        run('DELETE FROM ai_loss_events_since_consultation');
        run("DELETE FROM game_config WHERE key LIKE 'ai_last_consultation_turn_%'");
        run("DELETE FROM game_config WHERE key LIKE 'fog_new_contacts_%'");
        clearSideAgreementLimitNotes({ run });
        deleteGameConfigRow({ run }, SIGHT_CUE_SEEN_UNITS_CONFIG_KEY);
        deleteGameConfigRow({ run }, QUEUE_PAUSED_HEXES_CONFIG_KEY);
        deleteGameConfigRow({ run }, CAMPAIGN_OBJECTIVES_CONFIG_KEY);
        deleteGameConfigRow({ run }, OPERATIONS_CONFIG_KEY);
        deleteGameConfigRow({ run }, POSTURES_CONFIG_KEY);
        deleteGameConfigRow({ run }, HOLD_AUTOMATIC_FIRE_AGAINST_CONFIG_KEY);
        deleteGameConfigRow({ run }, HOLD_AUTOMATIC_FIRE_AGAINST_PLAN_PICKS_CONFIG_KEY);
        deleteGameConfigRow({ run }, OPERATION_OFFERS_CONFIG_KEY);
        deleteGameConfigRow({ run }, OPERATION_EVENTS_CONFIG_KEY);
        deleteGameConfigRow({ run }, OPERATION_NOTES_CONFIG_KEY);
        run("DELETE FROM game_config WHERE key = 'tactical_battle_snapshot_json_v1'");
        run('DELETE FROM standing_orders');
        run('DELETE FROM ai_memory');
        run('DELETE FROM player_hex_intel');
        run('DELETE FROM player_unit_intel');
        run('DELETE FROM res_s_control');
        run('DELETE FROM res_s_build_queue');
        run('DELETE FROM res_s_build_progress');
        run('DELETE FROM res_s_treasury');
        run('DELETE FROM res_s_hire_orders');
        seedInitialHexControlFromUnitOccupancy(deps);
        seedInitialHexControlFromHomeRegions(deps, resolved);
        logHomeRegionControlParity(deps, resolved.map((seat) => ({
          seatId: seat.seatId,
          hexes: new Set(getScenarioHomeRegionHexes(seat.homeRegion)),
        })));
        deps.refreshFogOfWarIntelFromCurrentState();
      },
    });
  } catch (err) {
    logError('gameDb resetGameForNewMatch: failed after map load', err);
    if (previousMapId && previousMapId !== mapId) {
      try {
        ensureGameMapLoaded(previousMapId);
      } catch (restoreErr) {
        logError('gameDb resetGameForNewMatch: restore failed', restoreErr);
      }
    }
    throw err;
  }
  deps.saveDatabase();
}
