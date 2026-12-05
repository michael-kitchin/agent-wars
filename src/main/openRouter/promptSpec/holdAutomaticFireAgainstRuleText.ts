/**
 * What the orders contract and the talk system text say about automatic fire and `holdAutomaticFireAgainst`.
 *
 * Purpose: A commander can only keep a promise to hold fire when it knows the engine fires for it and how to stop that.
 * When to use: Building the final JSON contract of an orders consult, or a talk system text, in either theater.
 * Expected outcome: Prompt text only. Nothing is read or stored.
 * Exceptions: None.
 */

import type { SideAgreementKind } from '../../../shared/sideAgreements';
import { logTrace } from '../../logger';
import { SECTION_TITLE_MESSAGES } from './sectionHeadings';
import { SECTION_TITLE_SIDE_RECORDS } from './sideSectionHeadings';

/**
 * The agreement kinds whose purpose is to stop the two sides firing at each other.
 *
 * Purpose: A promise to hold fire is one of these deals in all but name, so it may be offered only when the match allows one of them.
 * When to use: `holdFirePromisesAllowed`.
 * Expected outcome: `non_aggression` and `ceasefire_in_place`.
 * Exceptions: None.
 */
const FIRE_STOPPING_AGREEMENT_KINDS: readonly SideAgreementKind[] = ['non_aggression', 'ceasefire_in_place'];

/**
 * Whether a commander may promise another side to hold fire.
 *
 * Purpose: When the match allows no deal to stop fighting, the prompts must not invite a promise that the unavailable-deals rule forbids.
 * When to use: Choosing the wording of the contract paragraph and the talk bullet.
 * Expected outcome: True when AI-to-AI messages are on and `offeredKinds` includes a kind in `FIRE_STOPPING_AGREEMENT_KINDS`.
 * Exceptions: None.
 */
export function holdFirePromisesAllowed(aiToAiMessagesOn: boolean, offeredKinds: readonly SideAgreementKind[]): boolean {
  const allowed = aiToAiMessagesOn && offeredKinds.some((kind) => FIRE_STOPPING_AGREEMENT_KINDS.includes(kind));
  logTrace('holdAutomaticFireAgainstRuleText holdFirePromisesAllowed', { aiToAiMessagesOn, offeredKindCount: offeredKinds.length, allowed });
  return allowed;
}

/**
 * What the contract paragraph may say about why a side is listed and where the list is shown.
 *
 * Contract: `promisesAllowed` comes from `holdFirePromisesAllowed`. `messagesSectionShown` picks the section that shows the stored list.
 * When to use: `buildHoldAutomaticFireAgainstParagraph`.
 * Expected outcome: Two flags read once per contract.
 * Exceptions: None.
 */
export interface HoldAutomaticFireAgainstWording {
  /**
   * Whether a listing may keep an agreement or a promise to hold fire.
   *
   * Contract: False when AI-to-AI messages are off or the match offers no kind that stops fighting.
   * When to use: The two sentences about when to list a side and when to take it off.
   * Expected outcome: True keeps the agreement-or-promise wording; false says a listing is the commander's own choice.
   * Exceptions: None.
   */
  readonly promisesAllowed: boolean;
  /**
   * Whether the orders situation has a Messages section.
   *
   * Contract: True unless nobody can exchange messages in the match. The orders situation shows the stored list in its Messages section when true and in its Side Records section when false.
   * When to use: The last sentence but one, which names that section.
   * Expected outcome: The matching section title.
   * Exceptions: None.
   */
  readonly messagesSectionShown: boolean;
}

/**
 * The wording of a match with AI-to-AI messages on and every agreement kind offered.
 *
 * Purpose: The default for callers and tests that do not read the match.
 * When to use: `buildHoldAutomaticFireAgainstParagraph` with no wording argument.
 * Expected outcome: Promises allowed, list shown under Messages.
 * Exceptions: None.
 */
