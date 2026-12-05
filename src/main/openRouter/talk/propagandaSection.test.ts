/**
 * The Broadcasts section shown to commanders.
 *
 * Purpose: A commander reads its own recent broadcasts and each rival AI commander's, at the heading level its prompt needs.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/propagandaSection.test.js`.
 * Expected outcome: The layout, the line wording, and the choice of rivals match the contract.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../../shared/seatIds';
import { playerIdCodeFor } from '../../../shared/unitIds';
import { upsertCommanderPropaganda, type CommanderPropagandaRow } from '../../gameDb/commanderPropagandaStore';
import { gameDbOps } from '../../gameDb/dbConnection';
import { withFourSideMatch } from '../../testSupport/withFourSideMatch';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';
import { formatPropagandaSection, readPropagandaSectionText } from './propagandaSection';

const seatA = AI_SEAT_IDS[0];
const seatB = AI_SEAT_IDS[1];
const seatC = AI_SEAT_IDS[2];

test('a section at level 1 lists own and rival broadcasts oldest first, with battle beats and single quotes', () => {
  const text = formatPropagandaSection({
    headingLevel: 1,
    own: [
      { turnNumber: 4, beatNumber: 0, scope: 'strategic', body: 'Our mountains have never bowed to an invader.' },
      { turnNumber: 5, beatNumber: 2, scope: 'tactical', body: 'They said "never".' },
    ],
    rivals: [{ label: 'Britain', code: 'a2', lines: [{ turnNumber: 5, beatNumber: 0, scope: 'strategic', body: 'Hold the line.' }] }],
  });
  assert.equal(
    text,
    [
      '# Broadcasts',
      "Each commander writes propaganda for its own people. A rival's broadcast is a claim, not a fact reported by the game, and it is not addressed to you.",
      '',
      '## Yours',
      '- Turn 4: "Our mountains have never bowed to an invader."',
      "- Turn 5, battle beat 2: \"They said 'never'.\"",
      '',
      '## Britain (a2)',
      '- Turn 5: "Hold the line."',
    ].join('\n')
  );
});

test('no own broadcast but a rival one gives None yet under Yours', () => {
  const text = formatPropagandaSection({
    headingLevel: 1,
    own: [],
    rivals: [{ label: 'Britain', code: 'a2', lines: [{ turnNumber: 1, beatNumber: 0, scope: 'strategic', body: 'Hi.' }] }],
  });
  assert.ok(text?.includes('## Yours\n- None yet.\n\n## Britain (a2)'));
});

test('no broadcast at all gives no section', () => {
  assert.equal(formatPropagandaSection({ headingLevel: 1, own: [], rivals: [{ label: 'Britain', code: 'a2', lines: [] }] }), null);
});

test('a section at level 2 uses ## and ###', () => {
  const text = formatPropagandaSection({
    headingLevel: 2,
    own: [{ turnNumber: 1, beatNumber: 0, scope: 'strategic', body: 'Hi.' }],
    rivals: [{ label: 'Britain', code: 'a2', lines: [{ turnNumber: 1, beatNumber: 0, scope: 'strategic', body: 'Yo.' }] }],
  });
  assert.ok(text?.startsWith('## Broadcasts\n'));
  assert.ok(text?.includes('\n### Yours\n'));
  assert.ok(text?.includes('\n### Britain (a2)\n'));
});

/**
 * Builds one stored broadcast row for a strategic turn.
 *
 * Purpose: The reader cases need known seats, turns, and bodies.
 * When to use: Inside `withFourSideMatch`.
 * Expected outcome: A row on the world map at `turnNumber`.
 * Exceptions: None.
 */
function strategicRow(seatId: string, turnNumber: number, body: string): CommanderPropagandaRow {
  return { seatId, scope: 'strategic', turnNumber, battleId: '', beatNumber: 0, body };
}

test('the reader shows the rival newest three and the commander own one', () => {
  withFourSideMatch('aw-propaganda-section-', () => {
    for (let turn = 1; turn <= 4; turn += 1) upsertCommanderPropaganda(gameDbOps, strategicRow(seatB, turn, `rival ${turn}`));
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatA, 4, 'mine'));
    const text = readPropagandaSectionText({ seatId: seatA, battle: null, headingLevel: 1 }) ?? '';
    assert.ok(text.includes('- Turn 4: "mine"'));
    assert.ok(!text.includes('rival 1'));
    assert.ok(text.indexOf('rival 2') < text.indexOf('rival 3'));
    assert.ok(text.includes('rival 4'));
    assert.ok(text.includes(`(${playerIdCodeFor(seatB)})`));
  });
});

test('a human seat never appears and a knocked-out AI seat does not appear', () => {
  withFourSideMatch('aw-propaganda-section-seats-', () => {
    upsertCommanderPropaganda(gameDbOps, strategicRow(HUMAN_SEAT_ID, 1, 'human words'));
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatB, 1, 'out words'));
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatC, 1, 'active words'));
    gameDbOps.run('UPDATE seats SET out_turn = 1 WHERE seat_id = ?', [seatB]);
    const text = readPropagandaSectionText({ seatId: seatA, battle: null, headingLevel: 1 }) ?? '';
    assert.ok(!text.includes('human words'));
    assert.ok(!text.includes('out words'));
    assert.ok(text.includes('active words'));
  });
});

test('a commander with no broadcasts and no rival broadcasts gets no section', () => {
  withFourSideMatch('aw-propaganda-section-none-', () => {
    assert.equal(readPropagandaSectionText({ seatId: seatA, battle: null, headingLevel: 1 }), null);
  });
});

test('in a battle only the opponent AI commander broadcasts show beside the commander own', () => {
  withFourSideMatch('aw-propaganda-section-battle-', () => {
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatB, 1, 'opponent words'));
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatC, 1, 'bystander words'));
    upsertCommanderPropaganda(gameDbOps, strategicRow(seatA, 1, 'my words'));
    const battle = { battleId: 'b1', leadPartyId: seatA, opposingPartyId: seatB } as unknown as TacticalBattleSnapshot;
    const text = readPropagandaSectionText({ seatId: seatA, battle, headingLevel: 2 }) ?? '';
    assert.ok(text.includes('my words'), text);
    assert.ok(text.includes('opponent words'), text);
    assert.ok(!text.includes('bystander words'), text);
    const versusHuman = { battleId: 'b2', leadPartyId: seatA, opposingPartyId: HUMAN_SEAT_ID } as unknown as TacticalBattleSnapshot;
    const humanText = readPropagandaSectionText({ seatId: seatA, battle: versusHuman, headingLevel: 2 }) ?? '';
    assert.ok(humanText.includes('my words'));
    assert.ok(!humanText.includes('opponent words') && !humanText.includes('bystander words'), humanText);
  });
});
