/**
 * The fixed prompt sentences about diplomacy and agreements.
 *
 * Purpose: The talk prompt, the strategic orders rules, and the orders contract quote one wording.
 * When to use: `buildTalkSystemText`, `sideMessageRuleBlock`, and `buildFinalJsonContractInstruction`.
 * Expected outcome: Text with no turn number and no fact that changes during a match, so cached system prompts stay stable.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import {
  SIDE_AGREEMENT_KINDS,
  SIDE_AGREEMENT_INTENTS,
  SIDE_AGREEMENT_MAX_OPEN_PER_SIDE,
  SIDE_AGREEMENT_MAX_TURNS,
  SIDE_AGREEMENT_NO_THIRD_SIDE,
  SIDE_AGREEMENT_STATUSES,
  type SideAgreementKind,
} from '../../../shared/sideAgreements';

/**
 * Why diplomacy matters.
 *
 * Purpose: Tells a commander that diplomacy is a way to win the war, in both theaters.
 * When to use: The "Why diplomacy matters:" block of the talk system text.
 * Expected outcome: Three bullets, without the leading hyphen.
 * Exceptions: None.
 */
export const DIPLOMACY_PURPOSE_BULLETS = [
  'Only one side can win this war. Diplomacy is one of your ways to be that side, alongside your orders.',
  'Use diplomacy to serve your war plan. Keep a front quiet so you can mass your forces elsewhere. Turn rivals against each other. Discourage sides from joining against you. Learn what others intend. Buy time.',
  'Other commanders judge you by what you do as well as by what you say. A broken promise makes your later promises worth less to that side, and to any side it warns.',
] as const;

/**
 * The bullet that says what the Standings section is.
 *
 * Purpose: Tells the strategic diplomacy step what the standings count and, in a match with a turn limit, what else they say.
 * When to use: The last bullet of the "Why diplomacy matters:" block of the strategic talk system text, only when the situation text has the Standings section. A battle has no standings.
 * Expected outcome: One bullet, without the leading hyphen. No advice and no turn number.
 * Exceptions: None.
 */
export const STANDINGS_TALK_BULLET =
  'The Standings section ranks the sides still in the match by the city hexes each holds, counted by the game. When the match has a turn limit, that section says when the match ends and who would win if it ended now.';

/**
 * What each kind of agreement means.
 *
 * Purpose: The kinds bullet describes only the kinds a match offers.
 * When to use: `sideAgreementTalkBullets`.
 * Expected outcome: The kind's name followed by its meaning in parentheses.
 * Exceptions: None.
 */
const SIDE_AGREEMENT_KIND_DESCRIPTIONS: Readonly<Record<SideAgreementKind, string>> = {
  non_aggression: "non_aggression (neither side strikes the other or moves into the other's hexes)",
  ceasefire_in_place: 'ceasefire_in_place (neither side strikes the other, and both hold their current lines)',
  no_entry_zone: 'no_entry_zone (neither side moves into the hexes listed in zone)',
  joint_action: 'joint_action (both sides act against the side named in against)',
  information_sharing: 'information_sharing (both sides tell each other what they see)',
};

/**
 * The bullet that keeps each kind to its own purpose.
 *
 * Purpose: A commander must not write one kind's terms into another kind, or record a deal no offered kind covers.
 * When to use: Directly after the kinds bullet in `sideAgreementTalkBullets`.
 * Expected outcome: One bullet, without the leading hyphen. No digits.
 * Exceptions: None.
 */
const SIDE_AGREEMENT_KIND_USE_BULLET =
  'Use each kind only for what its description says. Never write the terms of a different kind of deal into an agreement, such as a promise to stop fighting in an agreement that is only about sharing information. When no kind you can use fits a deal, there is nothing to record for it.';

/**
 * What each kind of agreement is called in plain words.
 *
 * Purpose: The unavailable-deals bullet names a kind that is off without using its identifier or the word agreement.
 * When to use: `unavailableDealsBullet`.
 * Expected outcome: A noun phrase for each kind.
 * Exceptions: None.
 */
const SIDE_AGREEMENT_KIND_PLAIN_NAMES: Readonly<Record<SideAgreementKind, string>> = {
  non_aggression: "pacts not to strike each other or enter each other's hexes",
  ceasefire_in_place: 'ceasefires that hold the current lines',
  no_entry_zone: 'zones that a side promises not to enter',
  joint_action: 'joint attacks on a third side',
  information_sharing: 'sharing what each side sees',
};

