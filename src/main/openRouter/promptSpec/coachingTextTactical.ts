/**
 * Tactical coaching items from tactical-prompt.md section 4, plus the context-block doctrine.
 *
 * Purpose: Battle consultations must not carry strategic win, production, or memory advice.
 * When to use: Only via `buildCoachingBullets` / `buildContextCoaching`.
 * Expected outcome: The beat coaching list, gated on air, naval, and the AI-only exit flag. The copy-or-route sentence stays the same when Best Options has no rows.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import { AIRLIFT_INFANTRY_CAPACITY } from '../../../shared/carrierCargoRules';
import { QUIET_BEATS_TO_END } from '../../../shared/tacticalQuietBeat';
import type { CoachingGates } from './coachingGates';
import { buildDoctrineBlock } from './doctrineText';
import { buildStrategyBlock } from './coachingTextStrategic';
import { isTalkStageEnabled } from '../commanderPoolRounds';
import { isBattleTalkEnabled } from '../talk/battleTalkGate';
import { readSideMessageMode } from '../../sideMessages/sideMessageModeGate';
import { sideAgreementsShownInBattle } from '../sideAgreementGate';
import { sideMessageRuleBlock } from './sideMessageRuleText';
import { buildOptionCopyOrRoutingBullet } from './optionCopyText';
import {
  SECTION_TITLE_AIR_AND_NAVAL_UNITS,
  SECTION_TITLE_CALLBACKS_AND_MESSAGES,
  SECTION_TITLE_USING_THE_BRIEFING,
} from './subsectionHeadings';

/**
 * Engage-priority, doctrine, and message guidance for the tactical context block.
 *
 * Purpose: Battle prompts keep a single engage priority instead of the five strategic goals.
 * When to use: `buildContextCoaching` in tactical mode.
 * Expected outcome: The priority, the strategy list, the doctrine block, and the message rules, which are left out with no blank line while nobody can exchange messages. Balanced adds its own block. A battle between two commanders (`includeExitBattle`) adds the truce bullets to the message rules while the talk stage is enabled, and leaves the agreement text out of them unless `sideAgreementsShownInBattle` is true.
 * Exceptions: None.
 */
export function buildTacticalContextCoaching(gates: CoachingGates): string {
  const doctrine = buildDoctrineBlock(gates.doctrine ?? 'balanced', gates.campaignEnabled === true);
  logTrace('promptSpec buildTacticalContextCoaching', { doctrineBlock: doctrine.length > 0 });
  const doctrineLine = doctrine.length > 0 ? `\n${doctrine}` : '';
  const messageRules = sideMessageRuleBlock({
    talkStageEnabled: isTalkStageEnabled(),
    battleTruce: gates.includeExitBattle === true && isBattleTalkEnabled(),
    battleAgreements: sideAgreementsShownInBattle(),
    onePartner: readSideMessageMode() === 'human_only',
  });
  return [TACTICAL_PRIORITY_BLOCK, `${buildStrategyBlock('tactical')}${doctrineLine}`, messageRules].filter((part) => part.length > 0).join('\n');
}

/**
 * Battle coaching sections.
 *
 * Purpose: Orders Guidance prints these as subsections. The flat bullet list is their concatenation.
 * When to use: `buildCoachingSections` in tactical mode.
 * Expected outcome: Using the Briefing, then Air and Naval Units when the roster has them, then Callbacks and Messages. No home-region, production, or memory coaching.
 * Exceptions: None.
 */
export function buildTacticalCoachingSections(gates: CoachingGates): readonly { readonly title: string; readonly bullets: readonly string[] }[] {
  logTrace('promptSpec buildTacticalCoachingSections', { ...gates });
  const airAndNaval: string[] = [];
  if (gates.hasAirUnits) airAndNaval.push(AIR_STRIKE_BULLET);
  if (gates.hasNavalUnits) airAndNaval.push(SEALIFT_BULLET);
  const callbacks = [
    CALLBACK_BULLET,
    UNCONSULTED_BEAT_BULLET,
    ...(gates.includeExitBattle === true ? [exitBattleBullet(isBattleTalkEnabled())] : []),
  ];
  return [
    {
      title: SECTION_TITLE_USING_THE_BRIEFING,
      bullets: [
        tempoBullet(gates.hasAirUnits),
        STANDING_ORDERS_INERT_BULLET,
        buildOptionCopyOrRoutingBullet(gates, 'this-beat', 'sub-unit'),
        REACH_BULLET,
      ],
    },
    { title: SECTION_TITLE_AIR_AND_NAVAL_UNITS, bullets: airAndNaval },
    { title: SECTION_TITLE_CALLBACKS_AND_MESSAGES, bullets: callbacks },
  ].filter((section) => section.bullets.length > 0);
}

/**
 * Section-4 tactical bullets for the current gates.
 *
 * Purpose: Same membership test as strategic, with battle substitutions.
 * When to use: `buildCoachingBullets` in tactical mode.
 * Expected outcome: The section bullets, in section order. No home-region, production, memory, or assign_order coaching.
 * Exceptions: None.
 */
export function buildTacticalCoachingBullets(gates: CoachingGates): readonly string[] {
  logTrace('promptSpec buildTacticalCoachingBullets', { ...gates });
  return buildTacticalCoachingSections(gates).flatMap((section) => section.bullets);
}

/**
 * Single engage priority for the tactical context block.
 *
 * Purpose: Regional win wording in a beat sends the model chasing territory it cannot reach.
 * When to use: `buildTacticalContextCoaching`.
 * Expected outcome: One priority line.
 * Exceptions: None.
 */
const TACTICAL_PRIORITY_BLOCK =
  '- Your priority is to engage enemy forces and inflict losses when advantageous';

