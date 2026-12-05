/**
 * The one switch for whether sides may talk, message, and make agreements.
 *
 * Purpose: The stored AI-to-AI messages choice and the `AGENT_WARS_DISABLE_TALK` env flag decide in one place, so every AI-to-AI message and agreement path agrees. The player's own messages, and the AI commanders' replies to the player, are decided by `sideMessageModeGate.ts`.
 * When to use: Before opening a diplomacy round, staging or sending a message, counting unread messages, persisting a round, and building any prompt text about messages or agreements.
 * Expected outcome: A boolean that is false when the env flag is set or the match stores the choice as off.
 * Exceptions: None. A failed read logs and counts as on.
 */

import { logError, logTrace } from '../logger';
import { isEnvFlagEnabled } from '../envFlag';
import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { readAiMessagesEnabled } from '../gameDb/gameConfigKv';
import { STORED_AI_MESSAGES_WHEN_MISSING } from '../../shared/aiMessagesSetting';

/**
 * Whether AI-to-AI messages are on for this process and match.
 *
 * Purpose: The env flag wins and turns AI-to-AI messages off for the process. Otherwise the match's stored `ai_messages` row decides, and a missing row reads as on.
 * When to use: Every main-process behavior that depends on the option. Do not read the row directly for behavior.
 * Expected outcome: False when `AGENT_WARS_DISABLE_TALK` is set, or the stored row is `'0'`. True otherwise, including with no database open.
 * Exceptions: None. A read error logs and returns the when-missing value.
 */
export function areAiMessagesEnabled(): boolean {
  const envDisabled = isEnvFlagEnabled('AGENT_WARS_DISABLE_TALK');
  if (envDisabled) {
    logTrace('aiMessagesGate areAiMessagesEnabled', { enabled: false, envDisabled });
    return false;
  }
  let enabled = STORED_AI_MESSAGES_WHEN_MISSING;
  if (hasDbHandle()) {
    try {
      enabled = readAiMessagesEnabled(gameDbOps);
    } catch (err) {
      logError('aiMessagesGate areAiMessagesEnabled: read failed', err);
    }
  }
  logTrace('aiMessagesGate areAiMessagesEnabled', { enabled, envDisabled });
  return enabled;
}
