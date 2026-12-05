/**
 * Runs partition unpacks one at a time in a worker thread, tile requests first.
 *
 * Purpose: Unpacking is slow and must not block the main thread. One worker does one job at a time. A job a tile is waiting on
 *   (`now`) goes ahead of a job started in advance (`background`), so a warm-up never delays a visible tile by more than the one
 *   job already running.
 * When to use: From `basemapPartitionExtract.ts` only.
 * Expected outcome: Each job resolves with what the writer returned. A second job with the same lock shares the first job's promise.
 * Exceptions: A job rejects when its write fails. When the worker cannot start, jobs run on the main thread, one at a time and in
 *   the same order, so tiles still appear, only as slowly as before.
 */

import * as path from 'path';
import { Worker } from 'worker_threads';
import { logDebug, logError, logTrace } from '../logger';
import { writePartitionFromZip, type PartitionWriteRequest, type PartitionWriteResult } from './basemapPartitionWrite';

/**
 * Who is waiting for a job.
 *
 * Purpose: Decides the order of queued jobs.
 * When to use: When asking for a write.
 * Expected outcome: `now` jobs run before `background` jobs. A running job is never interrupted.
 * Exceptions: None.
 */
export type BasemapUnpackPriority = 'now' | 'background';

/**
 * One queued or running write.
 *
 * Purpose: Keeps the promise, its settlers, and the request together.
 * When to use: Internal to this module.
 * Expected outcome: Created once per lock and dropped when it settles.
 * Exceptions: None.
 */
interface UnpackJob {
  /**
   * Job number.
   *
   * Contract: Unique per job, counted up from 1.
   * When to use: To match a worker reply to the running job.
   * Expected outcome: A reply with another id is ignored.
   * Exceptions: None.
   */
  readonly id: number;
  /**
   * Sharing key.
   *
   * Contract: Built by `partitionWriteLock`.
   * When to use: To find a queued or running job for the same write.
   * Expected outcome: A repeated lock returns this job's promise.
   * Exceptions: None.
   */
  readonly lock: string;
  /**
   * What to write.
   *
   * Contract: A plain object the worker can copy.
   * When to use: Posted to the worker, or given to the inline writer.
   * Expected outcome: The writer reads every field.
   * Exceptions: None.
   */
  readonly request: PartitionWriteRequest;
  /**
   * Result for every caller.
   *
   * Contract: Settles once.
   * When to use: Returned to each caller that asks for this lock.
   * Expected outcome: Resolves with the writer's result or rejects with its error.
   * Exceptions: None.
   */
  readonly promise: Promise<PartitionWriteResult>;
  /**
   * Settles the promise with a result.
   *
   * Contract: Called once, by the queue.
   * When to use: When the write succeeds.
   * Expected outcome: The promise resolves.
   * Exceptions: None.
   */
  readonly resolve: (result: PartitionWriteResult) => void;
  /**
   * Settles the promise with an error.
   *
   * Contract: Called once, by the queue.
   * When to use: When the write fails.
   * Expected outcome: The promise rejects.
   * Exceptions: None.
   */
  readonly reject: (error: Error) => void;
  /**
   * Time the job was created.
   *
   * Contract: Milliseconds since the epoch.
   * When to use: To log how long the job took.
   * Expected outcome: Used only in log lines.
   * Exceptions: None.
   */
  readonly startedAtMs: number;
}

/**
 * What the worker sends back.
 *
 * Purpose: Matches the reply to the running job.
 * When to use: In the worker's `message` handler.
 * Expected outcome: `ok` tells which of the other fields is present.
 * Exceptions: None.
 */
type WorkerReply =
  | { readonly jobId: number; readonly ok: true; readonly result: PartitionWriteResult }
  | { readonly jobId: number; readonly ok: false; readonly error: string };

/**
 * All queue state, in one place.
 *
 * Purpose: Every function below changes this object and nothing else.
 * When to use: Internal to this module.
 * Expected outcome: At most one running job. A lock appears in `byLock` while its job is queued or running.
 * Exceptions: None.
 */
