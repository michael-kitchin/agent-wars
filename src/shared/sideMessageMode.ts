/**
 * Who may exchange messages in a match, as one pure rule.
 *
 * Purpose: The player can always message the AI commanders while the match has a human seat that is still in it. Messages between
 *   two AI commanders follow the AI-to-AI messages option. The main process and the chat panel ask this one rule, so they agree.
 * When to use: From `src/main/sideMessages/sideMessageModeGate.ts`, which reads the match, and from the chat panel's visibility.
 * Expected outcome: A mode, an answer for one pair of seats, or whether the chat panel has anything to offer.
 * Exceptions: None. This module reads no match and logs nothing.
 */

/**
 * Which messages the match allows.
 *
 * Purpose: Names the three situations the rest of the code branches on.
 * When to use: The result of `sideMessageModeFor`.
 * Expected outcome: `all` means every pair of seats may exchange messages. `human_only` means only pairs that include the human.
 *   `off` means nobody does.
 * Exceptions: None.
 */
export type SideMessageMode = 'all' | 'human_only' | 'off';

/**
 * Picks the mode from three facts about the match.
 *
 * Purpose: Keeps the order of the rules in one place.
 * When to use: With the env flag, the stored AI-to-AI option, and whether a human seat is still in the match.
 * Expected outcome: `off` when the env flag is set. Otherwise `all` when AI-to-AI messages are on. Otherwise `human_only` when
 *   a human seat is active, and `off` when none is.
 * Exceptions: None.
 */
export function sideMessageModeFor(input: {
  readonly talkDisabledByEnv: boolean;
  readonly aiToAiMessages: boolean;
  readonly humanSeatActive: boolean;
}): SideMessageMode {
  if (input.talkDisabledByEnv) return 'off';
  if (input.aiToAiMessages) return 'all';
  return input.humanSeatActive ? 'human_only' : 'off';
}

/**
 * Tells whether two seats may exchange messages.
 *
 * Purpose: Every prompt, talk round, and stored message asks about a pair.
 * When to use: With the current mode and the active human seat id, or null when there is none.
 * Expected outcome: False for the same seat twice and in `off`. True in `all`. In `human_only`, true only when one of the two
 *   seats is the active human.
 * Exceptions: None.
 */
export function seatsMayExchangeMessages(input: {
  readonly mode: SideMessageMode;
  readonly firstSeatId: string;
  readonly secondSeatId: string;
  readonly activeHumanSeatId: string | null;
}): boolean {
  if (input.firstSeatId === input.secondSeatId || input.mode === 'off') return false;
  if (input.mode === 'all') return true;
  const human = input.activeHumanSeatId;
  return human !== null && (input.firstSeatId === human || input.secondSeatId === human);
}

/**
 * Tells whether the chat panel has anything to offer.
 *
 * Purpose: The panel shows when the player can write, or when AI commanders write to each other and an observer can read.
 * When to use: From the chat panel's visibility rule.
 * Expected outcome: True when AI-to-AI messages are on or a human seat is active. False when neither holds.
 * Exceptions: None.
 */
export function chatMessagingAvailable(input: { readonly aiToAiMessages: boolean; readonly humanSeatActive: boolean }): boolean {
  return input.aiToAiMessages || input.humanSeatActive;
}
