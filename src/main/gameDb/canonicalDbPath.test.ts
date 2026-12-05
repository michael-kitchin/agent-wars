/**
 * The canonical database path.
 *
 * Purpose: The database opens at a path under Electron's user-data folder, and fails with a clear message where that folder cannot be found.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/canonicalDbPath.test.js`.
 * Expected outcome: The case below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveGameDbFileUnderUserData } from './canonicalDbPath';

test('under plain Node the database path cannot be resolved', () => {
  assert.throws(
    () => resolveGameDbFileUnderUserData('match.db'),
    /resolveGameDbFileUnderUserData: Electron app is not available/,
  );
});
