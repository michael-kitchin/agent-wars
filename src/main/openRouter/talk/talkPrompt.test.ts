/**
 * The talk prompt's system text and situation text.
 *
 * Purpose: The system text stays free of turn facts, and the situation text nests and quotes messages safely.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/talkPrompt.test.js`.
 * Expected outcome: The phrases and headings below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE_AGREEMENT_KINDS, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE, SIDE_AGREEMENT_MAX_TURNS } from '../../../shared/sideAgreements';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../../shared/seatIds';
import { SIDE_STANCES } from '../../../shared/sideMessages';
import { buildCityHexStandingsBody } from '../cityHexStandingsText';
import {
  BATTLE_TRUCE_TALK_BULLETS,
  DIPLOMACY_PURPOSE_BULLETS,
  SIDE_AGREEMENT_REPLY_RULES,
  sideAgreementTalkBullets,
  STANDINGS_TALK_BULLET,
  unavailableDealsBullet,
} from '../promptSpec/diplomacyRuleText';
import { holdAutomaticFireAgainstTalkBullet } from '../promptSpec/holdAutomaticFireAgainstRuleText';
import { sideStatusWithCityHexes } from '../../testSupport/knockoutStatusFixtures';
import { assertHeadingsNest, assertNoTripleBlankLines, headingOutline } from '../../testSupport/promptOutlineHelpers';
import { buildTalkSituationText, type TalkPromptInput, type TalkPromptSide } from './talkPrompt';
import { formatSideAgreementLimits } from './sideAgreementLimitText';
import { buildTalkSystemText } from './talkSystemText';

const own: TalkPromptSide = {
  code: 'a1',
  label: 'Iberia',
  isOwn: true,
  outTurn: null,
  stance: null,
  stanceReason: null,
  trust: null,
  threat: null,
  record: null,
};

const other: TalkPromptSide = {
  code: 'h1',
  label: 'France',
  isOwn: false,
  outTurn: null,
  stance: 'wary',
  stanceReason: 'Massing',
  trust: 3,
  threat: 1,
  record: null,
};

const quiet: TalkPromptSide = {
  code: 'a2',
  label: 'Britain',
  isOwn: false,
  outTurn: null,
  stance: null,
  stanceReason: null,
  trust: null,
  threat: null,
  record: null,
};

function input(extra: Partial<TalkPromptInput> = {}): TalkPromptInput {
  return {
    ownSideLabel: 'Iberia',
    turnNumber: 4,
    battle: null,
    sides: [own, other, quiet],
    lastStrategy: 'Hold the coast.',
    recentTurnsSection: '',
    threads: [
      {
        sideCode: 'h1',
        lines: [
          { turnNumber: 2, fromOwnSide: false, text: 'Leave "Iberia" alone.', isNew: false, messageId: 1 },
          { turnNumber: 3, fromOwnSide: true, text: 'I will stay out.', isNew: true, messageId: 2 },
        ],
      },
      { sideCode: 'a2', lines: [] },
    ],
    agreements: null,
    broadcasts: null,
    ...extra,
  };
}

test('the system text names the side, the limit, the trust rules, and the stance basis, and has no other digits', () => {
  const text = buildTalkSystemText('Iberia', 'tactical');
  assert.match(text, /commander of Iberia/);
  assert.match(text, /280/);
  for (const stance of SIDE_STANCES) assert.match(text, new RegExp(stance));
  const digitRuns = text.match(/\d+/g) ?? [];
  assert.ok(digitRuns.every((run) => run === '280' || run === '0' || run === '4'), digitRuns.join(','));
  assert.equal(digitRuns.filter((run) => run === '280').length, 1);
  assert.match(text, /trust, from 0 to 4/);
  assert.match(text, /threat, from 0 to 4/);
  assert.match(text, /"trust":<0-4>,"threat":<0-4>/);
  assert.match(text, /No other commander is told your stance, trust, or threat/);
  assert.match(text, /a human player or another AI model/);
  assert.match(text, /may or may not be telling the truth/);
  assert.match(text, /may or may not have your interests in mind/);
  assert.match(text, /written by the commander of one of the other sides/);
  assert.match(text, /A loss line in Recent Turn Notes, or in Recent Beat Notes during a battle, is a fact reported by the game/);
  assert.match(text, /Base all three on what a side has done to you, as the loss lines in Recent Beat Notes and the Record column show, more than on what it says/);
  assert.match(buildTalkSystemText('Iberia', 'strategic'), /as the loss lines in Recent Turn Notes and the Record column show/);
});

test('the situation text nests, marks one new line, and quotes safely', () => {
  const text = buildTalkSituationText(input());
  assert.equal(text.split('### With').length - 1, 2);
  assert.equal(text.split(' (new)').length - 1, 1);
  assert.equal(text.split('- No messages yet.').length - 1, 1);
  assert.match(text, /Leave 'Iberia' alone/);
  assert.equal(text.includes('"Iberia"'), false);
  assertHeadingsNest(headingOutline(text));
});

test('the Sides table has a Record column only when a side has a record', () => {
  const plain = buildTalkSituationText(input());
  assert.ok(plain.includes('| Side | Code | Status | Your stance |'));
  assert.equal(plain.includes('Record'), false);
  const withRecord = buildTalkSituationText(input({ sides: [own, { ...other, record: 'Record, turn 3: no losses either way.' }, quiet] }));
  assert.ok(withRecord.includes('| Side | Code | Status | Your stance | Record |'));
  assert.ok(withRecord.includes('| France | h1 | Active | wary (trust 3, threat 1): Massing | Record, turn 3: no losses either way. |'));
  assert.ok(withRecord.includes('| Britain | a2 | Active | not set | - |'));
  assert.ok(withRecord.includes('| Iberia (you) | a1 | Active | - | - |'));
});

test('a battle input names the beat and the opponent', () => {
  const text = buildTalkSituationText(input({ battle: { beatNumber: 2, opponentLabel: 'France', opponentCode: 'a2' } }));
  assert.match(text, /battle beat 2/);
  assert.match(text, /You are fighting France in this battle/);
  assert.match(text, /During a battle you can write only to the side you are fighting, code a2, and set your stance only toward that side\./);
});

test('a stance with a missing score prints not reported in its place', () => {
  const text = buildTalkSituationText(input({ sides: [own, { ...other, trust: 3, threat: null }, quiet] }));
  assert.ok(text.includes('| France | h1 | Active | wary (trust 3, threat not reported): Massing |'), text);
});

test('the strategic system text explains agreements and allows only the fixed limits as digits', () => {
  const text = buildTalkSystemText('Iberia', 'strategic');
  const allowed = new Set(['280', '0', '4', String(SIDE_AGREEMENT_MAX_TURNS), String(SIDE_AGREEMENT_MAX_OPEN_PER_SIDE)]);
  const digitRuns = text.match(/\d+/g) ?? [];
  assert.ok(digitRuns.every((run) => allowed.has(run)), digitRuns.join(','));
  assert.match(text, /Why diplomacy matters:/);
  for (const bullet of DIPLOMACY_PURPOSE_BULLETS) assert.ok(text.includes(bullet));
  assert.match(text, /\nAgreements:\n/);
  for (const bullet of sideAgreementTalkBullets()) assert.ok(text.includes(bullet));
  assert.ok(text.includes('"agreements":['));
  assert.ok(text.includes(SIDE_AGREEMENT_REPLY_RULES));
  assert.match(text, /that step will show you the same messages and your agreements\./);
  assert.doesNotMatch(text, /turn \d/);
});

test('the battle system text keeps the purpose block and has no agreement text', () => {
  const text = buildTalkSystemText('Iberia', 'tactical');
  assert.match(text, /Why diplomacy matters:/);
  for (const bullet of DIPLOMACY_PURPOSE_BULLETS) assert.ok(text.includes(bullet));
  for (const absent of ['Agreements:', '"agreements"', 'no_entry_zone', 'your agreements']) assert.equal(text.includes(absent), false, absent);
  assert.match(text, /that step will show you the same messages\./);
  assert.match(text, /Use the side codes from the Sides table\. Either list may be empty\.$/);
  assert.match(text, /"reason":"<one sentence>"}]}\nUse the side codes/);
});

test('the situation text prints Your agreements after the Sides table only when the ledger is not null', () => {
  const withLedger = buildTalkSituationText(input({ agreements: [] }));
  assert.ok(withLedger.includes('## Your agreements\n- None.'));
  assert.ok(withLedger.indexOf('## Sides') < withLedger.indexOf('## Your agreements'));
  assert.ok(withLedger.indexOf('## Your agreements') < withLedger.indexOf('## Your last plan'));
  assert.equal(buildTalkSituationText(input()).includes('## Your agreements'), false);
});

test('a battle prints its truce text between the sides and the last plan', () => {
  const battle = { beatNumber: 2, opponentLabel: 'France', opponentCode: 'a2', truceText: 'TRUCE-TEXT' };
  const text = buildTalkSituationText(input({ battle }));
  assert.ok(text.includes('## Agreements and last beat\nTRUCE-TEXT'), text);
  assert.ok(text.indexOf('## Sides') < text.indexOf('## Agreements and last beat'));
  assert.ok(text.indexOf('## Agreements and last beat') < text.indexOf('## Your last plan'));
  const none = buildTalkSituationText(input({ battle: { ...battle, truceText: null } }));
  assert.equal(none.includes('## Agreements and last beat'), false);
});

test('only the battle system text explains the agreements and last beat section', () => {
  const tactical = buildTalkSystemText('Iberia', 'tactical');
  assert.ok(tactical.includes('\nAgreements and last beat:\n'));
  for (const bullet of BATTLE_TRUCE_TALK_BULLETS) assert.ok(tactical.includes(`- ${bullet}`));
  assert.ok(tactical.includes('as the loss lines in Recent Beat Notes and the Record column show'), 'a battle names its notes by beat');
  assert.equal(buildTalkSystemText('Iberia', 'strategic').includes('Agreements and last beat:'), false);
});

test('both system texts end the agreements block with the automatic-fire bullet', () => {
  const strategic = buildTalkSystemText('Iberia', 'strategic');
  const tactical = buildTalkSystemText('Iberia', 'tactical');
  const bullet = `- ${holdAutomaticFireAgainstTalkBullet(true)}`;
  assert.ok(strategic.includes(`- ${sideAgreementTalkBullets().at(-1)}\n${bullet}\n\nReply with`), strategic);
  assert.ok(tactical.includes(`- ${BATTLE_TRUCE_TALK_BULLETS.at(-1)}\n${bullet}\n\nReply with`), tactical);
});

test('the situation text shows the held-fire section directly before the last plan, only when there is text', () => {
  const text = buildTalkSituationText(input({ holdAutomaticFireAgainstText: 'HOLD-TEXT' }));
  assert.ok(text.includes('## Holding automatic fire\nHOLD-TEXT\n\n## Your last plan'), text);
  assertHeadingsNest(headingOutline(text));
  const without = buildTalkSituationText(input());
  assert.equal(buildTalkSituationText(input({ holdAutomaticFireAgainstText: null })), without);
  assert.equal(without.includes('## Holding automatic fire'), false);
});

/**
 * A standings body for two sides in a match with a turn limit.
 *
 * Purpose: The section cases need the same text the reader would hand the builder.
 * When to use: The standings cases below.
 * Expected outcome: The table and paragraphs from `buildCityHexStandingsBody`.
 * Exceptions: None.
 */
