/**
 * Full-detail recording of one resolution.
 *
 * Purpose: Proves the state before the work and the draws are stored in order, that nothing changes with the flag off, and that no machine-local value leaks.
 * When to use: `npm run build:main`, then `node dist/main/recorder/resolutionDetailRecording.test.js`.
 * Expected outcome: Input then draws at the given step, nothing for a failed or throwing run, and a stored read of the state from before the work.
 * Exceptions: None. The temporary matches are closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strategicStep } from '../../shared/matchRecording';
import { getGameState, resetGameForNewMatch, setAiPendingOrders } from '../gameDb';
import { gameDbOps } from '../gameDb/dbConnection';
import { upsertGameConfigValue } from '../gameDb/gameConfigRows';
import { MACHINE_LOCAL_CONFIG_KEYS } from '../gameDb/machineLocalConfigKeys';
import { handleGameReady, type ReadyResultMinimal } from '../gameIpcHandlers';
import { clearDeferredPlaybackConsultPending } from '../ipc/deferredResolutionPlaybackConsult';
import { forgetTurnOwnershipForTests } from '../matchStatistics/turnDifferences';
import { createSeededRng } from '../seededRng';
import { largestHomeRegions } from '../testSupport/scenarioFixtures';
import { withEnvValue } from '../testSupport/withEnvValue';
import { withSeatedTempGameDb, withSeatedTempGameDbAsync } from '../testSupport/withSeatedTempGameDb';
import { listMatchRecords } from './matchRecordStore';
import { recordStepBoundary } from './matchRecorder';
import { runWithResolutionDetail } from './resolutionDetailRecording';

/**
 * Match options with one human seat and two AI seats.
 *
 * Purpose: Every case needs a seated match with a few units.
 * When to use: `withSeatedTempGameDb`.
 * Expected outcome: Three seats, the first human.
 * Exceptions: None.
 */
function matchOptions(): Parameters<typeof withSeatedTempGameDb>[1] {
  const regions = largestHomeRegions(3);
  return {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
    ],
  };
}

/**
 * The events a case wrote, in order, reduced to what the cases compare.
 *
 * Purpose: Keeps assertions short.
 * When to use: After a wrapped call.
 * Expected outcome: Type, step, and payload of each full-detail event.
 * Exceptions: None.
 */
function detailEvents(): { type: string; stepKey: string; payload: Record<string, unknown> }[] {
  return listMatchRecords(gameDbOps)
    .filter((row) => ['resolution_input', 'random_draws'].includes(row.recordType))
    .map((row) => ({ type: row.recordType, stepKey: row.stepKey, payload: row.payload as Record<string, unknown> }));
}

/**
 * Runs a small wrapped piece of work that changes a table and draws twice.
 *
 * Purpose: The same work is used with the flag on and off.
 * When to use: Inside a seated match.
 * Expected outcome: Returns the two draws.
 * Exceptions: None.
 */
function drawingWork(): number[] {
  gameDbOps.run("UPDATE game_config SET value = 'after' WHERE key = 'detail_probe'");
  const next = createSeededRng(9, { purpose: 'doctrine' });
  return [next(), next()];
}

test('full detail writes the input then the draws, and the input holds the state from before the work', () => {
  forgetTurnOwnershipForTests();
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-detail-on-', matchOptions(), () => {
      upsertGameConfigValue(gameDbOps, 'detail_probe', 'before');
      const step = strategicStep(4);
      const result = runWithResolutionDetail({
        kind: 'strategicTurn',
        step,
        succeeded: () => true,
        work: drawingWork,
      });
      const events = detailEvents();
      assert.deepEqual(events.map((e) => [e.type, e.stepKey]), [['resolution_input', 's4'], ['random_draws', 's4']]);
      const tables = events[0]!.payload.tables as Record<string, { columns: string[]; rows: unknown[][] }>;
      const probe = tables.game_config!.rows.find((row) => row[0] === 'detail_probe');
      assert.equal(probe?.[1], 'before');
      for (const name of ['turn_notes_history', 'side_messages', 'commander_propaganda']) assert.ok(tables[name]);
      assert.deepEqual(events[0]!.payload.strategicPreviousHexes, []);
      assert.equal(events[0]!.payload.kind, 'strategicTurn');
      const draws = events[1]!.payload.draws as [number, number][];
      assert.deepEqual(draws.map(([, value]) => value), result);
    });
  });
});

test('with the flag off nothing is written and the result is the same', () => {
  forgetTurnOwnershipForTests();
  withSeatedTempGameDb('aw-detail-off-', matchOptions(), () => {
    const before = listMatchRecords(gameDbOps).length;
    const result = runWithResolutionDetail({ kind: 'strategicTurn', step: strategicStep(1), succeeded: () => true, work: drawingWork });
    assert.deepEqual(result, drawingWork());
    assert.equal(listMatchRecords(gameDbOps).length, before);
  });
});

test('a failed or throwing run writes nothing, and a nested run writes nothing of its own', () => {
  forgetTurnOwnershipForTests();
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-detail-fail-', matchOptions(), () => {
      runWithResolutionDetail({ kind: 'strategicTurn', step: strategicStep(1), succeeded: () => false, work: drawingWork });
      assert.throws(
        () =>
          runWithResolutionDetail({
            kind: 'strategicTurn',
            step: strategicStep(1),
            succeeded: () => true,
            work: () => {
              throw new Error('boom');
            },
          }),
        /boom/
      );
      assert.equal(detailEvents().length, 0);
      runWithResolutionDetail({
        kind: 'strategicTurn',
        step: strategicStep(2),
        succeeded: () => true,
        work: () =>
          runWithResolutionDetail({ kind: 'meleeDecision', step: strategicStep(2), succeeded: () => true, work: drawingWork }),
      });
      assert.deepEqual(detailEvents().map((e) => e.payload.kind), ['strategicTurn', 'strategicTurn']);
      assert.equal((detailEvents()[1]!.payload.draws as unknown[]).length, 2);
    });
  });
});

