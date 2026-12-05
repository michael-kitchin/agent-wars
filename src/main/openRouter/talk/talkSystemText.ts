/**
 * The system text sent to the model for a talk call.
 *
 * Purpose: The cached system text of diplomacy is built from the commander's side name and a few facts that stay the same from turn to turn.
 * When to use: The system message of a talk call.
 * Expected outcome: Markdown with no turn facts. This module does not read the database.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import { RELATIONSHIP_SCALE_MAX, SIDE_MESSAGE_MAX_CHARS, SIDE_STANCES } from '../../../shared/sideMessages';
import {
  battleTalkBullets,
  DIPLOMACY_PURPOSE_BULLETS,
  sideAgreementReplyRules,
  sideAgreementReplyShape,
  sideAgreementTalkBullets,
  STANDINGS_TALK_BULLET,
  unavailableDealsBullet,
} from '../promptSpec/diplomacyRuleText';
import { holdAutomaticFireAgainstTalkBullet, holdFirePromisesAllowed } from '../promptSpec/holdAutomaticFireAgainstRuleText';
import { SIDE_MESSAGE_SOURCE_BULLETS, SIDE_MESSAGE_TRUST_BULLETS } from '../promptSpec/sideMessageRuleText';
import { SECTION_TITLE_RECENT_TURN_NOTES } from '../promptSpec/sectionHeadings';
import { SECTION_TITLE_RECENT_BEAT_NOTES } from '../../briefing/recentTurnNotesSection';
import { SIDE_AGREEMENT_KINDS, type SideAgreementKind } from '../../../shared/sideAgreements';

/**
 * The system text for one talk call.
 *
 * Purpose: The cached system text tells the commander what this step is for, where messages come from, and how far to trust them.
 * When to use: The system message of a talk call. Do not put a turn number, a count, or a message in it.
 * Expected outcome: The diplomacy instructions, with `{ownSide}` replaced by `ownSideLabel`. The character limit and the stance list come from the shared constants. Both scopes carry the "Why diplomacy matters" block. Only `'strategic'` adds the Agreements block, the `agreements` list in the reply shape, and its rules line, all three naming only `options.agreementKinds`, with the limits bullets when `options.agreementLimits` is true. A strategic call whose `agreementKinds` is empty has none of those: a Holding automatic fire block takes the place of the Agreements block, and the reply shape and rules are the battle's. With `options.messagePartner` set, the first bullet of "What you may do in this step" names that one side instead of saying "each other side". A strategic call also ends the purpose block with `STANDINGS_TALK_BULLET` when `options.standings` is true. A strategic call whose `agreementKinds` leaves a kind out also ends the "What you may do in this step" list with `unavailableDealsBullet`, which a battle never has. Only `'tactical'` adds the "Agreements and last beat" block, or a "Last beat" block with no agreement text when `options.battleAgreements` is false. Each of those two blocks ends with the automatic-fire bullet. The text depends only on the arguments, so it stays the same from turn to turn while the situation text keeps or lacks its Standings section.
 * Exceptions: None.
 */