interface QueueState {
  /**
   * The worker thread, when one is running.
   *
   * Contract: Null until the first job needs it, and after it is lost.
   * When to use: To post jobs.
   * Expected outcome: Created on demand.
   * Exceptions: None.
   */
  worker: Worker | null;
  /**
   * Whether the current worker has replied at least once.
   *
   * Contract: Reset when a worker is created.
   * When to use: To tell a worker that cannot start from one that was lost later.
   * Expected outcome: A worker that never answered switches the queue to the inline writer.
   * Exceptions: None.
   */
  workerAnswered: boolean;
  /**
   * Whether workers are given up on for this process.
   *
   * Contract: Set once, never cleared.
   * When to use: To skip trying to start a worker again.
   * Expected outcome: Every later job runs inline.
   * Exceptions: None.
   */
  workerUnavailable: boolean;
  /**
   * Test switch that forces inline writes.
   *
   * Contract: Set only by `setBasemapUnpackWorkerDisabledForTests`.
   * When to use: To check the fallback path.
   * Expected outcome: Jobs run inline while true.
   * Exceptions: None.
   */
  disabledForTests: boolean;
  /**
   * The job being written now.
   *
   * Contract: Null when idle.
   * When to use: To keep one job at a time.
   * Expected outcome: Cleared when the job settles.
   * Exceptions: None.
   */
  running: UnpackJob | null;
  /**
   * The id the next job gets.
   *
   * Contract: A positive integer.
   * When to use: When creating a job.
   * Expected outcome: Counts up by one per job.
   * Exceptions: None.
   */
  nextJobId: number;
  /**
   * Queued jobs a tile is waiting on.
   *
   * Contract: Oldest first.
   * When to use: Taken before `background`.
   * Expected outcome: A promoted job joins the end.
   * Exceptions: None.
   */
  readonly now: UnpackJob[];
  /**
   * Queued jobs started in advance.
   *
   * Contract: Oldest first.
   * When to use: Taken only when `now` is empty.
   * Expected outcome: A promoted job leaves this list.
   * Exceptions: None.
   */
  readonly background: UnpackJob[];
  /**
   * Queued and running jobs by lock.
   *
   * Contract: An entry exists from enqueue until the job settles.
   * When to use: To share a job between callers.
   * Expected outcome: Empty when idle.
   * Exceptions: None.
   */
  readonly byLock: Map<string, UnpackJob>;
}

const state: QueueState = {
  worker: null,
  workerAnswered: false,
  workerUnavailable: false,
  disabledForTests: false,
  running: null,
  nextJobId: 1,
  now: [],
  background: [],
  byLock: new Map(),
};

const WORKER_FILE_NAME = 'basemapUnpackWorker.js';

/**
 * Where the worker file lives, for this module's folder.
 *
 * Purpose: A packaged app keeps its code in `app.asar`, and a worker cannot start from inside that archive. The build unpacks the
 *   worker and the writer beside it, under `app.asar.unpacked`.
 * When to use: When creating the worker, with `__dirname`.
 * Expected outcome: The worker file path, with a path segment that is exactly `app.asar` replaced by `app.asar.unpacked`.
 *   `app.asar.unpacked` and paths without `app.asar` are unchanged.
 * Exceptions: None.
 */
export function basemapUnpackWorkerPath(moduleDirectory: string): string {
  const unpacked = moduleDirectory.replace(/([\\/])app\.asar(?=[\\/]|$)/g, '$1app.asar.unpacked');
  return path.join(unpacked, WORKER_FILE_NAME);
}

/**
 * The key two requests share when they want the same write.
 *
 * Purpose: Two callers that want the same folder with the same hash must share one job. A different hash or folder is a different job.
 * When to use: When asking `runPartitionWrite`.
 * Expected outcome: The final folder path and the sha256, joined.
 * Exceptions: None.
 */
export function partitionWriteLock(request: PartitionWriteRequest): string {
  return `${path.join(request.parentDirectory, request.folderName)}\u0000${request.sha256}`;
}

/**
 * Asks for one partition write.
 *
 * Purpose: Queues the write behind the one running, ahead of lower-priority jobs.
 * When to use: Once per unpack. A repeated lock returns the earlier job's promise.
 * Expected outcome: The writer's result. A queued `background` job moves to the `now` queue when a `now` request repeats its lock.
 * Exceptions: Rejects when the write fails. Never throws synchronously.
 */
export function runPartitionWrite(args: {
  readonly lock: string;
  readonly request: PartitionWriteRequest;
  readonly priority: BasemapUnpackPriority;
}): Promise<PartitionWriteResult> {
  const existing = state.byLock.get(args.lock);
  if (existing) {
    promoteQueuedJob(existing, args.priority);
    return existing.promise;
  }
  const job = createJob(args.lock, args.request);
  state.byLock.set(args.lock, job);
  (args.priority === 'now' ? state.now : state.background).push(job);
  logTrace('basemapUnpackQueue enqueue', {
    folderName: args.request.folderName,
    priority: args.priority,
    nowQueued: state.now.length,
    backgroundQueued: state.background.length,
  });
  startNextJob();
  return job.promise;
}

