/**
 * Limits and cleaning for a commander's propaganda broadcast.
 *
 * Purpose: The reply parser, the prompts, and the screen share one limit, one icon, and one cleaner.
 * When to use: Parsing an orders reply, building the Broadcasts section, and drawing a broadcast line.
 * Expected outcome: Plain constants and one pure function. This module does not read the database.
 * Exceptions: None. This module does not import the main-process logger.
 */

import { cleanSideMessageText } from './sideMessages';

/**
 * The longest stored broadcast, in characters.
 *
 * Purpose: A broadcast stays one short line.
 * When to use: `cleanPropagandaText` and the reply-contract paragraph.
 * Expected outcome: 280.
 * Exceptions: None.
 */
export const PROPAGANDA_MAX_CHARS = 280;

/**
 * How many of a commander's broadcasts a prompt shows.
 *
 * Purpose: A commander sees its own and each rival's recent broadcasts, and no older ones.
 * When to use: Reading broadcasts for a prompt.
 * Expected outcome: 3.
 * Exceptions: None.
 */
export const PROPAGANDA_PROMPT_LINES = 3;

/**
 * The megaphone that starts a broadcast line on screen.
 *
 * Purpose: Marks a broadcast apart from a message or a strategy. Written as an escape so no editor can corrupt the file.
 * When to use: The popup and the Reports entry.
 * Expected outcome: U+1F4E3.
 * Exceptions: None.
 */
export const PROPAGANDA_ICON = '\u{1F4E3}';

/**
 * Cleans one raw broadcast.
 *
 * Purpose: A broadcast is one line, free of control and invisible characters, and at most `PROPAGANDA_MAX_CHARS` long.
 * When to use: Parsing the `propaganda` field of an orders reply.
 * Expected outcome: Empty for a non-string. Otherwise the `cleanSideMessageText` result.
 * Exceptions: None.
 */
export function cleanPropagandaText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return cleanSideMessageText(raw, PROPAGANDA_MAX_CHARS);
}
