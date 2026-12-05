/**
 * Message cleanup when AI messages are turned off or back on.
 *
 * Purpose: Drafts the player wrote must not wait to be sent once AI messages are turned off, and messages left unread from before that must not cause consults once they are turned back on. This lives apart from the message store so the options writer can call it inside its own transaction.
 * When to use: From the transaction that turns AI messages off or back on.
 * Expected outcome: Off: no `side_messages` row has the status `staged`. Back on: no sent row is unread. Message text is never changed or deleted.
 * Exceptions: A SQLite error propagates, so the caller's transaction can roll back.
 */

import { logDebug } from '../logger';
import type { DbWriteOps } from './dbOps';

/**
 * Deletes every staged side message.
 *
 * Purpose: Removes all unsent drafts from every seat in one statement.
 * When to use: Inside the transaction that writes `ai_messages` as off.
 * Expected outcome: Staged rows are gone and sent rows remain.
 * Exceptions: Propagates a SQLite error and does not catch it.
 */
export function deleteStagedSideMessages(ops: Pick<DbWriteOps, 'run'>): void {
  logDebug('sideMessageDrafts deleteStagedSideMessages');
  ops.run(`DELETE FROM side_messages WHERE status = 'staged'`);
}

/**
 * Marks every unread sent message as seen by its recipient.
 *
 * Purpose: Messages sent before AI messages were turned off would otherwise each count as unread on the first turn after they are turned back on, and cause extra orders consults.
 * When to use: Inside the transaction that writes `ai_messages` as on when it was off.
 * Expected outcome: Every sent row has `seen_by_recipient` 1. The rows stay in their threads, without the `(new)` mark.
 * Exceptions: Propagates a SQLite error and does not catch it.
 */
export function markSentSideMessagesSeen(ops: Pick<DbWriteOps, 'run'>): void {
  logDebug('sideMessageDrafts markSentSideMessagesSeen');
  ops.run(`UPDATE side_messages SET seen_by_recipient = 1 WHERE status = 'sent' AND seen_by_recipient = 0`);
}
