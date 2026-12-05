/**
 * Stored broadcasts.
 *
 * Purpose: A second broadcast for one step replaces the first, and a reader gets one seat's newest rows, oldest first. A new match empties the table, and opening an older file creates it.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/commanderPropagandaStore.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary directory is removed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS } from '../../shared/seatIds';
import { resetGameForNewMatch } from '../gameDb';
import { withSeatedTempGameDb } from '../testSupport/withSeatedTempGameDb';
import { gameDbOps } from './dbConnection';
import { ensureCommanderPropagandaTable } from './commanderPropagandaTable';
import { listRecentCommanderPropaganda, upsertCommanderPropaganda, type CommanderPropagandaRow } from './commanderPropagandaStore';

const [FIRST_AI, SECOND_AI] = AI_SEAT_IDS;

/**
 * Builds a world-map row for one turn.
 *
 * Purpose: Keeps each case to the fields it is about.
 * When to use: The cases below.
 * Expected outcome: A strategic row with no battle id and beat 0.
 * Exceptions: None.
 */
function row(seatId: string, turnNumber: number, body: string): CommanderPropagandaRow {
  return { seatId, scope: 'strategic', turnNumber, battleId: '', beatNumber: 0, body };
}

test('two upserts for the same step keep one row with the newer body', () => {
  withSeatedTempGameDb('aw-propaganda-upsert-', {}, () => {
    upsertCommanderPropaganda(gameDbOps, row(FIRST_AI, 2, 'old'));
    upsertCommanderPropaganda(gameDbOps, row(FIRST_AI, 2, 'new'));
    const rows = listRecentCommanderPropaganda(gameDbOps, { seatId: FIRST_AI, limit: 3 });
    assert.deepEqual(rows.map((entry) => entry.body), ['new']);
  });
});

test('five rows list the newest three, oldest first, and another seat is not listed', () => {
  withSeatedTempGameDb('aw-propaganda-recent-', {}, () => {
    for (let turn = 1; turn <= 5; turn += 1) upsertCommanderPropaganda(gameDbOps, row(FIRST_AI, turn, `t${turn}`));
    upsertCommanderPropaganda(gameDbOps, row(SECOND_AI, 1, 'other'));
    const rows = listRecentCommanderPropaganda(gameDbOps, { seatId: FIRST_AI, limit: 3 });
    assert.deepEqual(rows.map((entry) => entry.body), ['t3', 't4', 't5']);
    assert.deepEqual(rows.map((entry) => entry.turnNumber), [3, 4, 5]);
  });
});

test('a battle row keeps its battle id and beat number', () => {
  withSeatedTempGameDb('aw-propaganda-battle-', {}, () => {
    upsertCommanderPropaganda(gameDbOps, { seatId: FIRST_AI, scope: 'tactical', turnNumber: 4, battleId: 'b1', beatNumber: 2, body: 'beat' });
    const [entry] = listRecentCommanderPropaganda(gameDbOps, { seatId: FIRST_AI, limit: 3 });
    assert.equal(entry?.scope, 'tactical');
    assert.equal(entry?.battleId, 'b1');
    assert.equal(entry?.beatNumber, 2);
  });
});

test('a new match clears the table, and opening creates it again', () => {
  withSeatedTempGameDb('aw-propaganda-reset-', {}, () => {
    upsertCommanderPropaganda(gameDbOps, row(FIRST_AI, 2, 'last match'));
    resetGameForNewMatch();
    assert.equal(gameDbOps.getOne<{ n: number }>('SELECT COUNT(*) AS n FROM commander_propaganda')?.n, 0);
    gameDbOps.run('DROP TABLE commander_propaganda');
    ensureCommanderPropagandaTable((sql) => gameDbOps.run(sql));
    upsertCommanderPropaganda(gameDbOps, row(FIRST_AI, 1, 'after reopen'));
    assert.deepEqual(listRecentCommanderPropaganda(gameDbOps, { seatId: FIRST_AI, limit: 3 }).map((entry) => entry.body), ['after reopen']);
  });
});
