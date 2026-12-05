/**
 * The agreement limits of the diplomacy situation text.
 *
 * Purpose: A commander sees what it may still record, and what its last reply asked for that was not recorded.
 * When to use: The end of the Your agreements section of a strategic diplomacy prompt.
 * Expected outcome: Markdown under level-three headings. This module only formats.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import type { SideAgreementLimitNote, SideAgreementNotRecorded } from '../../gameDb/sideAgreementLimitNotes';
import { buildPromptTableLines } from '../../promptTableHelpers';
import type { SideAgreementLimitRow } from '../../sideAgreements/sideAgreementLimitRows';
import { SIDE_AGREEMENT_MAX_OPEN_PER_SIDE } from '../../../shared/sideAgreements';
import { SIDE_AGREEMENT_LIMITS_TITLE, SIDE_AGREEMENT_NOT_RECORDED_TITLE } from '../promptSpec/diplomacyRuleText';

/**
 * One other side as the limits text names it.
 *
 * Purpose: The text uses the names and codes of the Sides table.
 * When to use: `formatSideAgreementLimits`.
 * Expected outcome: The seat, its label, and its code.
 * Exceptions: None.
 */
export interface SideAgreementLimitSide {
  /**
   * The seat.
   *
   * Contract: A side still in the match, other than the commander.
   * When to use: Matching partners and dropped entries.
   * Expected outcome: The seat id.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * The side's name.
   *
   * Contract: The label of the Sides table.
   * When to use: Naming the side.
   * Expected outcome: The name.
   * Exceptions: None.
   */
  readonly label: string;
  /**
   * The side's code.
   *
   * Contract: The code of the Sides table.
   * When to use: Naming the side the way a reply does.
   * Expected outcome: The code.
   * Exceptions: None.
   */
  readonly code: string;
}

/**
 * Words one entry that was not recorded.
 *
 * Purpose: The commander learns which agreement is missing and why.
 * When to use: The list under the not-recorded heading.
 * Expected outcome: One bullet. A kind the match cannot use is not named.
 * Exceptions: None.
 */
function notRecordedBullet(turnNumber: number, entry: SideAgreementNotRecorded, side: SideAgreementLimitSide): string {
  const named = `${side.label} (${side.code})`;
  if (entry.cause === 'kind_unavailable') {
    return `- Turn ${turnNumber}: an agreement with ${named} was not recorded, because its kind cannot be used in this match.`;
  }
  const sides = entry.cap === 1 ? '1 side' : `${entry.cap} sides`;
  return `- Turn ${turnNumber}: ${entry.kind} with ${named} was not recorded. You may hold ${entry.kind} with at most ${sides} at one time.`;
}

/**
 * Words the kinds that have no room left.
 *
 * Purpose: The commander is told which kinds are at their limit and how to make one with another side.
 * When to use: `formatSideAgreementLimits`, when a row may add no more sides.
 * Expected outcome: The line `At their limit now:` and one bullet per kind, in the order given.
 * Exceptions: None.
 */
function atLimitParagraph(kinds: readonly string[]): string {
  const lines = kinds.map(
    (kind) => `- ${kind}: you hold it with as many sides as allowed. To make it with another side, end one you hold in the same reply.`
  );
  return `At their limit now:\n${lines.join('\n')}`;
}

/**
 * Writes the limits table and what was not recorded.
 *
 * Purpose: One section answers what may be recorded now.
 * When to use: With the rows of one commander and the other sides still in the match, in table order.
 * Expected outcome: The limits heading, the count of other sides, the table, the at-limit lines when a row may add no more sides, the closing paragraph, the one-agreement-per-side paragraph when a row has it, and the not-recorded list when the note has an entry about a listed side. No blank line at either end.
 * Exceptions: None.
 */
export function formatSideAgreementLimits(args: {
  readonly rows: readonly SideAgreementLimitRow[];
  readonly otherSides: readonly SideAgreementLimitSide[];
  readonly note: SideAgreementLimitNote | null;
}): string {
  const { rows, otherSides, note } = args;
  logTrace('sideAgreementLimitText formatSideAgreementLimits', { rowCount: rows.length, sideCount: otherSides.length, noted: note !== null });
  const sideById = new Map(otherSides.map((side) => [side.seatId, side]));
  const sideList = otherSides.map((side) => `${side.label} (${side.code})`).join(', ');
  const counted = otherSides.length === 1 ? '1 other side' : `${otherSides.length} other sides`;
  const table = buildPromptTableLines(
    ['Kind', 'Sides allowed at one time', 'Sides you hold it with now', 'More sides you may add'],
    rows.map((row) => {
      const partners = row.partnerSeatIds.flatMap((seatId) => sideById.get(seatId)?.code ?? []);
      return [row.kind, row.cap, partners.length > 0 ? partners.join(', ') : 'none', row.freeCount];
    })
  );
  const atLimit = rows.filter((row) => row.freeCount === 0).map((row) => row.kind);
  const blocks = [
    `### ${SIDE_AGREEMENT_LIMITS_TITLE}\nYou have ${counted} in this match: ${sideList}.`,
    table.join('\n'),
    ...(atLimit.length > 0 ? [atLimitParagraph(atLimit)] : []),
    `These are the only kinds of agreement you can record. With any one side you may hold at most ${SIDE_AGREEMENT_MAX_OPEN_PER_SIDE} proposed or active agreements of all kinds together.`,
  ];
  const onePerSide = rows.filter((row) => row.onePerSide).map((row) => row.kind);
  if (onePerSide.length > 0) {
    blocks.push(`One agreement per side applies to ${onePerSide.join(', ')}: when you record a newer one with a side, the game ends the older one.`);
  }
  const bullets = (note?.entries ?? []).flatMap((entry) => {
    const side = sideById.get(entry.counterpartSeatId);
    return side && note ? [notRecordedBullet(note.turnNumber, entry, side)] : [];
  });
  if (bullets.length > 0) blocks.push(`### ${SIDE_AGREEMENT_NOT_RECORDED_TITLE}\n${bullets.join('\n')}`);
  return blocks.join('\n\n');
}