const DEFAULT_HOLD_FIRE_WORDING: HoldAutomaticFireAgainstWording = { promisesAllowed: true, messagesSectionShown: true };

/**
 * The contract paragraph for the optional field.
 *
 * Purpose: States both halves: automatic fire stops at a listed side, and every other kind of fire does not. It ties a
 * listing to an agreement or a promise when the match allows one, so a commander does not give up its shots at sides it is fighting.
 * When to use: Once in every orders contract.
 * Expected outcome: One line. `periodNoun` names the turn or the beat the commander may not be consulted for. With
 * `wording.promisesAllowed` false, a listing is the commander's own choice and the text names no agreement or promise. The stored list is
 * said to show in the Messages section, or in the Side Records section when `wording.messagesSectionShown` is false.
 * Exceptions: None.
 */
export function buildHoldAutomaticFireAgainstParagraph(periodNoun: 'turn' | 'beat', wording: HoldAutomaticFireAgainstWording = DEFAULT_HOLD_FIRE_WORDING): string {
  logTrace('holdAutomaticFireAgainstRuleText buildHoldAutomaticFireAgainstParagraph', { periodNoun, ...wording });
  const listWhen = wording.promisesAllowed
    ? 'List a side only to keep an agreement or a promise to hold fire toward it.'
    : 'List a side only when you choose to leave its units alone.';
  const removeWhen = wording.promisesAllowed
    ? 'Take a side off the list when that agreement ends or the side attacks you.'
    : 'Take a side off the list when the side attacks you.';
  const listSection = wording.messagesSectionShown ? SECTION_TITLE_MESSAGES : SECTION_TITLE_SIDE_RECORDS;
  return `Optional "holdAutomaticFireAgainst": a list of side codes from the Sides table. Your units hold automatic fire against every side in this list. Automatic fire is this: a unit of yours that has a legal shot and no attack order from you fires on its own at the nearest enemy, also on a ${periodNoun} you are not consulted for. Against a listed side it does not. The one exception is a world-map hex that also holds a unit of a side you have not listed: automatic fire can pick that hex, and its hits can fall on units of a listed side there. Only automatic fire stops: your units still return fire, they still fight units in the same hex or cell, and an attack you order against a listed side still fires. ${listWhen} A listed side can still fire at your units on its own, so listing a side you are fighting, or every side, gives up shots and protects nothing. ${removeWhen} Against every other side, the nearest enemy is not always the best target, so keep ordering your own attacks. The list is stored and holds on the world map and in battles until you change it. A list of codes replaces the stored list. Send ["none"] to stop holding automatic fire against every side. Omit the field or send an empty list to keep the stored list. The ${listSection} section shows the stored list when it is not empty. You cannot list Neutral or your own side.`;
}

/**
 * The talk system text bullet about automatic fire.
 *
 * Purpose: A promise to hold fire made while talking is only kept when the orders step sets the list. When the match allows no deal to
 * stop fighting, the bullet says the list is not something to offer.
 * When to use: The last bullet of the agreements block of both talk system texts, without the leading hyphen. `promisesAllowed` comes
 * from `holdFirePromisesAllowed`.
 * Expected outcome: One line with no turn fact, so the system text stays the same between calls of one match.
 * Exceptions: None.
 */
export function holdAutomaticFireAgainstTalkBullet(promisesAllowed: boolean): string {
  const middle = promisesAllowed
    ? 'A promise to hold fire is kept only when your orders give no attack against that side and list it in "holdAutomaticFireAgainst".'
    : 'You can stop that against a side by listing it in "holdAutomaticFireAgainst", but this match allows no deal to stop fighting, so do not offer or trade that as a promise.';
  return `Your units fire on their own at the nearest enemy in range when you give them no attack order. ${middle} You set that list in your orders step, not here. The Holding automatic fire section, when present, shows the sides you hold automatic fire against.`;
}