function standingsBody(): string {
  return buildCityHexStandingsBody({
    status: {
      share: 0.9,
      own: sideStatusWithCityHexes(AI_SEAT_IDS[0], 'Iberia', 1),
      enemies: [sideStatusWithCityHexes(HUMAN_SEAT_ID, 'France', 1)],
    },
    victory: { rule: 'most_city_hexes_at_turn_limit', turnLimit: 30 },
    turnNumber: 4,
  });
}

test('the standings bullet ends the purpose block only on the world map and only when the section is shown', () => {
  const lastPurpose = `- ${DIPLOMACY_PURPOSE_BULLETS.at(-1)}\n`;
  const shown = buildTalkSystemText('Iberia', 'strategic', { standings: true });
  assert.ok(shown.includes(`${lastPurpose}- ${STANDINGS_TALK_BULLET}\n\nWhere messages come from:`), shown);
  const hidden = buildTalkSystemText('Iberia', 'strategic');
  assert.ok(hidden.includes(`${lastPurpose}\nWhere messages come from:`), hidden);
  assert.equal(buildTalkSystemText('Iberia', 'strategic', { standings: false }), hidden);
  assert.equal(shown.replace(`- ${STANDINGS_TALK_BULLET}\n`, ''), hidden);
  assert.equal(buildTalkSystemText('Iberia', 'tactical', { standings: true }), buildTalkSystemText('Iberia', 'tactical'));
  assert.equal(buildTalkSystemText('Iberia', 'tactical').includes(STANDINGS_TALK_BULLET), false);
});

