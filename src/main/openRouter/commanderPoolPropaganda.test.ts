/**
 * The commander pool carries a consult's broadcast to the player's dispatch.
 *
 * Purpose: Confirms a finished consult and an unfinished one both hand their broadcast to the dispatch list.
 * When to use: `node dist/main/openRouter/commanderPoolPropaganda.test.js`.
 * Expected outcome: Throws on failure.
 * Exceptions: Skips when no regional map with three side groups is installed.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, test } from 'node:test';
import { resetActiveGameMap } from '../../shared/activeGameMap';
import { setLoadedStrategicFootprint } from '../../shared/loadedStrategicFootprint';
import { AI_SEAT_IDS } from '../../shared/seatIds';
import { HUMAN_SEAT_KIND } from '../../shared/seatRoster';
import type { NewGameSeatInput } from '../../shared/ipc/ordersTypes';
import {
  closeGameDatabaseForTests,
  getSeatRoster,
  openGameDatabaseAtPathForTests,
  resetGameForNewMatch,
} from '../gameDb';
import type { ResetGameForNewMatchOptions } from '../gameDb/resetGame';
import { listGameMaps } from '../gameMap/listGameMaps';
import { clearLoadedGameMapForTests } from '../gameMap/loadGameMap';
import { setRegionPackUserDataRootForTests } from '../gameMap/regionPackExtract';
import { clearScenarioRegionCache, installSideGroupHomes } from '../regionScenario';
import { clearTerrainClassificationCache } from '../terrainClassificationCache';
import { setActiveTerrainPackDirectory } from '../terrainMetadataPaths';
import { clearTacticalBirthCountryCache } from '../unitOrigin/tacticalBirthCountryCache';
import { clearTacticalOriginAreas } from '../unitOrigin/tacticalOriginAreas';
import { clearWeatherPackCache } from '../weather/weatherPackLoad';
import {
  readCommanderPoolSnapshot,
  resetCommanderPool,
  setCommanderConsultRunnerForTests,
  setCommanderPoolTimingForTests,
  startStrategicPlanning,
  waitForSeatsSettled,
} from './commanderPool';
import { emptyConsultOutcome } from './commanderPoolSupport';
import { resetOpenRouterModelCapabilitiesForTests } from './openRouterModelCapabilities';

const BROADCAST = 'Our rivers run free.';

/**
 * The first regional map with at least three side groups.
 *
 * Purpose: The seats need real group ids.
 * When to use: Before opening a match in this file.
 * Expected outcome: The map id and three group ids, or null when none is installed.
 * Exceptions: None.
 */
function regionalMap(): { id: string; sideGroupIds: string[] } | null {
  const map = listGameMaps().find((entry) => entry.sideGroups.length >= 3);
  if (!map) return null;
  return { id: map.id, sideGroupIds: map.sideGroups.slice(0, 3).map((group) => group.id) };
}

/**
 * One AI seat with the given model, or none.
 *
 * Purpose: The pool consults a seat only when `modelId` is set.
 * When to use: Building the three-seat roster.
 * Expected outcome: A new-game seat row.
 * Exceptions: None.
 */
function aiSeat(sideGroupId: string, modelId: string | null): NewGameSeatInput {
  return {
    kind: 'ai',
    sideGroupId,
    commander: { modelId, reasoningEffort: null, providerSort: 'throughput', doctrineChoice: 'balanced', nickname: '' },
  };
}

/**
 * Lets queued database writes finish.
 *
 * Purpose: The pool writes on a microtask so consults can start together.
 * When to use: After a start, before reading orders.
 * Expected outcome: Resolves after several turns of the microtask queue.
 * Exceptions: None.
 */
async function flushWrites(): Promise<void> {
  for (let step = 0; step < 12; step += 1) await Promise.resolve();
}

/**
 * Opens a three-seat match and closes it after the case.
 *
 * Purpose: The shared database helper returns before an async case finishes.
 * When to use: Every test in this file.
 * Expected outcome: `runCase` sees the match. The pool and the database are cleared afterward.
 * Exceptions: Propagates a case error after cleanup.
 */
