/**
 * Entry file of the partition unpack worker thread.
 *
 * Purpose: Inflating and writing a partition zip takes hundreds of milliseconds. The worker does it off the main thread so tile
 *   requests and the window keep responding. It imports only `worker_threads` and `./basemapPartitionWrite`, because a packaged
 *   app runs this file from `app.asar.unpacked`, where the rest of the app is not on disk.
 * When to use: Started only by `basemapUnpackQueue.ts`. Nothing else imports this file.
 * Expected outcome: For each `{ jobId, request }` message, one reply: `{ jobId, ok: true, result }` or `{ jobId, ok: false, error }`.
 * Exceptions: None. A failed write is reported in the reply, not thrown.
 */

import { parentPort } from 'worker_threads';
import { writePartitionFromZip, type PartitionWriteRequest } from './basemapPartitionWrite';

parentPort?.on('message', (message: { readonly jobId: number; readonly request: PartitionWriteRequest }) => {
  try {
    const result = writePartitionFromZip(message.request);
    parentPort?.postMessage({ jobId: message.jobId, ok: true, result });
  } catch (err) {
    parentPort?.postMessage({ jobId: message.jobId, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});