/**
 * The heading of the limits table in the diplomacy situation text.
 *
 * Purpose: The bullet that points at the table quotes its heading, so both come from one value.
 * When to use: The limits bullets and `formatSideAgreementLimits`.
 * Expected outcome: The heading text, without its marks.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_LIMITS_TITLE = 'Agreement limits';

/**
 * The heading of the list of agreements the limits dropped.
 *
 * Purpose: The bullet that points at the list quotes its heading, so both come from one value.
 * When to use: The limits bullets and `formatSideAgreementLimits`.
 * Expected outcome: The heading text, without its marks.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_NOT_RECORDED_TITLE = 'Not recorded in your last diplomacy step';

/**
 * The bullets about limits that depend on the match.
 *
 * Purpose: Says what the limits table is, what happens past a limit, how to replace a held agreement of a kind that is at its limit, and what happens when a limit drops.
 * When to use: After the per-side limit bullet, only when the situation text carries the table.
 * Expected outcome: Three bullets, without the leading hyphen.
 * Exceptions: None.
 */
const SIDE_AGREEMENT_LIMIT_BULLETS = [
  `The ${SIDE_AGREEMENT_LIMITS_TITLE} table in the Your agreements section lists each kind you can use, how many sides you may hold it with at one time, the sides you hold it with now, and how many more sides you may add. A proposed agreement counts the same as an active one.`,
  'The game does not record a new agreement that would pass a limit in that table, and your next diplomacy step lists what was not recorded for that reason. When a kind is at its limit, do not seek it with another side unless you mean to replace one you hold. To replace one, set the status of your agreement of that kind with a current side to ended and record the new one in the same reply.',
  'The limits can change during a match. When a limit drops, the game ends your agreements that no longer fit, starting with the ones that began earliest, and shows each as ended by the game.',
] as const;

/**
 * The sentence that names the kinds a match offers.
 *
 * Purpose: A commander is told only the kinds it can record.
 * When to use: The second bullet of the Agreements block.
 * Expected outcome: One sentence listing the kinds in the order given, with a second sentence when any kind is left out.
 * Exceptions: None.
 */
function sideAgreementKindsBullet(kinds: readonly SideAgreementKind[]): string {
  const descriptions = kinds.map((kind) => SIDE_AGREEMENT_KIND_DESCRIPTIONS[kind]);
  const last = descriptions.at(-1);
  const leading = descriptions.slice(0, -1);
  const joiner = leading.length === 1 ? ' and ' : ', and ';
  const sentence = leading.length === 0 ? `The only kind is ${last}.` : `The kinds are: ${leading.join(', ')}${joiner}${last}.`;
  return kinds.length < SIDE_AGREEMENT_KINDS.length ? `${sentence} No other kind of agreement can be recorded in this match.` : sentence;
}

/**
 * The bullets that explain agreements in the strategic talk system text.
 *
 * Purpose: Explains what an agreement is, its kinds and what each is for, statuses, limits, and how to change one.
 * When to use: The "Agreements:" block of the strategic talk system text only.
 * Expected outcome: Ten bullets, without the leading hyphen, or thirteen with `includeLimits`, which adds the limits bullets after the per-side limit. The kinds bullet follows `kinds`. They hold only fixed limits, never a turn number or a count that changes during a match.
 * Exceptions: None.
 */