test('the situation text prints the standings between the sides and the agreements', () => {
  const body = standingsBody();
  const text = buildTalkSituationText(input({ agreements: [], standingsText: body }));
  assert.ok(text.includes(`## Standings\n${body}\n\n## Your agreements`), text);
  assert.ok(text.indexOf('## Sides') < text.indexOf('## Standings'));
  assertHeadingsNest(headingOutline(text));
  assertNoTripleBlankLines(text);
  assert.equal(headingOutline(text).filter((line) => line === '## Standings').length, 1);
  const lines = text.split('\n');
  const heading = lines.indexOf('## Standings');
  assert.equal(lines[heading - 1], '');
  assert.equal(lines[heading + 1], '| Place | Side | Code | City hexes |');
  assert.equal(lines[lines.indexOf('## Sides') + 1]!.startsWith('| Side |'), true);
});

test('without standings text the situation text is what it was without the field', () => {
  const without = buildTalkSituationText(input({ agreements: [] }));
  assert.equal(buildTalkSituationText(input({ agreements: [], standingsText: null })), without);
  assert.equal(without.includes('## Standings'), false);
});

test('all five kinds and no limits is the default system text', () => {
  assert.equal(
    buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [...SIDE_AGREEMENT_KINDS], agreementLimits: false }),
    buildTalkSystemText('Iberia', 'strategic')
  );
});

