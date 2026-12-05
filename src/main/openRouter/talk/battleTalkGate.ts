/**
 * Tells whether the talk stage applies to the battle being fought.
 *
 * Purpose: A battle's exit-battle bullet and truce text exist only for commanders who can talk to each other. With AI-to-AI messages off, only a battle that includes the player has anyone to talk to.
 * When to use: From the tactical coaching builder, for the battle's truce and exit bullets.
 * Expected outcome: True when messages are allowed between all sides, or when the active human is one of the two parties of the open battle. False when nobody can exchange messages, or when the battle is between two AI commanders and AI-to-AI messages are off.
 * Exceptions: None.
 */

import { getActiveTacticalBattleSnapshotRef } from '../../tacticalBattle/activeTacticalBattleRef';
import { logTrace } from '../../logger';
import { tryReadActiveHumanSeatId, readSideMessageMode } from '../../sideMessages/sideMessageModeGate';

/**
 * Reads the mode and the open battle, and answers for talk in that battle.
 *
 * Purpose: See the file comment.
 * When to use: When building the tactical prompt.
 * Expected outcome: See the file comment.
 * Exceptions: None.
 */
export function isBattleTalkEnabled(): boolean {
  const mode = readSideMessageMode();
  if (mode === 'all') return true;
  if (mode === 'off') return false;
  const battle = getActiveTacticalBattleSnapshotRef();
  const human = tryReadActiveHumanSeatId();
  const enabled = battle !== null && human !== null && (battle.leadPartyId === human || battle.opposingPartyId === human);
  logTrace('battleTalkGate isBattleTalkEnabled', { mode, enabled });
  return enabled;
}
