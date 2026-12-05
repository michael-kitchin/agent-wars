/**
 * The Broadcasts section of a commander's prompt.
 *
 * Purpose: A commander reads its own recent broadcasts and each rival AI commander's, so it can keep its persona and hear what others claim.
 * When to use: The orders prompt and the talk prompt, directly before the Messages or Side Records section.
 * Expected outcome: A formatter that turns lines into the section text, and a reader that gathers the lines from the open match.
 * Exceptions: None. The reader logs a read failure and returns no section.
 */

import { logError, logTrace } from '../../logger';
import { gameDbOps } from '../../gameDb/dbConnection';
import { listRecentCommanderPropaganda } from '../../gameDb/commanderPropagandaStore';
import { readSeatRoster } from '../../gameDb/seatRosterStore';
import { PROPAGANDA_PROMPT_LINES } from '../../../shared/commanderPropaganda';
import type { AiSeatId } from '../../../shared/seatIds';
import { AI_SEAT_KIND, isSeatActive, sortSeatsByOrder } from '../../../shared/seatRoster';
import { playerIdCodeFor } from '../../../shared/unitIds';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';
import { SECTION_TITLE_BROADCASTS } from '../promptSpec/sideSectionHeadings';
import { battleOpponentSeatId } from './battleOpponentSeat';

/**
 * One broadcast as a prompt line.
 *
 * Contract: `scope` and `beatNumber` decide whether the line names a battle beat.
 * When to use: `formatPropagandaSection`.
 * Expected outcome: A plain value that carries no database detail.
 * Exceptions: None.
 */
export interface PropagandaPromptLine {
  /**
   * The strategic turn of the broadcast.
   *
   * Contract: The turn number in both scopes.
   * When to use: The `Turn {t}` label.
   * Expected outcome: A positive integer.
   * Exceptions: None.
   */
  readonly turnNumber: number;
  /**
   * The battle beat of the broadcast.
   *
   * Contract: Zero on the world map.
   * When to use: The `battle beat {n}` label, only when `scope` is tactical.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly beatNumber: number;
  /**
   * Where the broadcast was written.
   *
   * Contract: `strategic` for the world map and `tactical` for a battle.
   * When to use: Choosing the line label.
   * Expected outcome: One of the two values.
   * Exceptions: None.
   */
  readonly scope: 'strategic' | 'tactical';
  /**
   * The broadcast text.
   *
   * Contract: Already cleaned. A double quote prints as a single quote.
   * When to use: The quoted part of the line.
   * Expected outcome: One line of text.
   * Exceptions: None.
   */
  readonly body: string;
}

/**
 * One rival commander's broadcasts.
 *
 * Contract: `lines` is oldest first. A rival with no lines has no subsection.
 * When to use: `formatPropagandaSection`.
 * Expected outcome: The subsection heading is `{label} ({code})`.
 * Exceptions: None.
 */
export interface PropagandaRivalLines {
  /**
   * The rival's home region name.
   *
   * Contract: The label the Sides table uses.
   * When to use: The subsection heading.
   * Expected outcome: A non-empty name.
   * Exceptions: None.
   */
  readonly label: string;
  /**
   * The rival's side code.
   *
   * Contract: From `playerIdCodeFor`.
   * When to use: The subsection heading.
   * Expected outcome: A short code such as a2.
   * Exceptions: None.
   */
  readonly code: string;
  /**
   * The rival's recent broadcasts.
   *
   * Contract: Oldest first.
   * When to use: The subsection bullets.
   * Expected outcome: At most the prompt limit.
   * Exceptions: None.
   */
  readonly lines: readonly PropagandaPromptLine[];
}

/**
 * Prints one broadcast as a bullet.
 *
 * Purpose: Both the own list and each rival list print lines the same way.
 * When to use: `formatPropagandaSection`.
 * Expected outcome: `- Turn {t}: "{body}"`, or `- Turn {t}, battle beat {n}: "{body}"` for a battle line, with a double quote in the body printed as a single quote.
 * Exceptions: None.
 */
function propagandaBullet(line: PropagandaPromptLine): string {
  const where = line.scope === 'tactical' ? `Turn ${line.turnNumber}, battle beat ${line.beatNumber}` : `Turn ${line.turnNumber}`;
  return `- ${where}: "${line.body.replace(/"/g, "'")}"`;
}