/**
 * Forces jobs onto the main thread, or lets them use the worker again.
 *
 * Purpose: A test checks the fallback path.
 * When to use: Tests only. Pass false at the end of the test.
 * Expected outcome: Later jobs run inline while disabled.
 * Exceptions: None.
 */
export function setBasemapUnpackWorkerDisabledForTests(disabled: boolean): void {
  state.disabledForTests = disabled;
}

/**
 * Ends an idle worker, so the next job must start a new one.
 *
 * Purpose: A test checks that a lost worker is replaced.
 * When to use: Tests only, when no job is running.
 * Expected outcome: The promise resolves once the worker has ended. Without a worker it resolves at once.
 * Exceptions: None.
 */
export async function terminateBasemapUnpackWorkerForTests(): Promise<void> {
  const worker = state.worker;
  state.worker = null;
  if (worker) await worker.terminate();
}

function createJob(lock: string, request: PartitionWriteRequest): UnpackJob {
  let resolve!: (result: PartitionWriteResult) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<PartitionWriteResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const id = state.nextJobId;
  state.nextJobId += 1;
  return { id, lock, request, promise, resolve, reject, startedAtMs: Date.now() };
}

function promoteQueuedJob(job: UnpackJob, priority: BasemapUnpackPriority): void {
  if (priority !== 'now') return;
  const index = state.background.indexOf(job);
  if (index < 0) return;
  state.background.splice(index, 1);
  state.now.push(job);
  logDebug('basemapUnpackQueue promote', { folderName: job.request.folderName });
}

function startNextJob(): void {
  if (state.running) return;
  const job = state.now.shift() ?? state.background.shift();
  if (!job) {
    state.worker?.unref();
    return;
  }
  state.running = job;
  const worker = workerForNextJob();
  if (!worker) {
    runInline(job);
    return;
  }
  worker.ref();
  worker.postMessage({ jobId: job.id, request: job.request });
}

function workerForNextJob(): Worker | null {
  if (state.disabledForTests || state.workerUnavailable) return null;
  if (state.worker) return state.worker;
  try {
    return createWorker();
  } catch (err) {
    logError('basemapUnpackQueue: the unpack worker could not start; unpacking on the main thread', err);
    state.workerUnavailable = true;
    return null;
  }
}

function createWorker(): Worker {
  const worker = new Worker(basemapUnpackWorkerPath(__dirname));
  worker.unref();
  worker.on('message', (reply: WorkerReply) => {
    if (state.worker !== worker) return;
    state.workerAnswered = true;
    onWorkerReply(reply);
  });
  worker.on('error', (err) => onWorkerGone(worker, err));
  worker.on('exit', (code) => onWorkerGone(worker, new Error(`the unpack worker exited with code ${code}`)));
  state.worker = worker;
  state.workerAnswered = false;
  return worker;
}

function onWorkerReply(reply: WorkerReply): void {
  if (state.running?.id !== reply.jobId) return;
  if (reply.ok) finishRunningJob(reply.result);
  else failRunningJob(new Error(reply.error));
}

function onWorkerGone(worker: Worker, err: Error): void {
  if (state.worker !== worker) return;
  state.worker = null;
  const job = state.running;
  if (!job) return;
  if (!state.workerAnswered) {
    logError('basemapUnpackQueue: the unpack worker failed before answering; unpacking on the main thread', err);
    state.workerUnavailable = true;
    runInline(job);
    return;
  }
  failRunningJob(err);
}

function runInline(job: UnpackJob): void {
  setImmediate(() => {
    try {
      finishRunningJob(writePartitionFromZip(job.request));
    } catch (err) {
      failRunningJob(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function finishRunningJob(result: PartitionWriteResult): void {
  const job = state.running;
  if (!job) return;
  state.running = null;
  state.byLock.delete(job.lock);
  logTrace('basemapUnpackQueue finished', {
    folderName: job.request.folderName,
    wrote: result.wrote,
    memberCount: result.memberCount,
    elapsedMs: Date.now() - job.startedAtMs,
  });
  job.resolve(result);
  startNextJob();
}

function failRunningJob(err: Error): void {
  const job = state.running;
  if (!job) return;
  state.running = null;
  state.byLock.delete(job.lock);
  logDebug('basemapUnpackQueue failed', { folderName: job.request.folderName, message: err.message });
  job.reject(err);
  startNextJob();
}