test('the system text offers only the kinds in use', () => {
  const text = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: ['non_aggression', 'information_sharing'] });
  assert.ok(text.includes('<non_aggression|information_sharing>'), text);
  assert.equal(text.includes('joint_action'), false);
});

test('the limits bullets are lines of the Agreements block and leave its layout intact', () => {
  const text = buildTalkSystemText('Iberia', 'strategic', { agreementLimits: true });
  for (const bullet of sideAgreementTalkBullets(SIDE_AGREEMENT_KINDS, true)) assert.ok(text.includes(`\n- ${bullet}\n`), bullet);
  assert.ok(text.includes('\n\nAgreements:\n'), text);
  assert.ok(text.includes('\n\nReply with one JSON object'), text);
  assertNoTripleBlankLines(text);
});

test('the limits table and the dropped list sit inside the Your agreements section', () => {
  const agreementLimitsText = formatSideAgreementLimits({
    rows: [{ kind: 'non_aggression', cap: 1, partnerSeatIds: [HUMAN_SEAT_ID], freeCount: 0, onePerSide: true }],
    otherSides: [{ seatId: HUMAN_SEAT_ID, label: 'France', code: 'h1' }],
    note: { turnNumber: 3, entries: [{ cause: 'over_limit', kind: 'non_aggression', counterpartSeatId: HUMAN_SEAT_ID, cap: 1 }] },
  });
  const text = buildTalkSituationText(input({ agreements: [], agreementLimitsText }));
  assert.ok(text.includes('## Your agreements\n- None.\n\n### Agreement limits\nYou have'), text);
  const outline = headingOutline(text);
  const positions = ['## Your agreements', '### Agreement limits', '### Not recorded in your last diplomacy step', '## Your last plan'].map((heading) => outline.indexOf(heading));
  assert.ok(positions.every((position, index) => position !== -1 && (index === 0 || position > positions[index - 1]!)), outline.join('\n'));
  assertHeadingsNest(outline);
  assertNoTripleBlankLines(text);
  const lines = text.split('\n');
  assert.equal(lines[lines.indexOf('## Your last plan') - 1], '');
});

test('without limits text the situation text is what it was without the field', () => {
  assert.equal(buildTalkSituationText(input({ agreements: [], agreementLimitsText: null })), buildTalkSituationText(input({ agreements: [] })));
});