/**
 * Fire every beat; shots cost no movement.
 *
 * Purpose: Same tempo rule as strategic, with beat nouns.
 * When to use: Always in tactical coaching.
 * Expected outcome: Names an air-strike row only when an air sub-unit exists. Tells the model to skip a row whose Odds show Kill below 50% and Loss at least 50%, and not to invent a target. Mentions that firing does not use the move.
 * Exceptions: None.
 */
function tempoBullet(hasAirUnits: boolean): string {
  const listed = hasAirUnits
    ? 'Copy a listed shot, including an air-strike row, from Best Options'
    : 'Copy a listed shot from Best Options';
  return `- ${listed} unless its Odds show Kill below 50% and Loss at least 50%. An em dash is not that case. A shot resolves before movement and does not use the move. Do not invent a target.`;
}

/**
 * Standing orders do not move sub-units in battle.
 *
 * Purpose: A sub-unit with a move option and no order is idle for the beat.
 * When to use: Always in tactical coaching.
 * Expected outcome: Mentions that standing orders do not move sub-units.
 * Exceptions: None.
 */
const STANDING_ORDERS_INERT_BULLET =
  '- Standing orders do not move sub-units in battle, so a sub-unit with a move option and no order is idle for the beat.';

/**
 * A too-far destination is clamped, not rejected.
 *
 * Purpose: Ordering a far cell advances the sub-unit rather than failing, but does not teleport it.
 * When to use: Always in tactical coaching.
 * Expected outcome: Mentions clamping to the first reachable leg, and the hold when that shortened step would leave a cell the sub-unit can already shoot from.
 * Exceptions: None.
 */
const REACH_BULLET =
  "- A destination beyond this beat's point budget is clamped to the first reachable leg. When that shortened step is not the ordered cell and the sub-unit can already shoot, the move is dropped unless the step enters a cell that holds an enemy.";

/**
 * Air strikes reach the whole battle, once.
 *
 * Purpose: The strategic strike radius does not apply; strike or ferry to an intact airport, not both.
 * When to use: When the opponent has air sub-units.
 * Expected outcome: Strike any cell in the footprint or ferry to an airport cell; cannot do both.
 * Exceptions: None.
 */
const AIR_STRIKE_BULLET =
  `- An air sub-unit may strike or drop anywhere in the footprint, or ferry one hop to an intact airport cell. It carries up to ${AIRLIFT_INFANTRY_CAPACITY} infantry sub-units, and a drop lands all of them. A drop onto a cell fortified by the other side is illegal. It cannot strike and drop, or drop and ferry, in the same beat.`;

/**
 * Sealift still works inside the footprint.
 *
 * Purpose: Included only when the naval status section is present.
 * When to use: When the opponent has naval sub-units.
 * Expected outcome: Mentions Naval Transport Status and embark / transport_move / disembark.
 * Exceptions: None.
 */
const SEALIFT_BULLET =
  '- Sealift (when Naval Transport Status is present): issue embark / transport_move / disembark in orders[] as needed; while embarked, explicit_move and disembark both clear cargo and march in one action.';

/**
 * Callbacks use sub-unit ids and die with the battle.
 *
 * Purpose: Strategic unit ids are not valid in a beat, and leftover subscriptions would fire on the wrong roster.
 * When to use: Always in tactical coaching.
 * Expected outcome: Sub-unit ids, replace-whole-list including omit/[] clear, and cleared when the battle ends.
 * Exceptions: None.
 */
const CALLBACK_BULLET =
  '- Unit-scoped callbacks use sub-unit ids; the response replaces the entire subscription list, so omit the array or send [] to clear every subscription this beat; all of them are also cleared when the battle ends. An empty Active Callbacks table means you have no self-chosen triggers; under event-driven policy only engine-forced consultations remain unless you subscribe now.';

/**
 * An unconsulted beat is a beat the model did not act in.
 *
 * Purpose: Under event-driven policy the model is asked when a subscribed event fires or the engine forces a consult. Standing orders do not move sub-units, so a skipped beat is idle.
 * When to use: Always in tactical coaching.
 * Expected outcome: Consulted when a subscribed event fires or when the engine forces a consultation; otherwise the sub-units issued nothing.
 * Exceptions: None.
 */
const UNCONSULTED_BEAT_BULLET =
  '- The model is consulted when a subscribed event fires or when the engine forces a consultation; a beat it is not consulted for is a beat in which its sub-units issued nothing.';

/**
 * Tells an AI-only commander when to leave the battle.
 *
 * Purpose: The beat still resolves this reply's orders. The flag only asks to end the battle afterward.
 * When to use: `buildTacticalCoachingSections` when `includeExitBattle` is true.
 * Expected outcome: When to set the flag, that a missing or false flag stays in the battle, that two flags or `QUIET_BEATS_TO_END` quiet beats end it, and that both sides stay in the same world-map hex afterward. With `talkEnabled`, an agreement to stop fighting is also a reason to set it, because only talk can make one.
 * Exceptions: None.
 */
function exitBattleBullet(talkEnabled: boolean): string {
  const agreed = talkEnabled ? 'when you and the other commander have agreed to stop fighting, ' : '';
  return `- Set exitBattle to true ${agreed}when your side has an overwhelming numerical advantage, or when you have no order you can legally give. Set it to false otherwise. The battle ends after a beat in which both commanders set it. It also ends on its own after ${QUIET_BEATS_TO_END} beats in a row with no shots, no melee, and no unit moving closer to the enemy. A battle that ends in either way leaves both sides' units in the same world-map hex, where they fight again next turn unless one side moves out. Either ending still destroys every world-map unit, on both sides, that has fewer than half of its sub-units left, so holding fire until the battle ends does not save a unit that has already lost more than half. Orders in this reply still resolve for this beat.`;
}

