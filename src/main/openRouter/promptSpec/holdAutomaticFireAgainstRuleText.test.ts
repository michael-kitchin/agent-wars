/**
 * The orders contract paragraph for the automatic-fire list.
 * Run with: node dist/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHoldAutomaticFireAgainstParagraph, holdAutomaticFireAgainstTalkBullet, holdFirePromisesAllowed } from './holdAutomaticFireAgainstRuleText';

test('the field paragraph is one line that names the field and the clear word', () => {
  const paragraph = buildHoldAutomaticFireAgainstParagraph('turn');
  assert.ok(paragraph.startsWith('Optional "holdAutomaticFireAgainst": '));
  assert.ok(paragraph.includes('["none"]'));
  assert.equal(paragraph.includes('\n'), false);
});

test('the field paragraph names the period of the consult', () => {
  const turn = buildHoldAutomaticFireAgainstParagraph('turn');
  const beat = buildHoldAutomaticFireAgainstParagraph('beat');
  assert.ok(turn.includes('also on a turn you are not consulted for'));
  assert.ok(beat.includes('also on a beat you are not consulted for'));
});

test('the field paragraph says a shared world-map hex can still be fired on', () => {
  assert.ok(buildHoldAutomaticFireAgainstParagraph('turn').includes(
    'The one exception is a world-map hex that also holds a unit of a side you have not listed: automatic fire can pick that hex, and its hits can fall on units of a listed side there.'
  ));
});

test('the talk bullet is one line that names the field and carries no list marker', () => {
  for (const promisesAllowed of [true, false]) {
    const bullet = holdAutomaticFireAgainstTalkBullet(promisesAllowed);
    assert.ok(bullet.includes('"holdAutomaticFireAgainst"'));
    assert.equal(bullet.startsWith('-'), false);
    assert.equal(bullet.includes('\n'), false);
  }
  assert.ok(holdAutomaticFireAgainstTalkBullet(true).includes('A promise to hold fire is kept only when'));
  assert.ok(holdAutomaticFireAgainstTalkBullet(false).includes('this match allows no deal to stop fighting, so do not offer or trade that as a promise.'));
});

test('the field paragraph ties a listing to an agreement and says what it costs', () => {
  const paragraph = buildHoldAutomaticFireAgainstParagraph('turn');
  assert.ok(paragraph.includes(
    'List a side only to keep an agreement or a promise to hold fire toward it. A listed side can still fire at your units on its own, so listing a side you are fighting, or every side, gives up shots and protects nothing.'
  ));
  assert.ok(paragraph.includes('Take a side off the list when that agreement ends or the side attacks you.'));
});

test('without promises the field paragraph makes a listing the commander\'s own choice', () => {
  const ownChoice = buildHoldAutomaticFireAgainstParagraph('turn', { promisesAllowed: false, messagesSectionShown: true });
  assert.ok(ownChoice.includes('List a side only when you choose to leave its units alone.'));
  assert.ok(ownChoice.includes('Take a side off the list when the side attacks you.'));
  assert.equal(ownChoice.includes('agreement'), false);
  assert.equal(ownChoice.includes('promise'), false);
  const withPromises = buildHoldAutomaticFireAgainstParagraph('turn');
  assert.equal(withPromises, buildHoldAutomaticFireAgainstParagraph('turn', { promisesAllowed: true, messagesSectionShown: true }));
  assert.ok(withPromises.includes('an agreement or a promise'));
});

test('the field paragraph names the section that shows the stored list', () => {
  assert.ok(buildHoldAutomaticFireAgainstParagraph('turn').includes('The Messages section shows the stored list when it is not empty.'));
  const messagesOff = buildHoldAutomaticFireAgainstParagraph('beat', { promisesAllowed: false, messagesSectionShown: false });
  assert.ok(messagesOff.includes('The Side Records section shows the stored list when it is not empty.'));
  assert.equal(messagesOff.includes('Messages section'), false);
});

test('a promise to hold fire needs AI messages and a kind that stops fighting', () => {
  assert.equal(holdFirePromisesAllowed(true, ['non_aggression']), true);
  assert.equal(holdFirePromisesAllowed(true, ['ceasefire_in_place', 'joint_action']), true);
  assert.equal(holdFirePromisesAllowed(true, ['information_sharing', 'joint_action', 'no_entry_zone']), false);
  assert.equal(holdFirePromisesAllowed(true, []), false);
  assert.equal(holdFirePromisesAllowed(false, ['non_aggression', 'ceasefire_in_place']), false);
});