test('no machine-local value reaches a full-detail payload', () => {
  forgetTurnOwnershipForTests();
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-detail-secret-', matchOptions(), () => {
      // Test value. Not a credential.
      const sentinel = 'SENTINEL-KEY-12345';
      for (const key of MACHINE_LOCAL_CONFIG_KEYS) upsertGameConfigValue(gameDbOps, key, sentinel);
      runWithResolutionDetail({ kind: 'strategicTurn', step: strategicStep(1), succeeded: () => true, work: () => 1 });
      assert.equal(detailEvents().length, 2);
      assert.equal(JSON.stringify(detailEvents()).includes(sentinel), false);
    });
  });
});

test('Ready records the gathering input and the turn input before the committed orders', async () => {
  forgetTurnOwnershipForTests();
  await withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () =>
    withSeatedTempGameDbAsync('aw-detail-ready-', matchOptions(), async () => {
      recordStepBoundary(strategicStep(1), 'test');
      setAiPendingOrders('opponent', {
        movementOrders: [],
        rangedOrders: [],
        airStrikeOrders: [],
        ferryOrders: [],
        embarkOrders: [],
        missileLaunchOrders: [],
      });
      const state = getGameState();
      const deps = {
        getGameState: () => state,
        getGameStateForPlayer: () => state,
        getSelectedModel: () => 'test-model',
        hasKey: () => false,
        getToolNamesForEnabledGroups: () => ['planning'],
        defaultGroupIds: ['planning'],
        appVersion: 'test',
        requestOrders: async () => ({ success: false as const, error: 'not called' }),
        ready: (): ReadyResultMinimal & { success: boolean } => {
          createSeededRng(3)();
          gameDbOps.run('UPDATE turn_state SET turn_number = turn_number + 1 WHERE id = 1');
          return { success: true, aiOrderCount: 0 };
        },
      };
      try {
        const result = await handleGameReady({ enabledToolGroups: ['planning'] }, deps as never);
        assert.equal(result.success, true);
      } finally {
        clearDeferredPlaybackConsultPending();
      }
      const records = listMatchRecords(gameDbOps);
      const committedAt = records.findIndex((row) => row.recordType === 'orders_committed');
      const detail = records.filter((row) => ['resolution_input', 'random_draws'].includes(row.recordType));
      assert.deepEqual(
        detail.map((row) => (row.payload as { kind: string }).kind + ':' + row.recordType),
        ['strategicTurn:resolution_input', 'strategicTurn:random_draws', 'orderGathering:resolution_input']
      );
      for (const row of detail) assert.ok(records.indexOf(row) < committedAt || committedAt < 0);
      const pendingRows = (row: (typeof detail)[number]): number =>
        ((row.payload as { tables: Record<string, { rows: unknown[] }> }).tables.ai_pending_orders?.rows ?? []).length;
      const byKind = new Map(detail.filter((row) => row.recordType === 'resolution_input').map((row) => [(row.payload as { kind: string }).kind, row]));
      assert.ok(pendingRows(byKind.get('orderGathering')!) > 0);
      assert.equal(pendingRows(byKind.get('strategicTurn')!), 0);
    })
  );
});

test('a new match writes draws and no input, and the draws survive the reset', () => {
  forgetTurnOwnershipForTests();
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-detail-newgame-', matchOptions(), () => {
      const regions = largestHomeRegions(3);
      const random = { modelId: null, reasoningEffort: null, providerSort: 'throughput', doctrineChoice: 'random', nickname: '' } as const;
      runWithResolutionDetail({
        kind: 'newGame',
        step: strategicStep(1),
        succeeded: () => true,
        work: () =>
          resetGameForNewMatch({
            gameMapId: 'global',
            seats: [
              { kind: 'human', homeRegion: regions[0] },
              { kind: 'ai', homeRegion: regions[1], commander: random as never },
              { kind: 'ai', homeRegion: regions[2] },
            ],
          }),
      });
      const events = detailEvents();
      assert.deepEqual(events.map((e) => e.type), ['random_draws']);
      const purposes = (events[0]!.payload.streams as { purpose: string }[]).map((stream) => stream.purpose);
      assert.ok(purposes.includes('gameSeed'));
      assert.ok(purposes.includes('doctrine'));
    });
  });
});

test('agreement limits write nothing without a draw, and one row with the seat when there is one', () => {
  forgetTurnOwnershipForTests();
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-detail-agreements-', matchOptions(), () => {
      const step = strategicStep(2);
      runWithResolutionDetail({ kind: 'agreementLimits', step, seatId: 'opponent', succeeded: () => true, work: () => 1 });
      assert.equal(detailEvents().length, 0);
      runWithResolutionDetail({
        kind: 'agreementLimits',
        step,
        seatId: 'opponent',
        succeeded: () => true,
        work: () => createSeededRng(4, { purpose: 'agreementLimits' })(),
      });
      const events = detailEvents();
      assert.deepEqual(events.map((e) => [e.type, e.payload.seatId, e.payload.kind]), [['random_draws', 'opponent', 'agreementLimits']]);
    });
  });
});
