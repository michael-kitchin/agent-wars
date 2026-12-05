/**
 * The situation text sent to the model for a talk call, and the pieces it shares with other prompts.
 *
 * Purpose: The user message of diplomacy is built from plain inputs. The system text is in `talkSystemText.ts`.
 * When to use: `requestTalk`, and the orders prompt, which reuses `formatSideMessageThreads`.
 * Expected outcome: Markdown. The system text has no turn facts. This module does not read the database.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import type { SideStance } from '../../../shared/sideMessages';
import type { SideAgreementKind } from '../../../shared/sideAgreements';
import type { SideAgreementView } from '../../sideAgreements/sideAgreementLedger';
import { STANDINGS_SECTION_TITLE } from '../cityHexStandingsText';
import { formatSideAgreementLines } from './sideAgreementPromptLines';

/**
 * One side in the talk prompt's table.
 *
 * Contract: `code` is `playerIdCodeFor`. `label` is the name the orders prompt uses in its Sides table.
 * When to use: `buildTalkSituationText`.
 * Expected outcome: The row and, when this is not the commander's own side, a thread heading.
 * Exceptions: None.
 */
export interface TalkPromptSide {
  /**
   * The side code shown to the model.
   *
   * Contract: `h1` or `a1` through `a4`.
   * When to use: The Code column and the reply's `to` and `toward` values.
   * Expected outcome: The code for this seat.
   * Exceptions: None.
   */
  readonly code: string;
  /**
   * The name shown in the Side column.
   *
   * Contract: The home-region label the orders prompt uses.
   * When to use: The table and the thread heading.
   * Expected outcome: The label, without "(you)".
   * Exceptions: None.
   */
  readonly label: string;
  /**
   * Whether this row is the commander the prompt is written for.
   *
   * Contract: Exactly one side in the input is own.
   * When to use: Placing that row first and printing `(you)`.
   * Expected outcome: True for the commander's side.
   * Exceptions: None.
   */
  readonly isOwn: boolean;
  /**
   * The turn this side left the match, or null while it is in.
   *
   * Contract: Null means active.
   * When to use: The Status column and the thread heading.
   * Expected outcome: The seat's `outTurn`.
   * Exceptions: None.
   */
  readonly outTurn: number | null;
  /**
   * This commander's current stance toward the side, or null when none is stored.
   *
   * Contract: Null for the commander's own row.
   * When to use: The stance column.
   * Expected outcome: A stance, or null.
   * Exceptions: None.
   */
  readonly stance: SideStance | null;
  /**
   * The reason for `stance`, or null when no stance is stored.
   *
   * Contract: Empty text is a stored reason. Null means no row.
   * When to use: The stance column. Do not log it.
   * Expected outcome: The reason, or null.
   * Exceptions: None.
   */
  readonly stanceReason: string | null;
  /**
   * How far this commander believes the side, or null when it has not reported it.
   *
   * Contract: A whole number from 0 to `RELATIONSHIP_SCALE_MAX`. Null for the commander's own row and where no stance is stored.
   * When to use: The stance cell. This is the commander's own report, never another commander's.
   * Expected outcome: The stored trust, or null.
   * Exceptions: None.
   */
  readonly trust: number | null;
  /**
   * How dangerous this commander finds the side, or null when it has not reported it.
   *
   * Contract: A whole number from 0 to `RELATIONSHIP_SCALE_MAX`. Null for the commander's own row and where no stance is stored.
   * When to use: The stance cell. This is the commander's own report, never another commander's.
   * Expected outcome: The stored threat, or null.
   * Exceptions: None.
   */
  readonly threat: number | null;
  /**
   * This commander's combat record with the side, or null when there is none.
   *
   * Contract: Null for the commander's own row, a side that is out, and a window with no stored turns. Otherwise the text from `formatSideCombatRecord`, which is a count the game made from the loss lines, not a claim by any side.
   * When to use: The Record column of the Sides table, and the orders prompt's record line.
   * Expected outcome: One line that begins `Record, turn`.
   * Exceptions: None.
   */
  readonly record: string | null;
}

/**
 * One line of a message thread.
 *
 * Contract: `text` is the stored body. `isNew` is true for an unread message addressed to this commander.
 * When to use: `formatSideMessageThreads`.
 * Expected outcome: One bullet.
 * Exceptions: None.
 */
