/**
 * Runs a test body with one environment variable set or removed.
 *
 * Purpose: Tests of an environment flag must put the old value back whatever the body does, or one test leaks into the next.
 * When to use: Wrap the body of a test that reads `process.env[name]`, for example `AGENT_WARS_DISABLE_TALK`.
 * Expected outcome: `run()` sees `value` (or no variable when `value` is undefined), and its result is returned. The old value is restored after a sync body returns or throws, and after an async body settles.
 * Exceptions: Rethrows whatever `run` throws, or rejects with whatever its promise rejects with.
 */
export function withEnvValue<Result>(name: string, value: string | undefined, run: () => Result): Result {
  const saved = process.env[name];
  /**
   * Puts the saved value back.
   *
   * Purpose: Both the sync and async paths end here.
   * When to use: Once, after `run` has finished.
   * Expected outcome: The variable holds its saved value, or is removed when it was unset.
   * Exceptions: None.
   */
  const restore = (): void => {
    if (saved === undefined) delete process.env[name];
    else process.env[name] = saved;
  };
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  let result: Result;
  try {
    result = run();
  } catch (err) {
    restore();
    throw err;
  }
  if (typeof (result as { then?: unknown } | null)?.then === 'function') {
    return (result as unknown as Promise<unknown>).finally(restore) as unknown as Result;
  }
  restore();
  return result;
}
