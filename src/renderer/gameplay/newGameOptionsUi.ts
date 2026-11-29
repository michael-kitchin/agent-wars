import { DEFAULT_BONUS_LEVEL, parseBonusLevel, type BonusLevel } from '../../shared/bonusLevel';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS, sideAgreementOptionsForRequest, type SideAgreementOptions } from '../../shared/sideAgreementOptions';
import { SIDE_AGREEMENT_KINDS, type SideAgreementKind } from '../../shared/sideAgreements';
import { parseStartMonth } from '../../shared/weatherBonusRules';
import { syncNewGameSightCuesWithFog } from './newGameSightCuesUi';

/**
 * Id of the Fog of war checkbox.
 *
 * Purpose: One of the two on/off new-game controls. Auto-start AI is the other, and it is not part of the match payload.
 * When to use: `readNewGameOptionChoices` and `resetNewGameOptionControls`.
 * Expected outcome: Matches the checkbox in `static/index.html`.
 * Exceptions: None.
 */
const NEW_GAME_FOG_CHECKBOX_ID = 'new-game-fog-checkbox';

/**
 * Id of the Auto-start AI checkbox.
 *
 * Purpose: A client-only choice for whether a successful start turns opponent planning on. It is not a match setting.
 * When to use: `resetNewGameOptionControls`. The start handler reads the element by this id.
 * Expected outcome: Matches the checkbox in `static/index.html`.
 * Exceptions: None.
 */
const NEW_GAME_AUTO_START_CHECKBOX_ID = 'new-game-auto-start-checkbox';

/**
 * DOM ids of the bonus level dropdowns, keyed by the `newGame` payload field each one fills.
 *
 * Purpose: One table shared by the read and reset helpers so a new dropdown cannot be read but never reset.
 * When to use: Querying the Origin, Tech, Terrain, and Weather bonus dropdowns.
 * Expected outcome: Matches the `id` attributes in `static/index.html`; option values match `BonusLevel`.
 * Exceptions: None.
 */
const NEW_GAME_BONUS_LEVEL_SELECT_IDS = {
  originBonusLevel: 'new-game-origin-bonus-select',
  terrainBonusLevel: 'new-game-terrain-bonus-select',
  weatherBonusLevel: 'new-game-weather-bonus-select',
  techBonusLevel: 'new-game-tech-bonus-select',
} as const;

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

/**
 * Id of the start-month control.
 *
 * Purpose: The dialog draws a month when it opens, and the randomize button draws another.
 * When to use: `readNewGameStartMonth` and `randomizeNewGameStartMonth`.
 * Expected outcome: Matches the select in `static/index.html`.
 * Exceptions: None.
 */
const NEW_GAME_START_MONTH_ID = 'new-game-start-month';

/**
 * The choices the new-game option controls contribute to the `newGame` payload.
 *
 * Contract: Fog is a flag; each bonus is a level; the agreement options name every kind.
 * When to use: Spread into the `newGame` IPC payload.
 * Expected outcome: See `readNewGameOptionChoices`.
 * Exceptions: None.
 */
export type NewGameOptionChoices = Readonly<
  { fogOfWarEnabled: boolean; sideAgreementOptions: SideAgreementOptions } & Record<keyof typeof NEW_GAME_BONUS_LEVEL_SELECT_IDS, BonusLevel>
>;

/**
 * Looks up the Fog of war checkbox.
 *
 * Purpose: Keeps the element cast in one place.
 * When to use: Inside this module.
 * Expected outcome: The input element, or null when the markup lacks it.
 * Exceptions: None.
 */
function fogCheckbox(): HTMLInputElement | null {
  return document.getElementById(NEW_GAME_FOG_CHECKBOX_ID) as HTMLInputElement | null;
}

/**
 * Looks up the Auto-start AI checkbox.
 *
 * Purpose: Keeps the element cast in one place.
 * When to use: Inside this module, from the reset.
 * Expected outcome: The input element, or null when the markup lacks it.
 * Exceptions: None.
 */
function autoStartCheckbox(): HTMLInputElement | null {
  return document.getElementById(NEW_GAME_AUTO_START_CHECKBOX_ID) as HTMLInputElement | null;
}

/**
 * Looks up one select control by id.
 *
 * Purpose: Keeps the element cast in one place for the bonus and month dropdowns.
 * When to use: Inside this module.
 * Expected outcome: The select element, or null when the markup lacks it.
 * Exceptions: None.
 */
function optionSelect(id: string): HTMLSelectElement | null {
  return document.getElementById(id) as HTMLSelectElement | null;
}