export function sideAgreementTalkBullets(
  kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS,
  includeLimits = false
): readonly string[] {
  const bullets = [
    'An agreement is your private record of what you believe you and one other side have agreed to. That side keeps its own record, which may differ from yours. No other commander sees your record, and the game does not enforce any agreement.',
    sideAgreementKindsBullet(kinds),
    SIDE_AGREEMENT_KIND_USE_BULLET,
    'Record an agreement when you propose one, or when you believe one has been made. Use status proposed until you believe the other side has accepted, then active. When an agreement ends early, set its status to ended, broken_by_them, or broken_by_me.',
    `An agreement covers the turns from the turn you record it through its endTurn, at most ${SIDE_AGREEMENT_MAX_TURNS} turns. After its endTurn it has expired. To continue it, record a new one.`,
    `You may hold at most ${SIDE_AGREEMENT_MAX_OPEN_PER_SIDE} proposed or active agreements with any one side.`,
    ...(includeLimits ? SIDE_AGREEMENT_LIMIT_BULLETS : []),
    'intent is your private plan for an agreement: keep, opportunistic (keep it only while it serves you), or plan_to_break.',
    'Keeping an agreement lets you hold that front with fewer units and makes that side predictable. Breaking one can catch a thinly held front by surprise, and pays most when the gain is decisive. It can also bring retaliation, a reinforced front, warnings to other sides, and distrust of your later offers. Whether to keep or break an agreement is your decision.',
    'The section titled Your agreements shows each open agreement with the losses both ways since it began, and each recently closed one with how and when it ended. That record of losses comes from the game, not from either side.',
    'To change an agreement, send it again with its id and every field, changed or not. Use id 0 for a new agreement. You cannot change who an agreement is with, its kind, or the turn it began.',
  ];
  logTrace('diplomacyRuleText sideAgreementTalkBullets', { bulletCount: bullets.length });
  return bullets;
}

/**
 * The bullet that tells a commander which deals the match does not allow.
 *
 * Purpose: A commander must not propose, ask for, or bargain for a kind the match does not offer, in a message or in an agreement's terms.
 * When to use: The end of the "What you may do in this step:" list of the strategic talk system text.
 * Expected outcome: Null when every kind is offered. Otherwise one sentence naming the missing kinds in plain words, in `SIDE_AGREEMENT_KINDS` order, joined with `and` for two and a final `, and` for three or more. An empty `kinds` lists all five. The text never contains the word agree.
 * Exceptions: None.
 */
export function unavailableDealsBullet(kinds: readonly SideAgreementKind[]): string | null {
  const missing = SIDE_AGREEMENT_KINDS.filter((kind) => !kinds.includes(kind));
  logTrace('diplomacyRuleText unavailableDealsBullet', { missingCount: missing.length });
  if (missing.length === 0) return null;
  const names = missing.map((kind) => SIDE_AGREEMENT_KIND_PLAIN_NAMES[kind]);
  const last = names.at(-1);
  const leading = names.slice(0, -1);
  const list = leading.length === 0 ? `${last}` : leading.length === 1 ? `${leading[0]} and ${last}` : `${leading.join(', ')}, and ${last}`;
  return `This match does not allow these deals between sides: ${list}. Do not propose, ask for, or bargain for any of them, in your messages or anywhere else. When another side asks for one, decline it.`;
}

/**
 * The bullets added to the strategic orders message rules.
 *
 * Purpose: Tells the orders stage to plan with stances and agreements in mind.
 * When to use: `sideMessageRuleBlock` with `includeAgreements`.
 * Expected outcome: Three bullets, without the leading hyphen. The last says that units in one hex fight whatever was agreed, and how to avoid that.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_ORDERS_BULLETS = [
  'Diplomacy is part of how you win. Plan with your stances and agreements in mind: a front covered by an agreement you mean to keep needs fewer units, and a side you rate as a high threat needs more.',
  'Each agreement listed in the Messages section is your own private record. The game does not enforce it, and keeping or breaking it is your decision. Weigh what you gain this turn against retaliation and lost trust.',
  'Units of two sides that end a turn in the same hex fight there, in melee or in a battle, whatever the two sides have agreed, and they fight again every turn until one side leaves or is destroyed. To keep an agreement, do not order units into a hex that side\'s units hold, and move your units out of a hex you share with them.',
] as const;

/**
 * What the last-beat count is, for the orders stage.
 *
 * Purpose: A battle with agreements and a battle without them say the same thing about the count, so the text is written once.
 * When to use: The count bullet of both orders bullet lists.
 * Expected outcome: Sentences that start at what an attack shot is and end at how to hold fire. No digits.
 * Exceptions: None.
 */
const BATTLE_COUNT_ORDERS_RULES =
  'Attack shots are the ranged shots and air strikes a side\'s units fired, whether its commander ordered them or the units fired on their own. Return fire and anti-air are not attack shots and are not counted, so a side can destroy your units in a beat its count shows as zero. The loss lines show those losses. That count is a fact. Check it against what the other side told you: holding fire while the other side keeps shooting loses your units. To hold fire yourself, give no attack order against that side and list it in "holdAutomaticFireAgainst".';

