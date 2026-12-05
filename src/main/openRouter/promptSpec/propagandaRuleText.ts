/**
 * The orders reply contract's paragraph for the `propaganda` field.
 *
 * Purpose: The reply asks every commander for one broadcast, and the wording lives in one place for both theaters.
 * When to use: Building the final JSON contract instruction in `promptContracts.ts`.
 * Expected outcome: One paragraph that differs only by the period noun.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import { PROPAGANDA_MAX_CHARS } from '../../../shared/commanderPropaganda';

/**
 * Builds the paragraph that explains the `propaganda` field.
 *
 * Purpose: Tells the commander to broadcast to its own people in one steady persona, without leaking plans.
 * When to use: Once per orders system prompt, directly after the `strategy` paragraph.
 * Expected outcome: The fixed paragraph, naming the character limit and the period.
 * Exceptions: None.
 */
export function buildPropagandaFieldParagraph(periodNoun: 'turn' | 'beat'): string {
  logTrace('propagandaRuleText buildPropagandaFieldParagraph', { periodNoun });
  return `The "propaganda" field is one short broadcast, at most ${PROPAGANDA_MAX_CHARS} characters, to the people of your own nation this ${periodNoun}. Speak as their leader, in one persona that fits your nation's history, culture, and way of speaking, and keep that persona from ${periodNoun} to ${periodNoun}. Give that persona a voice of its own, with its own sayings and images, not a generic call to the citizens. The Broadcasts section, when present, shows your recent broadcasts. Say something new each ${periodNoun} about what has just happened in the war. Never repeat or lightly reword one of those broadcasts, and do not open two in a row the same way. Rally your people and show them the war as you want them to see it. Every other AI commander can read it, so never reveal your plans or where your units are.`;
}
