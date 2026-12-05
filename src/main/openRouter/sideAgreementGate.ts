/**
 * The switches that say how the game uses agreements.
 *
 * Purpose: The message rules, the Messages section, the orders contract text, the orders schema, and the engine's pact partner read all follow these switches, so they cannot disagree.
 * When to use: Building a strategic or tactical orders prompt or schema, and reading the pacts that steer engine choices.
 * Expected outcome: Agreements are made and decided on the world map while AI-to-AI messages are on and the match offers at least one kind. A battle makes and decides none, and shows them read-only under the same two conditions.
 * Exceptions: None.
 */

import { SIDE_AGREEMENT_KINDS, SIDE_AGREEMENT_PACT_KINDS, type SideAgreementKind } from '../../shared/sideAgreements';
import { logTrace } from '../logger';
import { readSideAgreementAvailability } from '../sideAgreements/sideAgreementAvailability';
import { areAiMessagesEnabled } from '../sideMessages/aiMessagesGate';
import { readSideMessageMode } from '../sideMessages/sideMessageModeGate';
import { holdFirePromisesAllowed, type HoldAutomaticFireAgainstWording } from './promptSpec/holdAutomaticFireAgainstRuleText';

/**
 * Tells whether the match offers any kind of agreement.
 *
 * Purpose: A match with every kind unavailable shows and asks for nothing about agreements.
 * When to use: The two gates below. It does not look at the talk stage.
 * Expected outcome: True when at least one kind is available, and when the limits cannot be read.
 * Exceptions: None.
 */
export function sideAgreementKindsOffered(): boolean {
  const availability = readSideAgreementAvailability();
  const offered = availability === null || availability.kinds.length > 0;
  logTrace('sideAgreementGate sideAgreementKindsOffered', { offered });
  return offered;
}

/**
 * The pact kinds a strategic orders prompt may name.
 *
 * Purpose: The campaign and operation rules mention only the pacts a commander can hold.
 * When to use: Building the rule blocks that explain how a pact steers the engine.
 * Expected outcome: Empty when agreements are not in use. Otherwise the pact kinds that are available, or both when the limits cannot be read.
 * Exceptions: None.
 */
export function offeredPactKinds(): readonly SideAgreementKind[] {
  if (!sideAgreementsEnabled('strategic')) return [];
  const availability = readSideAgreementAvailability();
  const kinds = availability === null ? SIDE_AGREEMENT_PACT_KINDS : SIDE_AGREEMENT_PACT_KINDS.filter((kind) => availability.kinds.includes(kind));
  logTrace('sideAgreementGate offeredPactKinds', { kinds });
  return kinds;
}

/**
 * Tells whether an orders consult for a mode makes and decides agreements.
 *
 * Purpose: Agreements are made in strategic talk and decided in strategic orders, so a battle makes and decides none and a run with AI-to-AI messages off ignores them.
 * When to use: Every place that adds agreement rules or an agreement field to an orders consult, and `readActivePactPartnerSeatIds` with `strategic`. A battle's read-only view follows `sideAgreementsShownInBattle`.
 * Expected outcome: True only when `mode` is `strategic`, `areAiMessagesEnabled()` is true, and `sideAgreementKindsOffered()` is true.
 * Exceptions: None.
 */
export function sideAgreementsEnabled(mode: 'strategic' | 'tactical'): boolean {
  const enabled = mode === 'strategic' && areAiMessagesEnabled() && sideAgreementKindsOffered();
  logTrace('sideAgreementGate sideAgreementsEnabled', { mode, enabled });
  return enabled;
}

/**
 * Tells whether a battle prompt shows the commander's agreements.
 *
 * Purpose: A battle prompt shows the commander's agreements with the side it is fighting, read-only. This does not add the agreement decisions field, which `sideAgreementsEnabled` still gates.
 * When to use: Adding the truce rules or the truce text to a prompt of a battle between two AI commanders.
 * Expected outcome: True only when `areAiMessagesEnabled()` and `sideAgreementKindsOffered()` are true.
 * Exceptions: None.
 */
export function sideAgreementsShownInBattle(): boolean {
  const shown = areAiMessagesEnabled() && sideAgreementKindsOffered();
  logTrace('sideAgreementGate sideAgreementsShownInBattle', { shown });
  return shown;
}

/**
 * How the orders contract words the automatic-fire list for this match.
 *
 * Purpose: The contract must not invite a promise to hold fire when AI-to-AI messages are off or the match offers no kind that stops fighting, and it
 * must name the section that shows the stored list.
 * When to use: Building an orders contract in either theater.
 * Expected outcome: `messagesSectionShown` is true unless the message mode is `off`, so it matches the section the orders situation writes. `promisesAllowed` from `holdFirePromisesAllowed` with the stored kinds, or
 * every kind when nothing is stored.
 * Exceptions: None.
 */
export function holdAutomaticFireAgainstWording(): HoldAutomaticFireAgainstWording {
  const availability = readSideAgreementAvailability();
  const kinds = availability === null ? SIDE_AGREEMENT_KINDS : availability.kinds;
  return {
    messagesSectionShown: readSideMessageMode() !== 'off',
    promisesAllowed: holdFirePromisesAllowed(areAiMessagesEnabled(), kinds),
  };
}
