/**
 * Reads the `propaganda` field of a parsed orders reply.
 *
 * Purpose: A broadcast is read leniently, so a missing or malformed field never costs a commander its orders.
 * When to use: `parseOrdersResponse`, once per parsed envelope.
 * Expected outcome: The cleaned broadcast, or an empty string.
 * Exceptions: None.
 */

import { logDebug } from '../logger';
import { cleanPropagandaText } from '../../shared/commanderPropaganda';

/**
 * Reads and cleans the broadcast from one reply object.
 *
 * Purpose: Keeps the lenient rule for a missing or non-string broadcast in one place.
 * When to use: Building the parsed reply.
 * Expected outcome: The cleaned text, empty when the field is missing, blank, or not a string.
 * Exceptions: None. A non-string value is logged by type only.
 */
export function readPropagandaField(obj: Record<string, unknown>): string {
  if (obj.propaganda != null && typeof obj.propaganda !== 'string') {
    logDebug('propagandaReplyField readPropagandaField: non-string propaganda coerced to empty', {
      type: typeof obj.propaganda,
    });
  }
  return cleanPropagandaText(obj.propaganda);
}
