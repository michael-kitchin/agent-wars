/**
 * Reads the open match and answers who may exchange messages.
 *
 * Purpose: The player's messages follow only the talk env flag and whether the human seat is still in the match. Messages between
 *   two AI commanders also follow the stored AI-to-AI messages option. This is the one main-process reader of that combination.
 * When to use: From the talk round, the prompt builders, the stored-message writers, and the human message handlers.
 * Expected outcome: The current mode, the active human seat id, or an answer for one pair of seats. With no database open the mode is `all`.
 * Exceptions: None. A roster that cannot be read counts as having no human seat, and the failure is logged.
 */

import { isEnvFlagEnabled } from '../envFlag';
import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { readSeatRoster } from '../gameDb/seatRosterStore';
import { logError, logTrace } from '../logger';
import { activeHumanSeatId } from '../../shared/observeModeControls';
import { seatsMayExchangeMessages, sideMessageModeFor, type SideMessageMode } from '../../shared/sideMessageMode';
import { areAiMessagesEnabled } from './aiMessagesGate';

/**
 * Tells whether the player's own messaging is allowed.
 *
 * Purpose: Only the talk env flag turns the player's messaging off for a whole match.
 * When to use: Before staging or sending a player message, and when building the chat snapshot.
 * Expected outcome: True unless `AGENT_WARS_DISABLE_TALK` is set.
 * Exceptions: None.
 */
export function isHumanMessagingEnabled(): boolean {
  const enabled = !isEnvFlagEnabled('AGENT_WARS_DISABLE_TALK');
  logTrace('sideMessageModeGate isHumanMessagingEnabled', { enabled });
  return enabled;
}

/**
 * Finds the human seat that is still in the match.
 *
 * Purpose: An observer, or a player who was knocked out, cannot message.
 * When to use: Wherever the mode or a pair of seats is decided.
 * Expected outcome: The seat id, or null when no database is open, no human seat exists, or the human is out.
 * Exceptions: None. A roster read failure returns null and is logged.
 */
export function readActiveHumanSeatId(): string | null {
  if (!hasDbHandle()) return null;
  try {
    const seatId = activeHumanSeatId(readSeatRoster(gameDbOps));
    logTrace('sideMessageModeGate readActiveHumanSeatId', { found: seatId !== null });
    return seatId;
  } catch (err) {
    logError('sideMessageModeGate readActiveHumanSeatId: roster unreadable', err);
    return null;
  }
}

/**
 * Reads the current mode.
 *
 * Purpose: See the file comment.
 * When to use: Wherever a prompt, a talk round, or a stored message depends on who may talk.
 * Expected outcome: `all`, `human_only`, or `off`, as `sideMessageModeFor` decides.
 * Exceptions: None.
 */
export function readSideMessageMode(): SideMessageMode {
  const mode = sideMessageModeFor({
    talkDisabledByEnv: !isHumanMessagingEnabled(),
    aiToAiMessages: areAiMessagesEnabled(),
    humanSeatActive: readActiveHumanSeatId() !== null,
  });
  logTrace('sideMessageModeGate readSideMessageMode', { mode });
  return mode;
}

/**
 * Tells whether two seats may exchange messages right now.
 *
 * Purpose: Prompts, talk rounds, and stored messages ask about one pair at a time.
 * When to use: With any two seat ids.
 * Expected outcome: False for the same seat twice and when the mode is `off`. True in `all`. In `human_only`, true only for a pair that includes the human.
 * Exceptions: None.
 */
export function mayExchangeSideMessages(firstSeatId: string, secondSeatId: string): boolean {
  return seatsMayExchangeMessages({
    mode: readSideMessageMode(),
    firstSeatId,
    secondSeatId,
    activeHumanSeatId: readActiveHumanSeatId(),
  });
}
