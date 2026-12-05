/**
 * The environment-variable test helper.
 *
 * Purpose: Tests of an environment flag rely on `withEnvValue` putting the old value back, however the body ends.
 * When to use: After changing `withEnvValue`.
 * Expected outcome: The cases below. Each uses a variable name no other test reads.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withEnvValue } from './withEnvValue';

const NAME = 'AGENT_WARS_WITH_ENV_VALUE_TEST';

test('a sync body sees the value and the old value comes back', () => {
  process.env[NAME] = 'before';
  try {
    const seen = withEnvValue(NAME, 'during', () => process.env[NAME]);
    assert.equal(seen, 'during');
    assert.equal(process.env[NAME], 'before');
  } finally {
    delete process.env[NAME];
  }
});

test('an unset variable is unset again after a throwing body', () => {
  delete process.env[NAME];
  assert.throws(() => withEnvValue(NAME, '1', () => {
    throw new Error('body failed');
  }), /body failed/);
  assert.equal(NAME in process.env, false);
});

test('an async body keeps the value until it settles', async () => {
  delete process.env[NAME];
  const seen = await withEnvValue(NAME, 'async', async () => {
    await Promise.resolve();
    return process.env[NAME];
  });
  assert.equal(seen, 'async');
  assert.equal(NAME in process.env, false);
});

test('passing undefined removes the variable for the body', () => {
  process.env[NAME] = 'set';
  try {
    const seen = withEnvValue(NAME, undefined, () => process.env[NAME]);
    assert.equal(seen, undefined);
    assert.equal(process.env[NAME], 'set');
  } finally {
    delete process.env[NAME];
  }
});