/**
 * Reads the new-game option controls.
 *
 * Purpose: Start-game IPC needs the player's choices in one object.
 * When to use: When the Start game button is clicked.
 * Expected outcome: Fog is on unless its box is present and unchecked (the historical default). Each bonus is
 * the dropdown's level; a missing dropdown or an unexpected value is `off`. The agreement options come from
 * `readNewGameSideAgreementOptions`.
 * Exceptions: None.
 */
export function readNewGameOptionChoices(): NewGameOptionChoices {
  const levelOf = (id: string): BonusLevel => parseBonusLevel(optionSelect(id)?.value, 'off');
  return {
    fogOfWarEnabled: fogCheckbox()?.checked !== false,
    originBonusLevel: levelOf(NEW_GAME_BONUS_LEVEL_SELECT_IDS.originBonusLevel),
    terrainBonusLevel: levelOf(NEW_GAME_BONUS_LEVEL_SELECT_IDS.terrainBonusLevel),
    weatherBonusLevel: levelOf(NEW_GAME_BONUS_LEVEL_SELECT_IDS.weatherBonusLevel),
    techBonusLevel: levelOf(NEW_GAME_BONUS_LEVEL_SELECT_IDS.techBonusLevel),
    sideAgreementOptions: readNewGameSideAgreementOptions(),
  };
}

/**
 * Reads the five agreement dropdowns.
 *
 * Purpose: Starting a match and changing its options send one complete choice.
 * When to use: Building the `newGame` payload and a match options update.
 * Expected outcome: One allowance per kind. A missing dropdown or an unexpected value is Default.
 * Exceptions: None.
 */
export function readNewGameSideAgreementOptions(): SideAgreementOptions {
  const entries = SIDE_AGREEMENT_KINDS.map((kind) => [kind, optionSelect(NEW_GAME_AGREEMENT_SELECT_IDS[kind])?.value] as const);
  return sideAgreementOptionsForRequest(Object.fromEntries(entries));
}

/**
 * Shows a choice in the five agreement dropdowns.
 *
 * Purpose: Resetting the new-game screen and filling the in-match dialog set the same controls.
 * When to use: When the overlay is shown, and when the dialog opens.
 * Expected outcome: Each present dropdown shows its kind's allowance. A missing dropdown is skipped.
 * Exceptions: None.
 */
export function setNewGameSideAgreementOptions(options: SideAgreementOptions): void {
  for (const kind of SIDE_AGREEMENT_KINDS) {
    const select = optionSelect(NEW_GAME_AGREEMENT_SELECT_IDS[kind]);
    if (select) select.value = options[kind];
  }
}

/**
 * Reads the start-month control.
 *
 * Purpose: Turn 1 of the new match uses this month.
 * When to use: When the Start game button is clicked.
 * Expected outcome: 1 through 12. A missing control or an unexpected value is January.
 * Exceptions: None.
 */
export function readNewGameStartMonth(): number {
  return parseStartMonth(optionSelect(NEW_GAME_START_MONTH_ID)?.value);
}

/**
 * Chooses a starting month at random from the months listed in the dropdown.
 *
 * Purpose: The dialog and its randomize button offer the same kind of draw as the home-region buttons.
 * When to use: When the dialog opens, and when the player clicks the starting-month randomize button.
 * Expected outcome: The dropdown shows one of its options, each equally likely, including the month already shown. A missing control or an empty list is left unchanged.
 * Exceptions: None.
 */
export function randomizeNewGameStartMonth(): void {
  const select = optionSelect(NEW_GAME_START_MONTH_ID);
  if (!select || select.options.length <= 0) return;
  select.selectedIndex = Math.floor(Math.random() * select.options.length);
}

/**
 * Restores Fog of war, Auto-start AI, the bonus dropdowns, and the agreement dropdowns.
 *
 * Purpose: Each refresh while the overlay is showing turns both checkboxes on and sets every bonus and agreement choice to Default.
 * The starting month is drawn when the dialog opens, and a refresh leaves that draw in place.
 * When to use: Whenever the overlay is shown, including a refresh that does not reopen it.
 * Expected outcome: Fog and Auto-start AI are checked, and each present bonus dropdown shows Default. The stored value stays `low`. Each agreement dropdown shows Default. The month control is unchanged. Sight cues follow Fog, so with Fog checked the box is enabled with its remembered choice. Missing controls are skipped.
 * Exceptions: None.
 */
export function resetNewGameOptionControls(): void {
  const fog = fogCheckbox();
  if (fog) fog.checked = true;
  const autoStart = autoStartCheckbox();
  if (autoStart) autoStart.checked = true;
  for (const id of Object.values(NEW_GAME_BONUS_LEVEL_SELECT_IDS)) {
    const select = optionSelect(id);
    if (select) select.value = DEFAULT_BONUS_LEVEL;
  }
  setNewGameSideAgreementOptions(DEFAULT_SIDE_AGREEMENT_OPTIONS);
  syncNewGameSightCuesWithFog();
}
