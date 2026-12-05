/**
 * A size-limited, least-recently-used cache of shaded tile bytes.
 *
 * Purpose: Panning back over tiles that were just drawn should not read each file from disk again.
 * When to use: From the tile resolver, keyed by the absolute path of the unpacked tile file.
 * Expected outcome: Recent tiles answer from memory. The total stays at or under the byte limit.
 * Exceptions: None.
 */

import { logTrace } from '../logger';

/**
 * Byte limit of the shared shaded-tile cache.
 *
 * Purpose: Shaded tiles average about 2 KB, so this holds over ten thousand of them.
 * When to use: When creating the shared instance.
 * Expected outcome: 32 MiB.
 * Exceptions: None.
 */
export const BASEMAP_TILE_BYTE_CACHE_MAX_BYTES = 32 * 1024 * 1024;

/**
 * Keeps the most recently used byte arrays under a total size.
 *
 * Purpose: A `Map` iterates in insertion order, so re-inserting on every read puts the least recently used entry first.
 * When to use: One instance per kind of cached bytes.
 * Expected outcome: `get` refreshes an entry. `set` evicts the oldest entries until the total fits.
 * Exceptions: None.
 */
export class TileByteCache {
  private readonly entries = new Map<string, Uint8Array>();
  private bytes = 0;

  /**
   * Creates an empty cache.
   *
   * Purpose: Fixes the byte limit for the life of the cache.
   * When to use: Once per cache.
   * Expected outcome: An empty cache.
   * Exceptions: None.
   */
  constructor(private readonly maxBytes: number) {}

  /**
   * Total bytes held now.
   *
   * Purpose: Shows that the cache stays under its limit.
   * Contract: Never above `maxBytes`.
   * When to use: Tests and diagnostics.
   * Expected outcome: The sum of the stored byte lengths.
   * Exceptions: None.
   */
  get totalBytes(): number {
    return this.bytes;
  }

  /**
   * Number of entries held now.
   *
   * Purpose: Lets a test see what was stored or evicted.
   * Contract: A non-negative integer.
   * When to use: Tests and diagnostics.
   * Expected outcome: The entry count.
   * Exceptions: None.
   */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Returns the bytes for a key and marks them as most recently used.
   *
   * Purpose: A tile that is drawn again should be the last to leave.
   * When to use: Before reading a tile file.
   * Expected outcome: The stored bytes, or undefined on a miss.
   * Exceptions: None.
   */
  get(key: string): Uint8Array | undefined {
    const found = this.entries.get(key);
    if (found === undefined) return undefined;
    this.entries.delete(key);
    this.entries.set(key, found);
    return found;
  }

  /**
   * Stores bytes for a key and evicts the least recently used entries until the total fits.
   *
   * Purpose: Keeps memory bounded.
   * When to use: After reading a tile file.
   * Expected outcome: The key holds `value`. An entry larger than the limit is not stored.
   * Exceptions: None.
   */
  set(key: string, value: Uint8Array): void {
    const previous = this.entries.get(key);
    if (previous !== undefined) {
      this.bytes -= previous.byteLength;
      this.entries.delete(key);
    }
    if (value.byteLength > this.maxBytes) return;
    this.entries.set(key, value);
    this.bytes += value.byteLength;
    for (const [oldestKey, oldest] of this.entries) {
      if (this.bytes <= this.maxBytes) break;
      this.entries.delete(oldestKey);
      this.bytes -= oldest.byteLength;
      logTrace('basemapTileByteCache evicted', { keyLength: oldestKey.length, total: this.bytes });
    }
  }
}

/**
 * The cache the tile resolver uses for shaded tiles.
 *
 * Purpose: One shared instance for the whole process.
 * When to use: From `serveTile` only.
 * Expected outcome: Holds up to `BASEMAP_TILE_BYTE_CACHE_MAX_BYTES`.
 * Exceptions: None.
 */
export const SHADED_TILE_BYTES = new TileByteCache(BASEMAP_TILE_BYTE_CACHE_MAX_BYTES);