test('with no kind offered the strategic system text says nothing about agreements', () => {
  const text = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [], agreementLimits: true });
  assert.ok(text.includes('Holding automatic fire:'), text);
  assert.ok(text.includes('the same messages.'), text);
  assert.equal(text.toLowerCase().includes('agreement'), false, text);
  const lines = text.split('\n');
  const label = lines.indexOf('Holding automatic fire:');
  assert.equal(lines[label - 1], '');
  assert.ok(lines[label + 1]!.startsWith('- '));
  assert.equal(lines[lines.indexOf('Reply with one JSON object and nothing else:') - 1], '');
  assertNoTripleBlankLines(text);
});

test('a battle with no agreement kind explains the last beat only', () => {
  const text = buildTalkSystemText('Iberia', 'tactical', { battleAgreements: false });
  assert.ok(text.includes('Last beat:'), text);
  assert.equal(text.toLowerCase().includes('agreement'), false, text);
  assert.equal(text.includes('count of the attack shots'), true);
  const lines = text.split('\n');
  const label = lines.indexOf('Last beat:');
  assert.equal(lines[label - 1], '');
  assert.ok(lines[label + 1]!.startsWith('- '));
  assertNoTripleBlankLines(text);
});

test('a battle with no agreement kind heads its truce text Last beat', () => {
  const battle = { beatNumber: 2, opponentLabel: 'France', opponentCode: 'a2', truceText: 'X', agreementsShown: false };
  const text = buildTalkSituationText(input({ battle, agreements: null }));
  assert.ok(text.includes('## Last beat\nX'), text);
  assert.equal(text.includes('## Agreements and last beat'), false);
  const lines = text.split('\n');
  assert.equal(lines[lines.indexOf('## Last beat') - 1], '');
  assertHeadingsNest(headingOutline(text));
  assertNoTripleBlankLines(text);
});

test('a situation text with broadcasts places Broadcasts directly before Messages and nests its headings', () => {
  const broadcasts = '## Broadcasts\nEach commander writes propaganda.\n\n### Yours\n- Turn 3: "Hold fast."';
  const text = buildTalkSituationText(input({ broadcasts }));
  assert.ok(text.includes(`\n\n${broadcasts}\n\n## Messages\n\n### With `), text);
  assert.ok(text.indexOf('## Your last plan') < text.indexOf('## Broadcasts'));
  assertHeadingsNest(headingOutline(text));
  assertNoTripleBlankLines(text);
});

test('a situation text without broadcasts has no Broadcasts heading', () => {
  assert.equal(buildTalkSituationText(input()).includes('Broadcasts'), false);
});

test('a strategic system text ends its what-you-may-do list with the unavailable-deals bullet only when a kind is left out', () => {
  const limited = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: ['information_sharing'] });
  const bullet = unavailableDealsBullet(['information_sharing'])!;
  assert.ok(limited.includes(`\n- ${bullet}\n\nAgreements:\n`), limited);
  const lines = limited.split('\n');
  const list = lines.indexOf('What you may do in this step:');
  assert.equal(lines.indexOf(`- ${bullet}`) > list, true);
  assert.equal(lines.slice(list + 1, lines.indexOf(`- ${bullet}`)).includes(''), false);
  assertNoTripleBlankLines(limited);
  assert.equal(buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [...SIDE_AGREEMENT_KINDS] }).includes('This match does not allow'), false);
  assert.equal(buildTalkSystemText('Iberia', 'strategic').includes('This match does not allow'), false);
  assert.equal(buildTalkSystemText('Iberia', 'tactical', { agreementKinds: ['information_sharing'] }).includes('This match does not allow'), false);
  const none = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [] });
  assert.ok(none.includes('sharing what each side sees.'), none);
  assert.equal(none.toLowerCase().includes('agreement'), false, none);
});

test('a match with no kind that stops fighting asks for no promise to hold fire in either system text', () => {
  for (const scope of ['strategic', 'tactical'] as const) {
    for (const agreementKinds of [[], ['information_sharing', 'joint_action']] as const) {
      const text = buildTalkSystemText('Iberia', scope, { agreementKinds: [...agreementKinds] });
      assert.ok(text.includes(`- ${holdAutomaticFireAgainstTalkBullet(false)}`), text);
      assert.equal(text.includes('A promise to hold fire'), false, text);
    }
    const withCeasefire = buildTalkSystemText('Iberia', scope, { agreementKinds: ['ceasefire_in_place'] });
    assert.ok(withCeasefire.includes(`- ${holdAutomaticFireAgainstTalkBullet(true)}`), withCeasefire);
  }
});
