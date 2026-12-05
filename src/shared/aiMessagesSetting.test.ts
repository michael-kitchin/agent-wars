import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreementSelectsDisabled, aiMessagesForRequest, aiMessagesFromStored } from './aiMessagesSetting';

test('a start request with no value, or a non-boolean, stores on', () => {
  assert.equal(aiMessagesForRequest(undefined), true);
  assert.equal(aiMessagesForRequest('no'), true);
  assert.equal(aiMessagesForRequest(true), true);
  assert.equal(aiMessagesForRequest(false), false);
});

test('a stored 0 is off, a stored 1 is on, and anything else is on', () => {
  assert.equal(aiMessagesFromStored('0'), false);
  assert.equal(aiMessagesFromStored('1'), true);
  assert.equal(aiMessagesFromStored(null), true);
  assert.equal(aiMessagesFromStored(undefined), true);
  assert.equal(aiMessagesFromStored('x'), true);
});

test('agreement dropdowns are enabled only when the dialog is editable and AI-to-AI messages are on', () => {
  assert.equal(agreementSelectsDisabled({ editable: true, aiMessages: true }), false);
  assert.equal(agreementSelectsDisabled({ editable: false, aiMessages: true }), true);
  assert.equal(agreementSelectsDisabled({ editable: true, aiMessages: false }), true);
  assert.equal(agreementSelectsDisabled({ editable: false, aiMessages: false }), true);
});