export interface TalkPromptLine {
  /**
   * The strategic turn the message was sent.
   *
   * Contract: The message's turn number.
   * When to use: The bullet's turn.
   * Expected outcome: A positive turn.
   * Exceptions: None.
   */
  readonly turnNumber: number;
  /**
   * Whether this commander wrote the line.
   *
   * Contract: True when the stored sender is this commander.
   * When to use: Choosing "you said" or "they said".
   * Expected outcome: True or false.
   * Exceptions: None.
   */
  readonly fromOwnSide: boolean;
  /**
   * The message text.
   *
   * Contract: The stored body. Quotes are replaced when the bullet is printed.
   * When to use: The quoted part of the bullet. Do not log it.
   * Expected outcome: The line.
   * Exceptions: None.
   */
  readonly text: string;
  /**
   * Whether the recipient has not yet been shown this message in an orders consult.
   *
   * Contract: True only for an unread message addressed to this commander.
   * When to use: Appending `(new)`.
   * Expected outcome: True or false.
   * Exceptions: None.
   */
  readonly isNew: boolean;
  /**
   * The stored message id.
   *
   * Contract: The `message_id` of this line.
   * When to use: The orders consult marks the new lines it showed.
   * Expected outcome: The id. The printed bullet does not include it.
   * Exceptions: None.
   */
  readonly messageId: number;
}

/**
 * The messages between this commander and one other side.
 *
 * Contract: `lines` is oldest first and may be empty.
 * When to use: The Messages section.
 * Expected outcome: One heading and its bullets.
 * Exceptions: None.
 */
export interface TalkPromptThread {
  /**
   * The other side's code.
   *
   * Contract: A code in `sides`, other than the commander's own.
   * When to use: Finding the label and whether that side has left.
   * Expected outcome: The thread's code.
   * Exceptions: None.
   */
  readonly sideCode: string;
  /**
   * The lines to print, oldest first.
   *
   * Contract: Empty when the two sides have no sent messages.
   * When to use: The bullets under the heading.
   * Expected outcome: The thread.
   * Exceptions: None.
   */
  readonly lines: readonly TalkPromptLine[];
}

/**
 * Everything the situation text is built from.
 *
 * Contract: `recentTurnsSection` is empty when there is nothing to include. `battle` is null on the world map.
 * When to use: `buildTalkSituationText`.
 * Expected outcome: One situation document.
 * Exceptions: None.
 */
