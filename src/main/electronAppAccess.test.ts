/**
 * The Electron path lookups.
 *
 * Purpose: Modules that find the user-data or app folder load under plain Node, and must get null there instead of an error.
 * When to use: `npm run build:main`, then `node dist/main/electronAppAccess.test.js`.
 * Expected outcome: The case below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { electronAppPath, electronUserDataRoot } from './electronAppAccess';

test('under plain Node both lookups return null', () => {
  assert.equal(electronUserDataRoot(), null);
  assert.equal(electronAppPath(), null);
});
