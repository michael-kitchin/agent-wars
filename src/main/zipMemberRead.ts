/**
 * Reads one named member of a zip archive.
 *
 * Purpose: Basemap packs and regional map packs both store single JSON members in zips, and both must refuse a member name that could point outside the archive.
 * When to use: From any main-process reader of a small packed JSON member. Do not use it for whole-partition extraction, which runs in the unpack worker.
 * Expected outcome: The member's bytes.
 * Exceptions: None beyond those documented on `unzipMember`.
 */

import * as fs from 'fs';
import { unzipSync } from 'fflate';

/**
 * Inflates one named member of a stored zip.
 *
 * Purpose: Manifests and indexes are single JSON members.
 * When to use: From the manifest readers and the full extract.
 * Expected outcome: The member bytes.
 * Exceptions: Throws when the archive cannot be read, the member name is unsafe (it contains `..` or a backslash, or starts with `/`), or the member is absent. A name is refused before the archive is read.
 */
export function unzipMember(zipPath: string, memberName: string): Uint8Array {
  if (memberName.includes('..') || memberName.includes('\\') || memberName.startsWith('/')) {
    throw new Error(`${zipPath}: refused ${memberName}`);
  }
  const archive = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
  const member = archive[memberName];
  if (!member) throw new Error(`${zipPath}: missing ${memberName}`);
  return member;
}
