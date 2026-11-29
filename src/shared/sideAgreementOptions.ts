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
 * Purpose: One id is stored per kind. The controls label them Off, Exclusive, Default (`limited`), and Unlimited.
 * When to use: The dropdowns and both parsers.
 * Expected outcome: `off`, `exclusive`, `limited`, `unlimited`, in that order.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_ALLOWANCES = ['off', 'exclusive', 'limited', 'unlimited'] as const;

/**
 * The stored word that meant Unlimited before that choice was renamed.
 *
 * Purpose: Saves written by 3.8.0 store `default` for a kind open to every other side. They must keep that rule.
 * When to use: Reading a stored row.
 * Expected outcome: `default`, read as `unlimited`.
 * Exceptions: None.
 */
const LEGACY_UNLIMITED_ALLOWANCE = 'default';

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
 * The choice used when a request names none.
 *
 * Purpose: A new match allows each kind with all other sides but one. The controls label this choice Default.
 * When to use: Filling a missing or unlisted value in a request.
 * Expected outcome: `limited`.
 * Exceptions: None.
 */
export const DEFAULT_SIDE_AGREEMENT_ALLOWANCE: SideAgreementAllowance = 'limited';

/**
 * The choice a stored row reads as when it names none.
 *
 * Purpose: A save from before the options existed, or a damaged row, keeps the rule those matches were played under:
 *   every kind open to every other side.
 * When to use: Filling a missing or unlisted value in a stored row.
 * Expected outcome: `unlimited`.
 * Exceptions: None.
 */
const STORED_SIDE_AGREEMENT_ALLOWANCE_WHEN_MISSING: SideAgreementAllowance = 'unlimited';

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
 * Purpose: One value stands for a new match whose request named no choice.
 * When to use: A missing request, and resetting the new-game controls.
 * Expected outcome: A frozen record with `limited` for each kind.
 * Exceptions: None.
 */
export const DEFAULT_SIDE_AGREEMENT_OPTIONS: SideAgreementOptions = Object.freeze(sideAgreementOptionsForRequest(undefined));

/**
 * Every kind open to every other side.
 *
 * Purpose: One value stands for a stored match that never chose, which played with no limit.
 * When to use: A missing or damaged stored row, and a snapshot without options.
 * Expected outcome: A frozen record with `unlimited` for each kind.
 * Exceptions: None.
 */
export const UNLIMITED_SIDE_AGREEMENT_OPTIONS: SideAgreementOptions = Object.freeze(sideAgreementOptionsFromStored(undefined));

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
 * Expected outcome: A new record with the five kinds in `SIDE_AGREEMENT_KINDS` order. A kind with a missing or unlisted
 *   value is `DEFAULT_SIDE_AGREEMENT_ALLOWANCE`.
 * Exceptions: None.
 */
export function sideAgreementOptionsForRequest(value: unknown): SideAgreementOptions {
  return sideAgreementOptionsWithFallback(value, DEFAULT_SIDE_AGREEMENT_ALLOWANCE);
}

/**
 * The options in a value, with one choice for any kind it does not name.
 *
 * Purpose: A request and a stored row fill gaps differently, and share the rest.
 * When to use: `sideAgreementOptionsForRequest` and `sideAgreementOptionsFromStored`.
 * Expected outcome: A new record with the five kinds in `SIDE_AGREEMENT_KINDS` order. The legacy `default` word is
 *   `unlimited`. A kind with a missing or unlisted value is `fallback`.
 * Exceptions: None.
 */
function sideAgreementOptionsWithFallback(value: unknown, fallback: SideAgreementAllowance): SideAgreementOptions {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const entries = SIDE_AGREEMENT_KINDS.map((kind) => {
    const named = record[kind] === LEGACY_UNLIMITED_ALLOWANCE ? 'unlimited' : record[kind];
    return [kind, isSideAgreementAllowance(named) ? named : fallback] as const;
  });
  return Object.fromEntries(entries) as Record<SideAgreementKind, SideAgreementAllowance>;
}

/**
 * The options held by a stored row.
 *
 * Purpose: An older save has no row, and a damaged row must not stop the match.
 * When to use: Reading `side_agreement_options` from `game_config`.
 * Expected outcome: The stored choices, with the legacy `default` word read as `unlimited`. A missing value, text that
 *   does not parse, or a kind the row does not name reads as `unlimited`.
 * Exceptions: None.
 */
export function sideAgreementOptionsFromStored(raw: unknown): SideAgreementOptions {
  const fallback = STORED_SIDE_AGREEMENT_ALLOWANCE_WHEN_MISSING;
  if (typeof raw !== 'string') return sideAgreementOptionsWithFallback(undefined, fallback);
  try {
    return sideAgreementOptionsWithFallback(JSON.parse(raw), fallback);
  } catch {
    // Text that is not JSON is a damaged row, which reads the same as a missing one.
    return sideAgreementOptionsWithFallback(undefined, fallback);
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