/**
 * Formats the Broadcasts section.
 *
 * Purpose: One layout serves the orders prompt (level 1) and the talk prompt (level 2).
 * When to use: With lines already read from the match.
 * Expected outcome: The heading, one intro sentence, a `Yours` subsection that holds `- None yet.` when the commander has no line, and one subsection per rival that has lines. Null when no one has a line.
 * Exceptions: None.
 */
export function formatPropagandaSection(args: {
  readonly headingLevel: number;
  readonly own: readonly PropagandaPromptLine[];
  readonly rivals: readonly PropagandaRivalLines[];
}): string | null {
  const rivals = args.rivals.filter((rival) => rival.lines.length > 0);
  if (args.own.length === 0 && rivals.length === 0) return null;
  const top = '#'.repeat(args.headingLevel);
  const sub = '#'.repeat(args.headingLevel + 1);
  const own = args.own.length > 0 ? args.own.map(propagandaBullet).join('\n') : '- None yet.';
  const parts = [
    `${top} ${SECTION_TITLE_BROADCASTS}\nEach commander writes propaganda for its own people. A rival's broadcast is a claim, not a fact reported by the game, and it is not addressed to you.`,
    `${sub} Yours\n${own}`,
    ...rivals.map((rival) => `${sub} ${rival.label} (${rival.code})\n${rival.lines.map(propagandaBullet).join('\n')}`),
  ];
  return parts.join('\n\n');
}

/**
 * Reads one seat's recent broadcasts as prompt lines.
 *
 * Purpose: The own list and each rival list come from the same store read.
 * When to use: `readPropagandaSectionText`.
 * Expected outcome: At most `PROPAGANDA_PROMPT_LINES` lines, oldest first.
 * Exceptions: Propagates a SQLite error.
 */
function readSeatLines(seatId: string): PropagandaPromptLine[] {
  return listRecentCommanderPropaganda(gameDbOps, { seatId, limit: PROPAGANDA_PROMPT_LINES }).map((row) => ({
    turnNumber: row.turnNumber,
    beatNumber: row.beatNumber,
    scope: row.scope,
    body: row.body,
  }));
}

/**
 * Reads the Broadcasts section for one commander from the open match.
 *
 * Purpose: A commander sees its own broadcasts and those of the AI commanders it may face. Fog does not hide them.
 * When to use: Building an orders or talk prompt. Pass the battle being fought, or null on the world map; a battle limits the rivals to its opponent.
 * Expected outcome: The section text, or null when no one has a broadcast or the read failed. Rivals are the other active AI seats in seat order. In a battle the only rival is the opponent, and only when it is an active AI seat, so a battle against a human or Neutral shows only the commander's own list.
 * Exceptions: None. A read failure is logged with `logError` and returns null.
 */
export function readPropagandaSectionText(args: {
  readonly seatId: AiSeatId;
  readonly battle: TacticalBattleSnapshot | null;
  readonly headingLevel: number;
}): string | null {
  try {
    const roster = sortSeatsByOrder(readSeatRoster(gameDbOps));
    const inBattle = args.battle !== null;
    const opponentSeatId = args.battle === null ? null : battleOpponentSeatId(args.seatId, args.battle);
    const rivals = roster
      .filter((seat) => seat.kind === AI_SEAT_KIND && isSeatActive(seat) && seat.seatId !== args.seatId)
      .filter((seat) => !inBattle || seat.seatId === opponentSeatId)
      .map((seat) => ({ label: seat.homeRegion, code: playerIdCodeFor(seat.seatId), lines: readSeatLines(seat.seatId) }));
    const own = readSeatLines(args.seatId);
    logTrace('propagandaSection readPropagandaSectionText', {
      seatId: args.seatId,
      inBattle,
      ownCount: own.length,
      rivalCount: rivals.length,
      rivalLineCount: rivals.reduce((sum, rival) => sum + rival.lines.length, 0),
    });
    return formatPropagandaSection({ headingLevel: args.headingLevel, own, rivals });
  } catch (err) {
    logError('propagandaSection readPropagandaSectionText failed', { seatId: args.seatId, err });
    return null;
  }
}