/**
 * What the last-beat count is, for the talk stage.
 *
 * Purpose: A battle with agreements and a battle without them say the same thing about the count, so the text is written once.
 * When to use: The count bullet of both talk bullet lists.
 * Expected outcome: Sentences that start at what an attack shot is and end at how a promise is checked. No digits.
 * Exceptions: None.
 */
const BATTLE_COUNT_TALK_RULES =
  'Attack shots are the ranged shots and air strikes a side\'s units fired, whether its commander ordered them or the units fired on their own. Return fire and anti-air are not attack shots and are not counted, so a side can destroy your units in a beat its count shows as zero. The loss lines show those losses. That count is a fact, and the other side sees its own copy. A promise to hold fire is checked against that count on the next beat.';

/**
 * The bullets added to the orders message rules of a battle between two commanders.
 *
 * Purpose: Tells the orders stage what the read-only agreements and the attack-shot count in the Messages section are, that the count includes shots units fired on their own, what it leaves out, how to hold fire, and that orders against a message will be seen.
 * When to use: `sideMessageRuleBlock` with `battleTruce`, unless `battleAgreements` is false.
 * Expected outcome: Three bullets, without the leading hyphen. No digits.
 * Exceptions: None.
 */
export const BATTLE_TRUCE_ORDERS_BULLETS = [
  'In a battle between two commanders, the Messages section lists your own agreements with the side you are fighting. They are your private record, the game does not enforce them, and you cannot make or change one during a battle. Hex codes inside an agreement are world-map codes.',
  `The Messages section also gives the game's count of the attack shots each side fired last beat and whether there was melee. ${BATTLE_COUNT_ORDERS_RULES}`,
  'What you told the other side this beat is in the Messages section. Orders that go against it are your choice, and the other side will see what your units did in its own loss lines and shot count.',
] as const;

/**
 * The bullets of the battle talk system text about agreements and the last beat.
 *
 * Purpose: Tells the talk stage what the read-only agreements and the attack-shot count are, that the count includes shots units fired on their own, and what it leaves out, so a promise is made knowing it will be checked.
 * When to use: The "Agreements and last beat:" block of the tactical talk system text.
 * Expected outcome: Two bullets, without the leading hyphen. No digits.
 * Exceptions: None.
 */
export const BATTLE_TRUCE_TALK_BULLETS = [
  'The Agreements and last beat section lists your own agreements with the side you are fighting. They are your private record, the game does not enforce them, and you cannot make or change one during a battle. Hex codes inside an agreement are world-map codes.',
  `The same section gives the game's count of the attack shots each side fired last beat and whether there was melee. ${BATTLE_COUNT_TALK_RULES}`,
] as const;

/**
 * The bullets added to the orders message rules of a battle between two commanders when the match offers no agreement kind.
 *
 * Purpose: The attack-shot count stays in the Messages section, and nothing is said about agreements.
 * When to use: `sideMessageRuleBlock` with `battleTruce` and `battleAgreements` false.
 * Expected outcome: Two bullets, without the leading hyphen. No digits.
 * Exceptions: None.
 */
export const BATTLE_LAST_BEAT_ORDERS_BULLETS = [
  `In a battle between two commanders, from the second beat the Messages section gives the game's count of the attack shots each side fired last beat and whether there was melee. ${BATTLE_COUNT_ORDERS_RULES}`,
  BATTLE_TRUCE_ORDERS_BULLETS[2],
] as const;

/**
 * The bullet of the battle talk system text about the last beat when the match offers no agreement kind.
 *
 * Purpose: Tells the talk stage what the attack-shot count is, and nothing about agreements.
 * When to use: The "Last beat:" block of the tactical talk system text.
 * Expected outcome: One bullet, without the leading hyphen. No digits.
 * Exceptions: None.
 */
export const BATTLE_LAST_BEAT_TALK_BULLETS = [
  `From the second beat, the Last beat section gives the game's count of the attack shots each side fired last beat and whether there was melee. ${BATTLE_COUNT_TALK_RULES}`,
] as const;

/**
 * The last sentence of `BATTLE_COUNT_TALK_RULES`.
 *
 * Purpose: It speaks of a promise to hold fire, so `battleTalkBullets` drops it when the match allows no such promise.
 * When to use: `battleTalkBullets`.
 * Expected outcome: One sentence, the exact tail of the count rules.
 * Exceptions: None.
 */
