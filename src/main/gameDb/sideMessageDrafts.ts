/**
 * Message cleanup when AI-to-AI messages are turned back on.
 *
 * Purpose: Messages between two AI commanders that were left unread while the option was off must not cause consults once it is back on. The player's messages are never touched here, so one still waiting for its commander keeps causing a consult. This lives apart from the message store so the options writer can call it inside its own transaction.
 * When to use: From the transaction that turns AI-to-AI messages back on.
 * Expected outcome: No sent message between two AI seats is unread. Message text is never changed or deleted, and a draft is never deleted.
 * Exceptions: A SQLite error propagates, so the caller's transaction can roll back.
 */

import { logDebug } from '../logger';
import { HUMAN_SEAT_ID } from '../../shared/seatIds';
import type { DbWriteOps } from './dbOps';

/**
 * Marks every unread message between two AI seats as seen by its recipient.
 *
 * Purpose: Messages sent between commanders before AI-to-AI messages were turned off would otherwise each count as unread on the first turn after they are turned back on, and cause extra orders consults.
 * When to use: Inside the transaction that writes `ai_messages` as on when it was off.
 * Expected outcome: Every sent row that neither comes from nor goes to the human has `seen_by_recipient` 1. Rows stay in their threads, without the `(new)` mark. The player's messages are unchanged.
 * Exceptions: Propagates a SQLite error and does not catch it.
 */
export function markAiToAiSideMessagesSeen(ops: Pick<DbWriteOps, 'run'>): void {
  logDebug('sideMessageDrafts markAiToAiSideMessagesSeen');
  ops.run(
    `UPDATE side_messages SET seen_by_recipient = 1 WHERE status = 'sent' AND seen_by_recipient = 0 AND from_seat_id <> ? AND to_seat_id <> ?`,
    [HUMAN_SEAT_ID, HUMAN_SEAT_ID]
  );
}
