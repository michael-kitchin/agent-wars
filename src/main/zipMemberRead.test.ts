/**
 * The zip member reader.
 *
 * Purpose: Pack readers rely on `unzipMember` returning a member's bytes and refusing unsafe or absent names.
 * When to use: `npm run build:main`, then `node dist/main/zipMemberRead.test.js`.
 * Expected outcome: The cases below. Each writes its zip into a temporary folder and removes it.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { unzipMember } from './zipMemberRead';

test('a member is read', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-zip-member-'));
  try {
    const zipPath = path.join(folder, 'pack.zip');
    fs.writeFileSync(zipPath, zipSync({ 'pack.json': strToU8('{"ok":true}') }));
    assert.equal(new TextDecoder().decode(unzipMember(zipPath, 'pack.json')), '{"ok":true}');
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('an absent member throws', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-zip-member-'));
  try {
    const zipPath = path.join(folder, 'pack.zip');
    fs.writeFileSync(zipPath, zipSync({ 'pack.json': strToU8('{}') }));
    assert.throws(() => unzipMember(zipPath, 'other.json'), /missing other\.json/);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('an unsafe member name is refused before the archive is read', () => {
  const absent = path.join(os.tmpdir(), 'aw-zip-member-absent.zip');
  for (const name of ['../outside.json', 'dir\\file.json', '/root.json']) {
    assert.throws(() => unzipMember(absent, name), /refused/);
  }
});
