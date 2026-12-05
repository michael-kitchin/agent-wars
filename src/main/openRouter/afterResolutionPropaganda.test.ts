/**
 * Event-driven consults after a resolution or a battle beat carry the commander's broadcast to the player.
 *
 * Purpose: A consult started by an event, not by the planning pool's own start, still shows its broadcast in the message dialog and the Reports tab.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/afterResolutionPropaganda.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { AI_SEAT_IDS } from '../../shared/seatIds';
import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import { closeGameDatabaseForTests, dbGetAll, dbRun, getGameState, getSeatRoster, openGameDatabaseAtPathForTests, resetGameForNewMatch } from '../gameDb';
import { updateSeatCommander } from '../gameDb/seatRosterStore';
import { tacticalParentCell, tacticalUnderCorner } from '../tacticalBattle/testSupport/tacticalHexFixtures';
import {
  runEventDrivenAfterResolutionConsultation,
  runEventDrivenAfterTacticalBeatConsultation,
} from '../ipc/readyIpcResolutionMapping';
import { afterResolution } from './afterResolution';
import { readCommanderPoolSnapshot, resetCommanderPool } from './commanderPool';

const BROADCAST = 'Our mountains have never bowed to an invader.';

/**
 * Lets the pool's queued writes run.
 *
 * Purpose: A settled consult pushes its dispatch from the pool's write queue.
 * When to use: After a consult helper returns, before the pool is read.
 * Expected outcome: Queued microtasks have run.
 * Exceptions: None.
 */
async function flushWrites(): Promise<void> {
  for (let step = 0; step < 12; step += 1) await Promise.resolve();
}

/**
 * Opens a fresh match for one async case.
 *
 * Purpose: The consult helpers read the open database.
 * When to use: Each case.
 * Expected outcome: The first AI seat has a model and the pool holds the roster. The case finishes before the database closes, and the pool is emptied.
 * Exceptions: Propagates a case error after cleanup.
 */
async function withMatch(runCase: () => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-after-propaganda-'));
  openGameDatabaseAtPathForTests(path.join(dir, 't.sqlite'));
  try {
    resetGameForNewMatch();
    updateSeatCommander({ run: dbRun, getAll: dbGetAll }, AI_SEAT_IDS[0], {
      modelId: 'test-model',
      reasoningEffort: null,
      providerSort: 'throughput',
      doctrineChoice: 'balanced',
    });
    resetCommanderPool(getSeatRoster());
    await runCase();
    await flushWrites();
  } finally {
    resetCommanderPool([]);
    closeGameDatabaseForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a post-resolution consult returns the broadcast with its strategy', async () => {
  await withMatch(async () => {
    const result = await afterResolution(getGameState(), { success: true }, {
      modelId: 'test-model',
      enabledToolNames: [],
      hasKey: () => true,
      requestOrders: async () => ({ success: true, orders: [], strategy: 'hold', propaganda: BROADCAST }),
    }, AI_SEAT_IDS[0]);
    assert.equal(result.consulted, true);
    assert.equal(result.propaganda, BROADCAST);
  });
});

test('an event-driven world-map consult puts the broadcast on its pool dispatch', async () => {
  await withMatch(async () => {
    await runEventDrivenAfterResolutionConsultation({
      useEventDrivenConsultation: true,
      resolutionSuccess: true,
      aiPlanningRunEnabled: true,
      resolution: { success: true },
      modelId: 'test-model',
      enabledToolNames: [],
      hasKey: () => true,
      requestOrders: async () => ({ success: true, orders: [], strategy: 'hold', propaganda: BROADCAST }),
      timeoutMs: 5000,
      errorLogMessage: 'test: afterResolution failed',
    });
    await flushWrites();
    const dispatch = readCommanderPoolSnapshot(true).dispatches.find((row) => row.seatId === AI_SEAT_IDS[0]);
    assert.equal(dispatch?.strategy, 'hold');
    assert.equal(dispatch?.propaganda, BROADCAST);
  });
});

test('an event-driven battle consult puts the broadcast on its pool dispatch', async () => {
  await withMatch(async () => {
    const strategic = tacticalParentCell(12, 34);
    const tacticalIndex = tacticalUnderCorner(12, 34, { latEpsilon: 0.01 });
    const tacticalBattle: TacticalBattleSnapshot = {
      battleId: 'bt-propaganda',
      enclosingStrategicH3Index: strategic,
      tacticalChildH3Indexes: [tacticalIndex],
      strategicTurnNumber: 2,
      tacticalTurnNumber: 1,
      subUnits: [
        { id: 'hum-sub-1', parentUnitId: 'hum-p', player: 'human', unitType: 'infantry', h3Index: tacticalIndex, displayName: 'Hum A' },
        { id: 'opp-sub-1', parentUnitId: 'opp-p', player: AI_SEAT_IDS[0], unitType: 'armor', h3Index: tacticalIndex, displayName: 'Opp A' },
      ],
    };
    await runEventDrivenAfterTacticalBeatConsultation({
      useEventDrivenConsultation: true,
      aiPlanningRunEnabled: true,
      tacticalBattle,
      tacticalResolutionPlayback: { humanMoves: [] },
      modelId: 'test-model',
      enabledToolNames: [],
      hasKey: () => true,
      requestOrders: async () => ({ success: true, orders: [], strategy: 'push armor', propaganda: BROADCAST }),
      timeoutMs: 5000,
      errorLogMessage: 'test: afterTacticalBeatResolution failed',
    });
    await flushWrites();
    const dispatch = readCommanderPoolSnapshot(true).dispatches.find((row) => row.seatId === AI_SEAT_IDS[0]);
    assert.equal(dispatch?.strategy, 'push armor');
    assert.equal(dispatch?.propaganda, BROADCAST);
  });
});
