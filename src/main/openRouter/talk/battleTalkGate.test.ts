/**
 * Battle talk follows who is fighting.
 *
 * Purpose: With AI-to-AI messages off, the talk stage applies to a battle only when the player is one of its two parties.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/battleTalkGate.test.js`.
 * Expected outcome: The case below.
 * Exceptions: None. The open battle and the env flag are restored.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID, type OwnerId } from '../../../shared/seatIds';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';
import { gameDbOps } from '../../gameDb/dbConnection';
import { upsertGameConfigValue } from '../../gameDb/gameConfigRows';
import { setActiveTacticalBattleSnapshotRef } from '../../tacticalBattle/activeTacticalBattleRef';
import { withFourSideMatch } from '../../testSupport/withFourSideMatch';
import { isBattleTalkEnabled } from './battleTalkGate';

/**
 * Builds the part of a battle snapshot the gate reads.
 *
 * Purpose: The gate looks only at the two parties.
 * When to use: Each battle in this file.
 * Expected outcome: A snapshot with those two parties.
 * Exceptions: None.
 */
function battleBetween(lead: OwnerId, opposing: OwnerId): TacticalBattleSnapshot {
  return { battleId: 'b-gate', leadPartyId: lead, opposingPartyId: opposing, tacticalTurnNumber: 1 } as TacticalBattleSnapshot;
}

test('in human-only mode, battle talk is on only when the human is fighting', () => {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  delete process.env.AGENT_WARS_DISABLE_TALK;
  try {
    withFourSideMatch('aw-battle-talk-gate-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      try {
        setActiveTacticalBattleSnapshotRef(battleBetween(HUMAN_SEAT_ID, AI_SEAT_IDS[0]));
        assert.equal(isBattleTalkEnabled(), true);
        setActiveTacticalBattleSnapshotRef(battleBetween(AI_SEAT_IDS[0], AI_SEAT_IDS[1]));
        assert.equal(isBattleTalkEnabled(), false);
        upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
        assert.equal(isBattleTalkEnabled(), true);
      } finally {
        setActiveTacticalBattleSnapshotRef(null);
      }
    });
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
});
