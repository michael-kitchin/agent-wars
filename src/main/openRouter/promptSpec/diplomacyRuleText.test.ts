/**
 * The fixed diplomacy sentences.
 *
 * Purpose: System prompts are cached, so none of this text may name a turn.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE_AGREEMENT_INTENTS, SIDE_AGREEMENT_KINDS, SIDE_AGREEMENT_STATUSES } from '../../../shared/sideAgreements';
import {
  BATTLE_LAST_BEAT_ORDERS_BULLETS,
  BATTLE_LAST_BEAT_TALK_BULLETS,
  BATTLE_TRUCE_ORDERS_BULLETS,
  BATTLE_TRUCE_TALK_BULLETS,
  DIPLOMACY_PURPOSE_BULLETS,
  SIDE_AGREEMENT_LIMITS_TITLE,
  SIDE_AGREEMENT_ORDERS_BULLETS,
  SIDE_AGREEMENT_REPLY_RULES,
  sideAgreementReplyRules,
  sideAgreementReplyShape,
  sideAgreementTalkBullets,
  STANDINGS_TALK_BULLET,
  unavailableDealsBullet,
} from './diplomacyRuleText';

test('no bullet names a turn by number', () => {
  const all = [...DIPLOMACY_PURPOSE_BULLETS, STANDINGS_TALK_BULLET, ...sideAgreementTalkBullets(), ...SIDE_AGREEMENT_ORDERS_BULLETS];
  for (const bullet of all) assert.doesNotMatch(bullet, /turn \d/);
});

test('the standings bullet is one line of its own, outside the purpose bullets both theaters share', () => {
  assert.equal(STANDINGS_TALK_BULLET.startsWith('-'), false);
  assert.equal(STANDINGS_TALK_BULLET.includes('\n'), false);
  assert.equal((DIPLOMACY_PURPOSE_BULLETS as readonly string[]).includes(STANDINGS_TALK_BULLET), false);
  assert.equal(
    STANDINGS_TALK_BULLET,
    'The Standings section ranks the sides still in the match by the city hexes each holds, counted by the game. When the match has a turn limit, that section says when the match ends and who would win if it ended now.'
  );
});

test('the talk bullets name every kind, and the reply shape lists every status and intent', () => {
  const talk = sideAgreementTalkBullets().join('\n');
  for (const kind of SIDE_AGREEMENT_KINDS) assert.ok(talk.includes(kind), kind);
  const shape = sideAgreementReplyShape();
  for (const word of [...SIDE_AGREEMENT_STATUSES, ...SIDE_AGREEMENT_INTENTS]) assert.ok(shape.includes(word), word);
});

test('the orders bullets say units in one hex fight whatever was agreed', () => {
  assert.equal(SIDE_AGREEMENT_ORDERS_BULLETS.length, 3);
  assert.ok(SIDE_AGREEMENT_ORDERS_BULLETS.some((bullet) => bullet.includes('whatever the two sides have agreed')));
});

test('the battle bullets say the shot count includes fire units took on their own', () => {
  assert.equal(BATTLE_TRUCE_ORDERS_BULLETS.length, 3);
  assert.equal(BATTLE_TRUCE_TALK_BULLETS.length, 2);
  for (const bullets of [BATTLE_TRUCE_ORDERS_BULLETS, BATTLE_TRUCE_TALK_BULLETS]) {
    const text = bullets.join('\n');
    assert.equal(text.includes('a side ordered'), false);
    assert.ok(text.includes('fired on their own'));
    assert.doesNotMatch(text, /\d/);
  }
  assert.ok(BATTLE_TRUCE_ORDERS_BULLETS.join('\n').includes(
    'holding fire while the other side keeps shooting loses your units. To hold fire yourself, give no attack order against that side and list it in "holdAutomaticFireAgainst".',
  ));
});

test('with no arguments the talk bullets are the ten bullets for all five kinds', () => {
  const bullets = sideAgreementTalkBullets();
  assert.equal(bullets.length, 10);
  for (const kind of SIDE_AGREEMENT_KINDS) assert.ok(bullets[1]!.includes(kind), kind);
  assert.equal(bullets[1]!.includes('No other kind'), false);
  assert.equal(bullets.some((bullet) => bullet.includes(SIDE_AGREEMENT_LIMITS_TITLE)), false);
});

test('the limits bullets follow the per-side limit and stay short', () => {
  const bullets = sideAgreementTalkBullets(SIDE_AGREEMENT_KINDS, true);
  assert.equal(bullets.length, 13);
  const at = bullets.findIndex((bullet) => bullet.startsWith('You may hold at most'));
  const added = bullets.slice(at + 1, at + 4);
  assert.deepEqual(bullets.filter((bullet) => !added.includes(bullet)), sideAgreementTalkBullets());
  assert.ok(added[0]!.includes(SIDE_AGREEMENT_LIMITS_TITLE));
  assert.ok(bullets.at(-1)!.startsWith('To change an agreement'));
  for (const bullet of bullets) assert.ok(bullet.length <= 600, `${bullet.length} ${bullet}`);
  for (const bullet of added) {
    assert.ok(bullet.length <= 400, `${bullet.length} ${bullet}`);
    assert.doesNotMatch(bullet, /turn \d/);
  }
});

test('the kinds bullet names only the kinds in use', () => {
  const only = sideAgreementTalkBullets(['non_aggression']);
  assert.ok(only[1]!.startsWith('The only kind is non_aggression'), only[1]);
  assert.ok(only[1]!.endsWith('No other kind of agreement can be recorded in this match.'), only[1]);
  for (const kind of SIDE_AGREEMENT_KINDS.filter((value) => value !== 'non_aggression')) {
    assert.equal(only.some((bullet) => bullet.includes(kind)), false, kind);
  }
  assert.ok(sideAgreementTalkBullets(['non_aggression', 'joint_action'])[1]!.startsWith("The kinds are: non_aggression (neither side strikes the other or moves into the other's hexes) and joint_action ("));
});

test('the reply shape and its rules follow the kinds in use', () => {
  assert.ok(sideAgreementReplyShape(['non_aggression', 'joint_action']).includes('<non_aggression|joint_action>'));
  assert.equal(sideAgreementReplyRules(['non_aggression']), 'Use the side codes from the Sides table. Any list may be empty. Leave zone empty. Set against to none.');
  assert.equal(sideAgreementReplyRules(), SIDE_AGREEMENT_REPLY_RULES);
  assert.equal(
    SIDE_AGREEMENT_REPLY_RULES,
    'Use the side codes from the Sides table and hex codes from your orders briefing. Any list may be empty. Leave zone empty unless kind is no_entry_zone. Set against to none unless kind is joint_action.'
  );
});

test('the last-beat bullets say nothing about agreements', () => {
  for (const bullet of [...BATTLE_LAST_BEAT_ORDERS_BULLETS, ...BATTLE_LAST_BEAT_TALK_BULLETS]) {
    assert.equal(bullet.toLowerCase().includes('agreement'), false, bullet);
  }
});

test('the last-beat count bullets promise the count only from the second beat', () => {
  // With no kind offered, the first beat has no truce text at all, so no section may be promised for it.
  assert.ok(BATTLE_LAST_BEAT_ORDERS_BULLETS[0].startsWith('In a battle between two commanders, from the second beat the Messages section gives'));
  assert.ok(BATTLE_LAST_BEAT_TALK_BULLETS[0].startsWith('From the second beat, the Last beat section gives'));
});

test('the last-beat orders bullets keep the shot count rules and the way to hold fire', () => {
  assert.ok(BATTLE_LAST_BEAT_ORDERS_BULLETS[0].includes('"holdAutomaticFireAgainst"'));
  assert.ok(BATTLE_LAST_BEAT_ORDERS_BULLETS[0].includes('Return fire and anti-air are not attack shots'));
  assert.equal(BATTLE_LAST_BEAT_ORDERS_BULLETS[1], BATTLE_TRUCE_ORDERS_BULLETS[2]);
});

test('the use-only-for-purpose bullet follows the kinds bullet', () => {
  const bullets = sideAgreementTalkBullets();
  assert.equal(
    bullets[2],
    'Use each kind only for what its description says. Never write the terms of a different kind of deal into an agreement, such as a promise to stop fighting in an agreement that is only about sharing information. When no kind you can use fits a deal, there is nothing to record for it.'
  );
});

test('the second limits bullet tells the commander how to replace a held agreement', () => {
  const bullets = sideAgreementTalkBullets(SIDE_AGREEMENT_KINDS, true);
  assert.ok(
    bullets.includes(
      'The game does not record a new agreement that would pass a limit in that table, and your next diplomacy step lists what was not recorded for that reason. When a kind is at its limit, do not seek it with another side unless you mean to replace one you hold. To replace one, set the status of your agreement of that kind with a current side to ended and record the new one in the same reply.'
    )
  );
});

test('the unavailable-deals bullet lists only the kinds the match does not offer', () => {
  assert.equal(unavailableDealsBullet(SIDE_AGREEMENT_KINDS), null);
  const sharing = unavailableDealsBullet(['information_sharing'])!;
  assert.ok(
    sharing.startsWith(
      "This match does not allow these deals between sides: pacts not to strike each other or enter each other's hexes, ceasefires that hold the current lines, zones that a side promises not to enter, and joint attacks on a third side. Do not propose"
    ),
    sharing
  );
  assert.equal(sharing.includes('sharing what each side sees'), false);
  assert.ok(sharing.endsWith('Do not propose, ask for, or bargain for any of them, in your messages or anywhere else. When another side asks for one, decline it.'));
  const none = unavailableDealsBullet([])!;
  assert.ok(none.includes('pacts not to strike each other or enter each other\'s hexes, ceasefires that hold the current lines, zones that a side promises not to enter, joint attacks on a third side, and sharing what each side sees.'), none);
  const two = unavailableDealsBullet(['non_aggression', 'ceasefire_in_place', 'no_entry_zone'])!;
  assert.ok(two.includes('deals between sides: joint attacks on a third side and sharing what each side sees. Do not'), two);
  const one = unavailableDealsBullet(SIDE_AGREEMENT_KINDS.filter((kind) => kind !== 'joint_action'))!;
  assert.ok(one.includes('deals between sides: joint attacks on a third side. Do not'), one);
  for (const text of [sharing, none, two, one]) assert.equal(text.includes('agree'), false, text);
});
