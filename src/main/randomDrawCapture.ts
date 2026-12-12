/**
 * Captures every random draw made while one synchronous piece of match work runs.
 *
 * Purpose: A recording must show the draws that decided an outcome, in the order they were made, across all generators.
 * When to use: Wrap one resolution step in `captureRandomDraws`; random sources register through `trackRandomSource`.
 * Expected outcome: With no capture active, tracked sources are returned unchanged and cost nothing.
 * Exceptions: A capture is one module-level slot, so only one can be active at a time.
 */

import { logError } from './logger';

/**
 * Names what a generator is used for, so a reader can tell the streams apart.
 *
 * Purpose: Lets a replay port check each stream against the rule that owns it.
 * When to use: Passed when a generator is created.
 * Expected outcome: One of the fixed purposes below.
 * Exceptions: None.
 */
export type RandomDrawPurpose =
  | 'combat'
  | 'headOnContact'
  | 'fortificationPlacement'
  | 'mercenaryOrder'
  | 'doctrine'
  | 'battlePlacement'
  | 'gameSeed'
  | 'agreementLimits';

/**
 * Describes one generator that drew during a capture.
 *
 * Purpose: Holds what a port needs to recreate the generator.
 * When to use: Read from `RandomDrawLog.streams`.
 * Expected outcome: Each stream is listed once, in the order it first drew or was created.
 * Exceptions: None.
 */
export interface RandomDrawStream {
  /**
   * What the generator decides.
   *
   * Contract: One of `RandomDrawPurpose`.
   * When to use: Matching the stream to its rule.
   * Expected outcome: Never empty.
   * Exceptions: None.
   */
  readonly purpose: RandomDrawPurpose;
  /**
   * The seed the generator started from.
   *
   * Contract: Null for an unseeded source such as `Math.random`.
   * When to use: Recreating the generator.
   * Expected outcome: An unsigned 32-bit integer or null.
   * Exceptions: None.
   */
  readonly seed: number | null;
  /**
   * Draws burned before the first recorded one.
   *
   * Contract: A non-negative integer; those draws are not in the log.
   * When to use: Recreating the generator at the right position.
   * Expected outcome: Zero for most streams.
   * Exceptions: None.
   */
  readonly skippedDraws: number;
}

/**
 * Everything drawn during one capture.
 *
 * Purpose: Gives the exact order of draws across all streams.
 * When to use: Stored with a recording event.
 * Expected outcome: `draws` is one flat list in call order.
 * Exceptions: None.
 */
export interface RandomDrawLog {
  /**
   * The generators that took part.
   *
   * Contract: Indexed by the first element of each draw.
   * When to use: Looking up a draw's purpose and seed.
   * Expected outcome: May be empty.
   * Exceptions: None.
   */
  readonly streams: readonly RandomDrawStream[];
  /**
   * Each draw as a stream index and its value.
   *
   * Contract: Values are in `[0, 1)`; the order is the order of calls.
   * When to use: Comparing a port's draws one by one.
   * Expected outcome: May be empty.
   * Exceptions: None.
   */
  readonly draws: readonly (readonly [streamIndex: number, value: number])[];
}

/**
 * Holds the state of the capture that is currently running.
 *
 * Purpose: Collects streams and draws for the active capture.
 * When to use: Only inside this module.
 * Expected outcome: Mutable lists that grow while `work` runs.
 * Exceptions: None.
 */
interface ActiveCapture {
  /**
   * Generators registered so far.
   *
   * Contract: Appended in registration order.
   * When to use: Read by `captureRandomDraws` when the work ends.
   * Expected outcome: Indexes match the first element of each draw.
   * Exceptions: None.
   */
  readonly streams: RandomDrawStream[];
  /**
   * Draws made so far.
   *
   * Contract: Appended in call order.
   * When to use: Read by `captureRandomDraws` when the work ends.
   * Expected outcome: One entry per generator call.
   * Exceptions: None.
   */
  readonly draws: [number, number][];
}

/**
 * The one active capture, or null.
 *
 * Purpose: Lets generators created deep in game code report without extra arguments.
 * When to use: Set by `captureRandomDraws` only.
 * Expected outcome: Null outside a capture.
 * Exceptions: None.
 */
let activeCapture: ActiveCapture | null = null;

/**
 * Reports whether a capture is running now.
 *
 * Purpose: Lets a wrapper avoid nesting a second capture.
 * When to use: Before starting a capture from code that may already be inside one.
 * Expected outcome: True only between the start and end of `captureRandomDraws`.
 * Exceptions: None.
 */
export function isCapturingRandomDraws(): boolean {
  return activeCapture !== null;
}

/**
 * Runs `work` and returns its result with every tracked draw it made.
 *
 * Purpose: Records the draws of one resolution without changing their order, number, or values.
 * When to use: Around one synchronous step. `work` must be synchronous: an `await` inside would let draws from another match action in.
 * Expected outcome: Errors from `work` propagate unchanged and the next capture starts empty. A nested call logs an error, runs `work` directly, and returns an empty log; the outer capture keeps collecting.
 * Exceptions: Rethrows whatever `work` throws.
 */
export function captureRandomDraws<T>(work: () => T): { readonly result: T; readonly log: RandomDrawLog } {
  if (activeCapture) {
    logError('randomDrawCapture nested capture', new Error('captureRandomDraws called while a capture is active'));
    return { result: work(), log: { streams: [], draws: [] } };
  }
  const capture: ActiveCapture = { streams: [], draws: [] };
  activeCapture = capture;
  try {
    const result = work();
    return { result, log: { streams: capture.streams, draws: capture.draws } };
  } finally {
    activeCapture = null;
  }
}

/**
 * Wraps a generator so each value it returns is logged to the active capture.
 *
 * Purpose: Makes draws visible to a recording without changing the generator.
 * When to use: When a generator is created. Returns `next` itself when no capture is active.
 * Expected outcome: The wrapper calls `next` exactly once per call and returns its value.
 * Exceptions: None.
 */
export function trackRandomSource(stream: RandomDrawStream, next: () => number): () => number {
  const capture = activeCapture;
  if (!capture) return next;
  const index = capture.streams.length;
  capture.streams.push(stream);
  return () => {
    const value = next();
    if (activeCapture === capture) capture.draws.push([index, value]);
    return value;
  };
}
