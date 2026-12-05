/**
 * The side sections of an orders prompt: Broadcasts, then Messages or Side Records.
 *
 * Purpose: The orders consult shows what other commanders broadcast before what they wrote to this commander.
 * When to use: `requestOrdersFlow`, once per orders consult.
 * Expected outcome: One block with the same shape as the Messages block alone.
 * Exceptions: Propagates a SQLite error from the message tables.
 */

import { logTrace } from '../../logger';
import type { AiSeatId } from '../../../shared/seatIds';
import { getActiveTacticalBattleSnapshotRef } from '../../tacticalBattle/activeTacticalBattleRef';
import { topLevelHeading } from '../promptSpec/sectionHeadings';
import { SECTION_TITLE_BROADCASTS } from '../promptSpec/sideSectionHeadings';
import { buildOrdersMessagesBlock, type OrdersMessagesBlock } from './ordersMessagesBlock';
import { readPropagandaSectionText } from './propagandaSection';

/**
 * Builds the Broadcasts section and the Messages or Side Records section for one orders consult.
 *
 * Purpose: Broadcasts sit directly before the messages section at the same heading level.
 * When to use: Before `buildConsultPromptParts`, in place of `buildOrdersMessagesBlock`. It takes the same arguments.
 * Expected outcome: The Broadcasts section, then the messages block text, joined by one blank line with null parts skipped. Null text when both are null. `shownMessageIds` are those of the messages block.
 * Exceptions: Propagates a SQLite error from the message tables.
 */
export function buildOrdersSideSections(args: {
  readonly seatId: AiSeatId;
  readonly inBattle: boolean;
  readonly includeAgreements: boolean;
}): OrdersMessagesBlock {
  const headingLevel = topLevelHeading(SECTION_TITLE_BROADCASTS).indexOf(' ');
  const broadcasts = readPropagandaSectionText({
    seatId: args.seatId,
    battle: args.inBattle ? getActiveTacticalBattleSnapshotRef() : null,
    headingLevel,
  });
  const messages = buildOrdersMessagesBlock(args);
  const parts = [broadcasts, messages.text].filter((part): part is string => part !== null);
  logTrace('ordersSideSections buildOrdersSideSections', {
    seatId: args.seatId,
    hasBroadcasts: broadcasts !== null,
    hasMessagesText: messages.text !== null,
  });
  return { text: parts.length === 0 ? null : parts.join('\n\n'), shownMessageIds: messages.shownMessageIds };
}
