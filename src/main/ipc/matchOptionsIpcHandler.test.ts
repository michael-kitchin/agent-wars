/**
 * When the match options may be changed.
 *
 * Purpose: A change is allowed only while the live match is planning on the world map, so a write cannot race a turn's resolution or a battle.
 * When to use: `npm run build:main`, then `node dist/main/ipc/matchOptionsIpcHandler.test.js`.
 * Expected outcome: Each blocked state is refused without a write, a valid request is written once, and a failed write returns the fixed reason.
 * Exceptions: None. The cases use fakes and no database, except the last, which drives the registered channel on a temporary match.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MatchOptionsUpdate } from '../../shared/ipc/matchOptionsTypes';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS, SIDE_AGREEMENT_ENDED_BY_GAME_REASON } from '../../shared/sideAgreementOptions';
import { AI_SEAT_IDS } from '../../shared/seatIds';
import { gameDbOps } from '../gameDb/dbConnection';
import { getSideAgreement, insertSideAgreement } from '../gameDb/sideAgreementStore';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { handleSetMatchOptions, registerMatchOptionsIpcHandler, type MatchOptionsDeps } from './matchOptionsIpcHandler';

/**
 * A request the validator accepts at turn 5.
 *
 * Purpose: The guard cases differ only in the match state.
 * When to use: As the payload of every case.
 * Expected outcome: Accepted whenever the match state allows a change.
 * Exceptions: None.
 */
const VALID_UPDATE: MatchOptionsUpdate = {
  victoryRule: 'most_city_hexes_at_turn_limit',
  turnLimit: 30,
  aiOnlyBattles: 'none',
  aiOnlyBeatLimit: 20,
  sightCues: true,
  aiMessages: true,
  originBonusLevel: 'low',
  techBonusLevel: 'off',
  terrainBonusLevel: 'off',
  weatherBonusLevel: 'high',
  sideAgreementOptions: DEFAULT_SIDE_AGREEMENT_OPTIONS,
};

/**
 * Fake dependencies for a match planning turn 5, with the writes they receive.
 *
 * Purpose: Each case overrides only the state it is about.
 * When to use: Every case in this file.
 * Expected outcome: The deps object and the list the fake writer appends to.
 * Exceptions: None.
 */
function fakeDeps(overrides: Partial<MatchOptionsDeps> = {}): { deps: MatchOptionsDeps; writes: MatchOptionsUpdate[] } {
  const writes: MatchOptionsUpdate[] = [];
  const deps: MatchOptionsDeps = {
    matchLoaded: () => true,
    gameOver: () => false,
    phase: () => 'planning',
    readyInFlight: () => false,
    battleOpen: () => false,
    currentTurn: () => 5,
    write: (update) => {
      writes.push(update);
    },
    ...overrides,
  };
  return { deps, writes };
}

test('a valid request while planning is written once', () => {
  const { deps, writes } = fakeDeps();
  assert.deepEqual(handleSetMatchOptions(VALID_UPDATE, deps), { ok: true });
  assert.deepEqual(writes, [VALID_UPDATE]);
});

test('a turn limit equal to the current turn is written, since the match ends after that turn', () => {
  const { deps, writes } = fakeDeps({ currentTurn: () => 30 });
  assert.deepEqual(handleSetMatchOptions(VALID_UPDATE, deps), { ok: true });
  assert.deepEqual(writes, [VALID_UPDATE]);
});

test('each blocked match state is refused without a write', () => {
  const blocked: Partial<MatchOptionsDeps>[] = [
    { matchLoaded: () => false },
    { gameOver: () => true },
    { phase: () => 'resolving' },
    { readyInFlight: () => true },
    { battleOpen: () => true },
    { currentTurn: () => 31 },
  ];
  for (const overrides of blocked) {
    const { deps, writes } = fakeDeps(overrides);
    const result = handleSetMatchOptions(VALID_UPDATE, deps);
    assert.equal(result.ok, false, JSON.stringify(Object.keys(overrides)));
    if (!result.ok) assert.ok(result.reason.endsWith('.'), result.reason);
    assert.deepEqual(writes, []);
  }
});

test('a failed write returns the fixed reason', () => {
  const { deps } = fakeDeps({
    write: () => {
      throw new Error('disk full');
    },
  });
  assert.deepEqual(handleSetMatchOptions(VALID_UPDATE, deps), { ok: false, reason: 'The settings could not be saved.' });
});

test('the registered channel stores a change and ends the agreements it no longer allows', () => {
  withFourSideMatch('aw-match-options-agreements-', () => {
    const [own, second, third] = AI_SEAT_IDS;
    const [older, newer] = [second, third].map((counterpartSeatId) => insertSideAgreement(gameDbOps, {
      seatId: own, counterpartSeatId, kind: 'non_aggression', terms: 'No strikes.', zoneH3: [], againstSeatId: null,
      startTurn: 1, endTurn: 9, status: 'active', intent: 'keep', reason: 'Quiet.',
    }));
    const channels: ((event: unknown, payload: unknown) => unknown)[] = [];
    const ipcMain = { handle: (_channel: string, listener: (event: unknown, payload: unknown) => unknown) => channels.push(listener) };
    registerMatchOptionsIpcHandler(ipcMain as unknown as Parameters<typeof registerMatchOptionsIpcHandler>[0]);
    const sideAgreementOptions = { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive' as const };
    assert.deepEqual(channels[0]!(null, { ...VALID_UPDATE, sideAgreementOptions }), { ok: true });
    const ended = getSideAgreement(gameDbOps, older!.agreementId);
    assert.deepEqual([ended?.status, ended?.reason], ['ended', SIDE_AGREEMENT_ENDED_BY_GAME_REASON]);
    assert.equal(getSideAgreement(gameDbOps, newer!.agreementId)?.status, 'active');
  });
});
