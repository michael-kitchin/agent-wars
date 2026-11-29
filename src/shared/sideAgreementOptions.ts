/**
 * How freely each kind of agreement may be used in a match.
 *
 * Purpose: The new-game control, the stored match setting, and the in-match dialog share one list of choices and one reader.
 * When to use: Starting a match, changing its options, and reading `side_agreement_options` back.
 * Expected outcome: Helpers do not read the database. Callers pass the value they already have.
 * Exceptions: None. This module does not import the main-process logger.
 */

import { SIDE_AGREEMENT_KINDS, type SideAgreementKind } from './sideAgreements';

/**
 * The four choices for one kind of agreement.
 *
 * Purpose: One id is stored per kind. The controls label them Off, Exclusive, Limited, and Default.
 * When to use: The dropdowns and both parsers.
 * Expected outcome: `off`, `exclusive`, `limited`, `default`, in that order.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_ALLOWANCES = ['off', 'exclusive', 'limited', 'default'] as const;

/**
 * One of the four choices.
 *
 * Contract: A member of `SIDE_AGREEMENT_ALLOWANCES`.
 * When to use: A stored choice and a dropdown value.
 * Expected outcome: One of the four words.
 * Exceptions: None.
 */
export type SideAgreementAllowance = (typeof SIDE_AGREEMENT_ALLOWANCES)[number];

/**
 * The choice used when none is named.
 *
 * Purpose: A new match and an older save both leave agreements open to every other side.
 * When to use: Filling a missing or unlisted value.
 * Expected outcome: `default`.
 * Exceptions: None.
 */
export const DEFAULT_SIDE_AGREEMENT_ALLOWANCE: SideAgreementAllowance = 'default';

/**
 * The choice for each of the five kinds in one match.
 *
 * Contract: Every member of `SIDE_AGREEMENT_KINDS` has one allowance.
 * When to use: The new-game payload, the options update, the stored row, and the snapshot.
 * Expected outcome: A complete record.
 * Exceptions: None.
 */
export type SideAgreementOptions = Readonly<Record<SideAgreementKind, SideAgreementAllowance>>;

/**
 * Every kind at the default choice.
 *
 * Purpose: One value stands for a match that never chose.
 * When to use: A missing request or row.
 * Expected outcome: A frozen record with `default` for each kind.
 * Exceptions: None.
 */
export const DEFAULT_SIDE_AGREEMENT_OPTIONS: SideAgreementOptions = Object.freeze(sideAgreementOptionsForRequest(undefined));

/**
 * The `game_config` key that holds a match's choices.
 *
 * Purpose: The writer and the reader name one row.
 * When to use: Storing and reading the options.
 * Expected outcome: `side_agreement_options`.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_OPTIONS_CONFIG_KEY = 'side_agreement_options';

/**
 * The reason stored on an agreement the game ends because the match no longer allows it.
 *
 * Purpose: A reader can tell an agreement the game ended from one a commander ended.
 * When to use: Through `SIDE_AGREEMENT_GAME_CLOSE_REASONS`.
 * Expected outcome: One fixed sentence.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_ENDED_BY_GAME_REASON = 'Ended by the game: the match no longer allows this agreement.';

/**
 * The reason stored on an agreement a newer one took the place of.
 *
 * Purpose: A commander can tell a replacement from a limit that left no place for the agreement.
 * When to use: Through `SIDE_AGREEMENT_GAME_CLOSE_REASONS`.
 * Expected outcome: One fixed sentence.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_REPLACED_BY_GAME_REASON = 'Ended by the game: a newer agreement with this side replaced it.';

/**
 * Why the game ended an agreement.
 *
 * Contract: `not_allowed` when the match no longer allows it. `replaced` when a newer agreement of its kind with the same side takes its place.
 * When to use: Ending an agreement for the game, and wording it.
 * Expected outcome: One of the two causes.
 * Exceptions: None.
 */
export type SideAgreementGameCloseCause = 'not_allowed' | 'replaced';

