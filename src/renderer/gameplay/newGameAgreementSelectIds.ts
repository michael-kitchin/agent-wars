/**
 * The DOM ids of the five agreement dropdowns.
 *
 * Purpose: A leaf module, so the new-game option readers and the AI messages link can both name the dropdowns without importing each other.
 * When to use: Anything that reads, sets, or locks the agreement dropdowns.
 * Expected outcome: One id per agreement kind.
 * Exceptions: None.
 */

import type { SideAgreementKind } from '../../shared/sideAgreements';

/**
 * DOM ids of the agreement dropdowns, keyed by the kind each one sets.
 *
 * Purpose: One table serves reading, setting, and locking, so a new dropdown cannot be read but never locked.
 * When to use: Querying the five Agreements dropdowns.
 * Expected outcome: Matches the `id` attributes in `static/index.html`; option values match `SideAgreementAllowance`.
 * Exceptions: None.
 */
export const NEW_GAME_AGREEMENT_SELECT_IDS: Readonly<Record<SideAgreementKind, string>> = {
  non_aggression: 'new-game-agreement-non-aggression-select',
  ceasefire_in_place: 'new-game-agreement-ceasefire-in-place-select',
  no_entry_zone: 'new-game-agreement-no-entry-zone-select',
  joint_action: 'new-game-agreement-joint-action-select',
  information_sharing: 'new-game-agreement-information-sharing-select',
};
