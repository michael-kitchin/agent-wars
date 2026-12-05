/**
 * Keeps the agreement dropdowns in step with the AI messages checkbox on the page.
 *
 * Purpose: Agreements exist only while sides may talk, so unchecking AI messages locks the five dropdowns without changing their choices.
 * When to use: The new-game dialog (reset, link, and start payload) and the in-match options dialog (lock and read).
 * Expected outcome: Each dropdown's disabled state and tip follow `agreementSelectsDisabled`. A missing box reads as on.
 * Exceptions: None. A missing dropdown is skipped.
 */

import { AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP, DEFAULT_AI_MESSAGES, agreementSelectsDisabled } from '../../shared/aiMessagesSetting';
import { NEW_GAME_AGREEMENT_SELECT_IDS } from './newGameAgreementSelectIds';

/**
 * Id of the AI messages checkbox.
 *
 * Purpose: One id shared by the readers and the link below.
 * When to use: Looking up the checkbox.
 * Expected outcome: Matches the checkbox in `static/index.html`.
 * Exceptions: None.
 */
export const AI_MESSAGES_CHECKBOX_ID = 'new-game-ai-messages-checkbox';

/**
 * Attribute that remembers a dropdown's own tooltip while it is locked by AI messages.
 *
 * Purpose: The tip returns to its normal text when AI messages is checked again.
 * When to use: `syncAgreementSelectsWithAiMessages` only.
 * Expected outcome: The attribute name.
 * Exceptions: None.
 */
const REMEMBERED_TOOLTIP_ATTRIBUTE = 'data-agreement-tooltip';

/**
 * Whether the AI messages box is checked.
 *
 * Purpose: Start and Apply send the choice.
 * When to use: The Start click, `readMatchOptionsUpdate`, and the dropdown sync.
 * Expected outcome: The checkbox's `checked` value, or `DEFAULT_AI_MESSAGES` when the control is missing.
 * Exceptions: None.
 */
export function readNewGameAiMessages(): boolean {
  const box = document.getElementById(AI_MESSAGES_CHECKBOX_ID);
  return box instanceof HTMLInputElement ? box.checked : DEFAULT_AI_MESSAGES;
}

/**
 * Locks or unlocks the agreement dropdowns from the AI messages box.
 *
 * Purpose: With AI messages off no agreement can be made, so the dropdowns cannot be used. Their values stay.
 * When to use: When either dialog opens or resets, on every change of the box, and after `lockOptionControls`.
 * Expected outcome: Each dropdown is disabled when the dialog is read-only or AI messages is off. While AI messages is off its tip is `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`, otherwise the tip it had. No value changes.
 * Exceptions: None.
 */
export function syncAgreementSelectsWithAiMessages(args: { readonly editable: boolean }): void {
  const aiMessages = readNewGameAiMessages();
  for (const id of Object.values(NEW_GAME_AGREEMENT_SELECT_IDS)) {
    const select = document.getElementById(id);
    if (!(select instanceof HTMLSelectElement)) continue;
    if (!select.hasAttribute(REMEMBERED_TOOLTIP_ATTRIBUTE)) {
      select.setAttribute(REMEMBERED_TOOLTIP_ATTRIBUTE, select.getAttribute('data-control-tooltip') ?? '');
    }
    select.disabled = agreementSelectsDisabled({ editable: args.editable, aiMessages });
    select.setAttribute(
      'data-control-tooltip',
      aiMessages ? (select.getAttribute(REMEMBERED_TOOLTIP_ATTRIBUTE) ?? '') : AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP,
    );
  }
}

/**
 * Links the AI messages box to the agreement dropdowns.
 *
 * Purpose: Changing the box updates the dropdowns at once.
 * When to use: Once when the new-game dialog is wired.
 * Expected outcome: One `change` listener on the box that calls `syncAgreementSelectsWithAiMessages` as editable. Nothing when the box is missing.
 * Exceptions: None.
 */
export function registerAiMessagesAgreementLink(): void {
  document.getElementById(AI_MESSAGES_CHECKBOX_ID)?.addEventListener('change', () => syncAgreementSelectsWithAiMessages({ editable: true }));
}
