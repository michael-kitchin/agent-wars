/**
 * The stored choice for whether sides may message each other and make agreements.
 *
 * Purpose: The new-game checkbox, the Game Options checkbox, and the stored match setting share one parser.
 * When to use: Starting a match, and reading `ai_messages` back.
 * Expected outcome: Helpers do not read the database. Callers pass the value they already have.
 * Exceptions: None. This module does not import the main-process logger.
 */

/**
 * `game_config` key for the AI-to-AI messages checkbox.
 *
 * Purpose: A match remembers whether AI commanders may message each other and make agreements. The player's own messages do not depend on it.
 * When to use: Writing the row at match start or from Game Options, and reading it back.
 * Expected outcome: The string `ai_messages`.
 * Exceptions: None.
 */
export const AI_MESSAGES_CONFIG_KEY = 'ai_messages';

/**
 * Choice stored when a new game does not name one.
 *
 * Purpose: A fresh match lets sides talk.
 * When to use: `aiMessagesForRequest` and the new-game checkbox.
 * Expected outcome: `true`.
 * Exceptions: None.
 */
export const DEFAULT_AI_MESSAGES = true;

/**
 * Choice used when a saved match has no row, or an unreadable one.
 *
 * Purpose: An older save keeps the talk it had before the option existed.
 * When to use: `aiMessagesFromStored`, and readers that have no database.
 * Expected outcome: `true`.
 * Exceptions: None.
 */
export const STORED_AI_MESSAGES_WHEN_MISSING = true;

/**
 * The choice to store when a match starts.
 *
 * Purpose: A boolean is stored as itself. Anything else stores on.
 * When to use: `resetGameForNewMatch` with the start payload.
 * Expected outcome: `false` only when the payload is the boolean `false`.
 * Exceptions: None.
 */
export function aiMessagesForRequest(value: unknown): boolean {
  return typeof value === 'boolean' ? value : DEFAULT_AI_MESSAGES;
}

/**
 * The choice stored in `game_config`.
 *
 * Purpose: `'1'` is on and `'0'` is off. Anything else, including a missing row, is on.
 * When to use: After reading the `ai_messages` row.
 * Expected outcome: `false` only for the string `'0'`.
 * Exceptions: None.
 */
export function aiMessagesFromStored(value: unknown): boolean {
  if (value === '1') return true;
  if (value === '0') return false;
  return STORED_AI_MESSAGES_WHEN_MISSING;
}

/**
 * Tooltip for an agreement dropdown while AI-to-AI messages is unchecked.
 *
 * Purpose: Tells the player why the dropdowns are locked and what unlocks them.
 * When to use: `syncAgreementSelectsWithAiMessages`, while the AI-to-AI messages box is unchecked.
 * Expected outcome: The fixed sentence.
 * Exceptions: None.
 */
export const AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP = 'Agreements need AI-to-AI messages. Check AI-to-AI messages to use them.';

/**
 * Whether the agreement dropdowns are locked.
 *
 * Purpose: Agreements exist only while AI commanders may message each other, and a read-only dialog locks every control.
 * When to use: `syncAgreementSelectsWithAiMessages`.
 * Expected outcome: True when the dialog is not editable or AI-to-AI messages is off.
 * Exceptions: None.
 */
export function agreementSelectsDisabled(args: { readonly editable: boolean; readonly aiMessages: boolean }): boolean {
  return !args.editable || !args.aiMessages;
}