export interface TalkPromptInput {
  /**
   * The commander's own side name.
   *
   * Contract: The label used in the system text and the own row.
   * When to use: Replacing `{ownSide}`.
   * Expected outcome: The name.
   * Exceptions: None.
   */
  readonly ownSideLabel: string;
  /**
   * The strategic turn.
   *
   * Contract: The turn the talk call is for.
   * When to use: The diplomacy heading.
   * Expected outcome: The turn number.
   * Exceptions: None.
   */
  readonly turnNumber: number;
  /**
   * The battle this call is inside, or null on the world map.
   *
   * Contract: `opponentLabel` is null when the opponent has no label. `opponentCode` is null when the opponent is not a seat still in the match, and then no message can be sent.
   * When to use: The battle heading, the fighting line, the line that limits messages to the opponent, and the truce section.
   * Expected outcome: The beat, or null.
   * Exceptions: None.
   */
  readonly battle: {
    readonly beatNumber: number;
    readonly opponentLabel: string | null;
    readonly opponentCode: string | null;
    /**
     * The commander's agreements with the opponent and the last beat's fire.
     *
     * Contract: Set only for a battle between two commanders. Text from `buildBattleTruceText`.
     * When to use: The "Agreements and last beat" section of the situation text.
     * Expected outcome: The text, or null or absent when there is none.
     * Exceptions: None.
     */
    readonly truceText?: string | null;
    /**
     * Whether the battle shows the commander's agreements.
     *
     * Contract: Omitted means true.
     * When to use: The heading of the truce text, and the battle system text.
     * Expected outcome: False heads the section "Last beat".
     * Exceptions: None.
     */
    readonly agreementsShown?: boolean;
  } | null;
  /**
   * The sides table, including this commander's own side.
   *
   * Contract: One row is `isOwn`.
   * When to use: The Sides section. The own row is printed first.
   * Expected outcome: The rows.
   * Exceptions: None.
   */
  readonly sides: readonly TalkPromptSide[];
  /**
   * This commander's newest strategy line, or null.
   *
   * Contract: Null when no strategy has been stored.
   * When to use: The last-plan section.
   * Expected outcome: The line, or null.
   * Exceptions: None.
   */
  readonly lastStrategy: string | null;
  /**
   * The recent-turns section already formatted for this seat and scope.
   *
   * Contract: Empty when there is nothing to include. Included as given.
   * When to use: Between the last plan and the messages.
   * Expected outcome: The section, or `''`.
   * Exceptions: None.
   */
  readonly recentTurnsSection: string;
  /**
   * One thread per other side that should appear.
   *
   * Contract: Active sides, then sides that have left and still have lines.
   * When to use: The Messages section.
   * Expected outcome: The threads, in that order.
   * Exceptions: None.
   */
  readonly threads: readonly TalkPromptThread[];
  /**
   * The commander's own agreements.
   *
   * Contract: Null in a battle. Otherwise the ledger, which may be empty.
   * When to use: The Your agreements section of the world-map situation text.
   * Expected outcome: The views `readSideAgreementViews` returns, or null.
   * Exceptions: None.
   */
  readonly agreements: readonly SideAgreementView[] | null;
  /**
   * The kinds of agreement the match offers.
   *
   * Contract: Omitted means all five. Set only for a strategic call whose limits could be read.
   * When to use: The system text and the reply schema.
   * Expected outcome: Only these kinds are named.
   * Exceptions: None.
   */
  readonly agreementKinds?: readonly SideAgreementKind[];
  /**
   * The one side this commander may exchange messages with, when it has exactly one.
   *
   * Contract: Set only while AI-to-AI messages are off, the active human is the one addressable seat, and so the commander can write to that seat alone. Null or omitted otherwise.
   * When to use: The system text, so it names the one partner instead of saying "each other side".
   * Expected outcome: `label` is the partner's home region and `code` its side code, as the Sides table prints them.
   * Exceptions: None.
   */
  readonly messagePartner?: { readonly label: string; readonly code: string } | null;
  /**
   * The commander's agreement limits.
   *
   * Contract: Text from `formatSideAgreementLimits`, or null when the limits could not be read. Absent in a battle.
   * When to use: The end of the Your agreements section.
   * Expected outcome: The text, or nothing added.
   * Exceptions: None.
   */
  readonly agreementLimitsText?: string | null;
  /**
   * Where each side stands by city hexes.
   *
   * Contract: The body from `buildCityHexStandingsBody`, a table and two paragraphs with no heading. Null or absent in a battle and when the status could not be read.
   * When to use: The "Standings" section of the world-map situation text.
   * Expected outcome: The text, or no section.
   * Exceptions: None.
   */
  readonly standingsText?: string | null;
  /**
   * The commander's list of sides its units do not fire at on their own.
   *
   * Contract: Text from `readHoldAutomaticFireAgainstText`. Null or absent when the list is empty.
   * When to use: The "Holding automatic fire" section of the situation text, in both theaters.
   * Expected outcome: The text, or no section.
   * Exceptions: None.
   */
  readonly holdAutomaticFireAgainstText?: string | null;
  /**
   * The Broadcasts section, at the talk prompt's second heading level.
   *
   * Contract: Text from `readPropagandaSectionText`, headed `## Broadcasts`. Null when no commander has a broadcast to show.
   * When to use: Placed directly before the Messages section of the situation text.
   * Expected outcome: The text, or no section.
   * Exceptions: None.
   */
  readonly broadcasts: string | null;
}

/**
 * Prints one thread heading and its bullets.
 *
 * Purpose: The talk prompt and the orders prompt show the same history.
 * When to use: With `headingLevel` 3 in the talk prompt, and one level deeper than the orders section heading.
 * Expected outcome: A heading `With {label} ({code})`, then one bullet per line, or `- No messages yet.` A side that has left adds ` (out of the match)`. Quotes inside a message become single quotes.
 * Exceptions: None.
 */
export function formatSideMessageThreads(
  threads: readonly TalkPromptThread[],
  sides: readonly TalkPromptSide[],
  headingLevel: number
): string {
  const marks = '#'.repeat(Math.max(1, headingLevel));
  return threads.map((thread) => {
    const side = sides.find((row) => row.code === thread.sideCode);
    const label = side?.label ?? thread.sideCode;
    const departed = side?.outTurn != null ? ' (out of the match)' : '';
    const heading = `${marks} With ${label} (${thread.sideCode})${departed}`;
    if (thread.lines.length === 0) return `${heading}\n- No messages yet.`;
    const bullets = thread.lines.map((line) => {
      const who = line.fromOwnSide ? 'you said' : 'they said';
      const quoted = line.text.replaceAll('"', "'");
      const fresh = line.isNew ? ' (new)' : '';
      return `- Turn ${line.turnNumber}, ${who}: "${quoted}"${fresh}`;
    });
    return `${heading}\n${bullets.join('\n')}`;
  }).join('\n\n');
}

/**
 * Words for a score the commander has not reported.
 *
 * Purpose: A missing trust or threat prints the same words in both prompts.
 * When to use: `formatStanceScores`.
 * Expected outcome: The text `not reported`.
 * Exceptions: None.
 */
const SCORE_NOT_REPORTED = 'not reported';