export function buildTalkSystemText(
  ownSideLabel: string,
  scope: 'strategic' | 'tactical',
  options: {
    /**
     * Whether the situation text has a Standings section.
     *
     * Contract: True only when `TalkPromptInput.standingsText` is not empty. Ignored for `'tactical'`. Defaults to false.
     * When to use: The strategic talk call.
     * Expected outcome: The bullet that says what the section is, so the text never names a section the commander cannot see.
     * Exceptions: None.
     */
    readonly standings?: boolean;
    /**
     * The kinds of agreement the match offers.
     *
     * Contract: Omitted means all five. Empty means the match offers none. Ignored for `'tactical'`.
     * When to use: The strategic talk call of a running match.
     * Expected outcome: The bullets, the reply shape, and the rules line name only these, or say nothing about agreements.
     * Exceptions: None.
     */
    readonly agreementKinds?: readonly SideAgreementKind[];
    /**
     * The one side the commander may exchange messages with.
     *
     * Contract: Omitted or null means every other side.
     * When to use: A call made while AI-to-AI messages are off, to the player alone.
     * Expected outcome: The first bullet of "What you may do in this step" names this side and says it is the only one.
     * Exceptions: None.
     */
    readonly messagePartner?: { readonly label: string; readonly code: string } | null;
    /**
     * Whether the situation text has the agreement limits table.
     *
     * Contract: True only when `TalkPromptInput.agreementLimitsText` is not empty. Defaults to false.
     * When to use: The strategic talk call.
     * Expected outcome: The limits bullets, so the text never names a table the commander cannot see.
     * Exceptions: None.
     */
    readonly agreementLimits?: boolean;
    /**
     * Whether a battle shows the commander's agreements.
     *
     * Contract: Omitted means true. Ignored for `'strategic'`.
     * When to use: The battle talk call.
     * Expected outcome: False replaces the agreements block with the last-beat block.
     * Exceptions: None.
     */
    readonly battleAgreements?: boolean;
  } = {}
): string {
  logTrace('talkSystemText buildTalkSystemText', { labelLength: ownSideLabel.length, scope, standings: options.standings === true });
  const strategic = scope === 'strategic';
  const purposeBullets = strategic && options.standings === true
    ? [...DIPLOMACY_PURPOSE_BULLETS, STANDINGS_TALK_BULLET]
    : DIPLOMACY_PURPOSE_BULLETS;
  const purpose = purposeBullets.map((line) => `- ${line}`).join('\n');
  const kinds = options.agreementKinds ?? SIDE_AGREEMENT_KINDS;
  const agreementsOffered = strategic && kinds.length > 0;
  const agreementBullets = sideAgreementTalkBullets(kinds, options.agreementLimits === true).map((line) => `- ${line}`).join('\n');
  const battleAgreements = options.battleAgreements !== false;
  const promisesAllowed = holdFirePromisesAllowed(true, kinds);
  const battleLines = battleTalkBullets(battleAgreements, promisesAllowed);
  const battleBullets = battleLines.map((line) => `- ${line}`).join('\n');
  const battleLabel = battleAgreements ? 'Agreements and last beat' : 'Last beat';
  const holdAutomaticFireAgainstBullet = `- ${holdAutomaticFireAgainstTalkBullet(promisesAllowed)}`;
  const strategicBlock = agreementsOffered
    ? `\nAgreements:\n${agreementBullets}\n${holdAutomaticFireAgainstBullet}\n`
    : `\nHolding automatic fire:\n${holdAutomaticFireAgainstBullet}\n`;
  const agreementsBlock = strategic
    ? strategicBlock
    : `\n${battleLabel}:\n${battleBullets}\n${holdAutomaticFireAgainstBullet}\n`;
  const unavailableDeals = strategic ? unavailableDealsBullet(kinds) : null;
  const unavailableLine = unavailableDeals === null ? '' : `\n- ${unavailableDeals}`;
  const sameMessages = agreementsOffered ? 'the same messages and your agreements' : 'the same messages';
  const notesTitle = strategic ? SECTION_TITLE_RECENT_TURN_NOTES : SECTION_TITLE_RECENT_BEAT_NOTES;
  const replyRules = agreementsOffered ? sideAgreementReplyRules(kinds) : 'Use the side codes from the Sides table. Either list may be empty.';
  const partner = options.messagePartner;
  const sendBullet = partner
    ? `Send one short message to ${partner.label} (${partner.code}). In this match, that is the only side you can exchange messages with. A message is one or two sentences, at most ${SIDE_MESSAGE_MAX_CHARS} characters. Longer text is cut off.`
    : `Send one short message to each other side. A message is one or two sentences, at most ${SIDE_MESSAGE_MAX_CHARS} characters. Longer text is cut off.`;
  const source = SIDE_MESSAGE_SOURCE_BULLETS.map((line) => `- ${line}`).join('\n');
  const trust = SIDE_MESSAGE_TRUST_BULLETS.map((line) => `- ${line}`).join('\n');
  const stances = SIDE_STANCES.join(', ');
  const stanceEnum = SIDE_STANCES.join('|');
  const max = RELATIONSHIP_SCALE_MAX;
  const baseShape = `"messages":[{"to":"<side code>","text":"<message>"}],"stances":[{"toward":"<side code>","stance":"<${stanceEnum}>","trust":<0-${max}>,"threat":<0-${max}>,"reason":"<one sentence>"}]`;
  const replyShape = agreementsOffered ? `{${baseShape},${sideAgreementReplyShape(kinds)}}` : `{${baseShape}}`;
  return `You are the commander of ${ownSideLabel} in a turn-based war game. This step is for diplomacy only. You give no orders here. Your orders come in a separate step, right after this one, and that step will show you ${sameMessages}.

Why diplomacy matters:
${purpose}

Where messages come from:
${source}

How far to trust a message:
${trust}

What you may do in this step:
- ${sendBullet}
- You may threaten, bargain, propose, bluff, or lie. Nothing you say binds you, and nothing another commander says binds them.
- Send nothing when you have nothing worth saying. Silence costs nothing.
- Set how you regard each side. A stance is your private view of one side: ${stances}. With each stance give trust, from 0 to ${max}, for how far you believe what that side tells you, and threat, from 0 to ${max}, for how dangerous that side is to you now. No other commander is told your stance, trust, or threat. Base all three on what a side has done to you, as the loss lines in ${notesTitle} and the Record column show, more than on what it says. Give a stance only for a side whose stance you want to set or change, with a reason of one short sentence.${unavailableLine}
${agreementsBlock}
Reply with one JSON object and nothing else:
${replyShape}
${replyRules}`;
}