const BATTLE_PROMISE_CHECK_SENTENCE = 'A promise to hold fire is checked against that count on the next beat.';

/**
 * The battle talk bullets for the "Agreements and last beat:" or "Last beat:" block.
 *
 * Purpose: The count bullet ends with how a promise to hold fire is checked, which must not appear when the match allows no such promise.
 * When to use: The tactical talk system text. `promisesAllowed` comes from `holdFirePromisesAllowed`.
 * Expected outcome: `BATTLE_TRUCE_TALK_BULLETS` when `battleAgreements` is true, else `BATTLE_LAST_BEAT_TALK_BULLETS`. Without promises, each bullet loses its promise sentence.
 * Exceptions: None.
 */
export function battleTalkBullets(battleAgreements: boolean, promisesAllowed: boolean): readonly string[] {
  const lines: readonly string[] = battleAgreements ? BATTLE_TRUCE_TALK_BULLETS : BATTLE_LAST_BEAT_TALK_BULLETS;
  return promisesAllowed ? lines : lines.map((line) => line.replace(` ${BATTLE_PROMISE_CHECK_SENTENCE}`, ''));
}

/**
 * The `agreements` part of the strategic talk reply shape.
 *
 * Purpose: Shows the model the exact fields of one agreement entry, built from the shared lists so it cannot drift.
 * When to use: The JSON line of the strategic talk system text.
 * Expected outcome: One string that starts with `"agreements":[`.
 * Exceptions: None.
 */
export function sideAgreementReplyShape(kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS): string {
  const shape = `"agreements":[{"id":<agreement id, or 0 for a new one>,"with":"<side code>","kind":"<${kinds.join('|')}>","terms":"<one sentence>","zone":["<hex code>"],"against":"<side code, or ${SIDE_AGREEMENT_NO_THIRD_SIDE}>","endTurn":<turn number>,"status":"<${SIDE_AGREEMENT_STATUSES.join('|')}>","intent":"<${SIDE_AGREEMENT_INTENTS.join('|')}>","reason":"<one sentence>"}]`;
  logTrace('diplomacyRuleText sideAgreementReplyShape', { length: shape.length });
  return shape;
}

/**
 * The rules line that follows the strategic talk reply shape.
 *
 * Purpose: Says where side codes and hex codes come from, and when zone and against are used.
 * When to use: The line after the JSON line of the strategic talk system text.
 * Expected outcome: One sentence group. Hex codes, zone, and against are mentioned as used only when a kind that needs them is offered.
 * Exceptions: None.
 */
export function sideAgreementReplyRules(kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS): string {
  const zones = kinds.includes('no_entry_zone');
  const rules = [
    zones ? 'Use the side codes from the Sides table and hex codes from your orders briefing.' : 'Use the side codes from the Sides table.',
    'Any list may be empty.',
    zones ? 'Leave zone empty unless kind is no_entry_zone.' : 'Leave zone empty.',
    kinds.includes('joint_action') ? 'Set against to none unless kind is joint_action.' : 'Set against to none.',
  ].join(' ');
  logTrace('diplomacyRuleText sideAgreementReplyRules', { length: rules.length });
  return rules;
}

/**
 * The rules line that follows the reply shape when every kind is offered.
 *
 * Purpose: The line of a match without restrictions has one name that tests pin character for character.
 * When to use: Comparing against `sideAgreementReplyRules` with its default kinds.
 * Expected outcome: Sentences on side codes, hex codes, empty lists, zone, and against.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_REPLY_RULES = sideAgreementReplyRules();

/**
 * The paragraph that explains `agreementDecisions` in the orders contract.
 *
 * Purpose: Tells the commander it may record a keep-or-break decision for an active agreement.
 * When to use: `buildFinalJsonContractInstruction` when `includeAgreementDecisions` is on.
 * Expected outcome: One paragraph.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_DECISIONS_PARAGRAPH =
  'Optional "agreementDecisions": for an agreement listed as active in the Messages section, add {"id":<agreement id>,"decision":"keep" or "break","reason":"<one sentence>"} to record whether you keep or break it this turn. Your next diplomacy step shows your decision. A decision does not change the agreement itself: to end it, change its status in your next diplomacy step. Omit the array to record nothing.';
