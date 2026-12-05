/**
 * Source contract for renderer element lookups.
 *
 * Purpose: A `getElementById` result cast to an element type is never checked, so a markup change could hand a caller the wrong element. Renderer code uses `typedElementById`, which checks the element's type.
 * When to use: `npm run build:main`, then `node dist/main/rendererDomLookupContracts.test.js`.
 * Expected outcome: No renderer source file casts a `getElementById` result to an `HTML...Element` type.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';

/**
 * Lists every TypeScript file under a folder.
 *
 * Purpose: The contract covers all of `src/renderer`, including folders added later.
 * When to use: Once, from the case below.
 * Expected outcome: Absolute paths of the `.ts` files, in directory order.
 * Exceptions: Throws when the folder cannot be read.
 */
function listTypeScriptFiles(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return listTypeScriptFiles(full);
    return entry.isFile() && entry.name.endsWith('.ts') ? [full] : [];
  });
}

test('no renderer file casts a getElementById result to an element type', () => {
  const unchecked = /getElementById\([^)]*\)\s*\)?\s*as\s+HTML\w*Element/;
  const offenders = listTypeScriptFiles(path.resolve(process.cwd(), 'src', 'renderer'))
    .filter((file) => unchecked.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(process.cwd(), file));
  assert.deepEqual(offenders, [], 'use typedElementById from src/renderer/chrome/domLookup.ts');
});
