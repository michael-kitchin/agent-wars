/**
 * The stored choice of how freely each kind of agreement may be used.
 *
 * Purpose: A request or a stored row that is damaged or incomplete must read as Default, kind by kind.
 * When to use: `npm run build:main`, then `node dist/shared/sideAgreementOptions.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_SIDE_AGREEMENT_OPTIONS,
  isSideAgreementOptions,
  sideAgreementOptionsForRequest,
  sideAgreementOptionsFromStored,
  sideAgreementOptionsToStored,
  type SideAgreementOptions,
} from './sideAgreementOptions';

const MIXED: SideAgreementOptions = {
  non_aggression: 'off',
  ceasefire_in_place: 'exclusive',
  no_entry_zone: 'limited',
  joint_action: 'default',
  information_sharing: 'exclusive',
};

test('a request without options reads as default for every kind', () => {
  assert.deepEqual(sideAgreementOptionsForRequest(undefined), DEFAULT_SIDE_AGREEMENT_OPTIONS);
});

test('a listed allowance is kept, and an unlisted or missing one reads as default', () => {
  assert.deepEqual(sideAgreementOptionsForRequest({ non_aggression: 'exclusive', joint_action: 'sometimes' }), {
    ...DEFAULT_SIDE_AGREEMENT_OPTIONS,
    non_aggression: 'exclusive',
  });
});

test('options written to storage are read back unchanged', () => {
  assert.deepEqual(sideAgreementOptionsFromStored(sideAgreementOptionsToStored(MIXED)), MIXED);
});

test('a missing row or text that does not parse reads as default', () => {
  assert.deepEqual(sideAgreementOptionsFromStored('not json'), DEFAULT_SIDE_AGREEMENT_OPTIONS);
  assert.deepEqual(sideAgreementOptionsFromStored(undefined), DEFAULT_SIDE_AGREEMENT_OPTIONS);
});

test('the guard accepts only an object that names every kind', () => {
  const lacking = { non_aggression: 'off', ceasefire_in_place: 'off', no_entry_zone: 'off', joint_action: 'off' };
  assert.equal(isSideAgreementOptions(lacking), false);
  assert.equal(isSideAgreementOptions(MIXED), true);
});