/**
 * Prints a commander's own trust and threat for one side.
 *
 * Purpose: The talk prompt's Sides table and the orders prompt's stance lists show the scores the same way.
 * When to use: Beside a stored stance, with the scores `TalkPromptSide` holds.
 * Expected outcome: `trust {t}, threat {h}`, with `not reported` in place of a null score.
 * Exceptions: None.
 */
export function formatStanceScores(trust: number | null, threat: number | null): string {
  return `trust ${trust ?? SCORE_NOT_REPORTED}, threat ${threat ?? SCORE_NOT_REPORTED}`;
}

/**
 * The situation text for one talk call.
 *
 * Purpose: The user message carries the turn, the sides, the last plan, and the messages this commander may see.
 * When to use: The user message of a talk call.
 * Expected outcome: The diplomacy heading, the sides table, the Standings section when there is standings text, the Your agreements section when `input.agreements` is not null, ending with the limits text when there is one, the Agreements and last beat section when a battle has truce text, headed Last beat when `input.battle.agreementsShown` is false, the Holding automatic fire section when there is automatic-fire text, the last plan, the recent-turns section when it is not empty, the Broadcasts section when there is one, and the message threads.
 * Exceptions: None.
 */
export function buildTalkSituationText(input: TalkPromptInput): string {
  logTrace('talkPrompt buildTalkSituationText', {
    turnNumber: input.turnNumber,
    sideCount: input.sides.length,
    threadCount: input.threads.length,
    inBattle: input.battle !== null,
  });
  const blocks: string[] = [];
  if (input.battle) {
    const lines = [`# Diplomacy: turn ${input.turnNumber}, battle beat ${input.battle.beatNumber}`];
    if (input.battle.opponentLabel) lines.push(`You are fighting ${input.battle.opponentLabel} in this battle.`);
    if (input.battle.opponentCode) {
      lines.push(`During a battle you can write only to the side you are fighting, code ${input.battle.opponentCode}, and set your stance only toward that side.`);
    }
    blocks.push(lines.join('\n'));
  } else {
    blocks.push(`# Diplomacy: turn ${input.turnNumber}`);
  }
  blocks.push(`## Sides\n${sidesTable(input.sides)}`);
  if (input.standingsText) blocks.push(`## ${STANDINGS_SECTION_TITLE}\n${input.standingsText}`);
  if (input.agreements !== null) {
    const limits = input.agreementLimitsText ? `\n\n${input.agreementLimitsText}` : '';
    blocks.push(`## Your agreements\n${formatSideAgreementLines(input.agreements)}${limits}`);
  }
  if (input.battle?.truceText) {
    const heading = input.battle.agreementsShown === false ? 'Last beat' : 'Agreements and last beat';
    blocks.push(`## ${heading}\n${input.battle.truceText}`);
  }
  if (input.holdAutomaticFireAgainstText) blocks.push(`## Holding automatic fire\n${input.holdAutomaticFireAgainstText}`);
  blocks.push(`## Your last plan\n${input.lastStrategy ?? '(none yet)'}`);
  if (input.recentTurnsSection.trim().length > 0) blocks.push(input.recentTurnsSection.trim());
  if (input.broadcasts !== null) blocks.push(input.broadcasts);
  blocks.push(`## Messages\n\n${formatSideMessageThreads(input.threads, input.sides, 3)}`);
  return blocks.join('\n\n');
}

/**
 * The sides table, with this commander's row first.
 *
 * Purpose: The model answers with the codes in this table.
 * When to use: The Sides section.
 * Expected outcome: A markdown table. The own row is labelled `(you)` and has `-` for stance. A stored stance prints as `{stance} (trust {t}, threat {h}): {reason}`. A Record column is added when any side has a record, with `-` for a side that has none.
 * Exceptions: None.
 */
function sidesTable(sides: readonly TalkPromptSide[]): string {
  const ordered = [...sides.filter((side) => side.isOwn), ...sides.filter((side) => !side.isOwn)];
  const showRecord = sides.some((side) => side.record !== null);
  const rows = ordered.map((side) => {
    const name = side.isOwn ? `${side.label} (you)` : side.label;
    const status = side.outTurn == null ? 'Active' : `Out since turn ${side.outTurn}`;
    const stance = side.stance == null
      ? (side.isOwn ? '-' : 'not set')
      : `${side.stance} (${formatStanceScores(side.trust, side.threat)}): ${side.stanceReason ?? ''}`;
    return `| ${name} | ${side.code} | ${status} | ${stance} |${showRecord ? ` ${side.record ?? '-'} |` : ''}`;
  });
  const header = showRecord ? '| Side | Code | Status | Your stance | Record |' : '| Side | Code | Status | Your stance |';
  const divider = showRecord ? '| --- | --- | --- | --- | --- |' : '| --- | --- | --- | --- |';
  return [header, divider, ...rows].join('\n');
}