/**
 * The reason stored for each cause.
 *
 * Purpose: The writer and the reader of the reason use one table.
 * When to use: Ending an agreement for the game.
 * Expected outcome: One fixed sentence per cause.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_GAME_CLOSE_REASONS: Readonly<Record<SideAgreementGameCloseCause, string>> = {
  not_allowed: SIDE_AGREEMENT_ENDED_BY_GAME_REASON,
  replaced: SIDE_AGREEMENT_REPLACED_BY_GAME_REASON,
};

/**
 * Why the game ended an agreement, read from its stored reason.
 *
 * Purpose: The row stores a sentence, and the prompt needs the cause.
 * When to use: Building the view of an ended agreement.
 * Expected outcome: The cause, or null for any other reason.
 * Exceptions: None.
 */
export function sideAgreementGameCloseCause(reason: string): SideAgreementGameCloseCause | null {
  if (reason === SIDE_AGREEMENT_ENDED_BY_GAME_REASON) return 'not_allowed';
  return reason === SIDE_AGREEMENT_REPLACED_BY_GAME_REASON ? 'replaced' : null;
}

/**
 * Whether a value is one of the four choices.
 *
 * Purpose: An unlisted request or a damaged row must not be stored as itself.
 * When to use: Both builders and the options guard.
 * Expected outcome: True only for the four words.
 * Exceptions: None.
 */
export function isSideAgreementAllowance(value: unknown): value is SideAgreementAllowance {
  return (SIDE_AGREEMENT_ALLOWANCES as readonly unknown[]).includes(value);
}

/**
 * Whether a value names a choice for every kind.
 *
 * Purpose: An options change from the renderer is accepted only when it is complete.
 * When to use: Validating an in-match options update.
 * Expected outcome: True only for a non-array object with a listed allowance for each of the five kinds. Extra keys are ignored.
 * Exceptions: None.
 */
export function isSideAgreementOptions(value: unknown): value is SideAgreementOptions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return SIDE_AGREEMENT_KINDS.every((kind) => isSideAgreementAllowance(record[kind]));
}

/**
 * The options to use for an untrusted value.
 *
 * Purpose: A new game or a stored row may lack a kind or carry an unknown word.
 * When to use: A new-game request, a stored row, and a control read.
 * Expected outcome: A new record with the five kinds in `SIDE_AGREEMENT_KINDS` order. A kind with a missing or unlisted value is `default`.
 * Exceptions: None.
 */
export function sideAgreementOptionsForRequest(value: unknown): SideAgreementOptions {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const entries = SIDE_AGREEMENT_KINDS.map((kind) => {
    const named = record[kind];
    return [kind, isSideAgreementAllowance(named) ? named : 'default'] as const;
  });
  return Object.fromEntries(entries) as Record<SideAgreementKind, SideAgreementAllowance>;
}

/**
 * The options held by a stored row.
 *
 * Purpose: An older save has no row, and a damaged row must not stop the match.
 * When to use: Reading `side_agreement_options` from `game_config`.
 * Expected outcome: The stored choices. A missing value or text that does not parse reads as `default` for every kind.
 * Exceptions: None.
 */
export function sideAgreementOptionsFromStored(raw: unknown): SideAgreementOptions {
  if (typeof raw !== 'string') return sideAgreementOptionsForRequest(undefined);
  try {
    return sideAgreementOptionsForRequest(JSON.parse(raw));
  } catch {
    // Text that is not JSON is a damaged row, which reads the same as a missing one.
    return sideAgreementOptionsForRequest(undefined);
  }
}

/**
 * The text stored for a match's options.
 *
 * Purpose: The row always lists the five kinds in the same order.
 * When to use: Writing `side_agreement_options`.
 * Expected outcome: JSON of the five kinds in `SIDE_AGREEMENT_KINDS` order.
 * Exceptions: None.
 */
export function sideAgreementOptionsToStored(options: SideAgreementOptions): string {
  return JSON.stringify(sideAgreementOptionsForRequest(options));
}