async function withMatch(modelIds: readonly (string | null)[], runCase: () => Promise<void>, leadHuman = false): Promise<void> {
  const map = regionalMap();
  if (!map) throw new Error('no regional map');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-commander-pool-'));
  const options: ResetGameForNewMatchOptions = {
    gameMapId: map.id,
    fogOfWarEnabled: false,
    seats: modelIds.map((modelId, index) =>
      leadHuman && index === 0
        ? { kind: HUMAN_SEAT_KIND, sideGroupId: map.sideGroupIds[index] ?? '' }
        : aiSeat(map.sideGroupIds[index] ?? '', modelId)
    ),
  };
  fs.mkdirSync(path.join(dir, 'user-data'));
  setRegionPackUserDataRootForTests(path.join(dir, 'user-data'));
  try {
    openGameDatabaseAtPathForTests(path.join(dir, 't.sqlite'));
    resetGameForNewMatch(options);
    resetCommanderPool(getSeatRoster());
    await runCase();
  } finally {
    setCommanderConsultRunnerForTests(null);
    setCommanderPoolTimingForTests(null);
    resetCommanderPool([]);
    await flushWrites();
    resetOpenRouterModelCapabilitiesForTests();
    setRegionPackUserDataRootForTests(null);
    closeGameDatabaseForTests();
    clearTerrainClassificationCache();
    clearWeatherPackCache();
    clearTacticalBirthCountryCache();
    clearScenarioRegionCache();
    clearLoadedGameMapForTests();
    setActiveTerrainPackDirectory(null);
    setLoadedStrategicFootprint(null);
    installSideGroupHomes(null);
    clearTacticalOriginAreas();
    resetActiveGameMap();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('commander pool broadcasts', { concurrency: 1 }, () => {
  /**
   * A finished consult's broadcast reaches its dispatch.
   *
   * Purpose: The popup reads the broadcast from the dispatch.
   * When to use: After `applyConsultOutcome` changes.
   * Expected outcome: One dispatch with the broadcast.
   * Exceptions: Skips when no regional map is installed.
   */
  test('a finished consult hands its broadcast to the dispatch', async (t) => {
    if (!regionalMap()) {
      t.skip('no regional map with three side groups is extracted');
      return;
    }
    await withMatch(['model-a', null], async () => {
      setCommanderConsultRunnerForTests(async () =>
        emptyConsultOutcome({ finished: true, strategy: 'Hold.', propaganda: BROADCAST, modelId: 'model-a' })
      );
      startStrategicPlanning();
      await waitForSeatsSettled([AI_SEAT_IDS[0]], 5_000);
      const drained = readCommanderPoolSnapshot(true);
      assert.equal(drained.dispatches.length, 1);
      assert.equal(drained.dispatches[0]?.propaganda, BROADCAST);
    });
  });

  /**
   * An unfinished consult with only a broadcast still reaches the player.
   *
   * Purpose: A follow-up consult that only broadcasts must not be dropped or recorded as an absence.
   * When to use: After the unfinished branch of `applyConsultOutcome` changes.
   * Expected outcome: One dispatch with the broadcast and no absence reason.
   * Exceptions: Skips when no regional map is installed.
   */
  test('an unfinished consult with only a broadcast still pushes a dispatch', async (t) => {
    if (!regionalMap()) {
      t.skip('no regional map with three side groups is extracted');
      return;
    }
    await withMatch(['model-a', null], async () => {
      setCommanderConsultRunnerForTests(async () =>
        emptyConsultOutcome({ finished: false, strategy: null, propaganda: `  ${BROADCAST}  `, modelId: 'model-a' })
      );
      startStrategicPlanning();
      await waitForSeatsSettled([AI_SEAT_IDS[0]], 5_000);
      const snapshot = readCommanderPoolSnapshot(true);
      assert.equal(snapshot.dispatches.length, 1);
      assert.equal(snapshot.dispatches[0]?.propaganda, BROADCAST);
      assert.equal(snapshot.dispatches[0]?.strategy, null);
      assert.equal(snapshot.statuses[0]?.absenceReason ?? null, null);
    });
  });
});
