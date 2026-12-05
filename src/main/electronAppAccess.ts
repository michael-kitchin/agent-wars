/**
 * Reads Electron's folder paths without loading Electron at import time.
 *
 * Purpose: Modules that find the user-data folder or the app folder also run under plain Node in tests, where a top-level `electron` import fails. Loading it inside the function keeps those modules importable, and keeps the lookup in one place.
 * When to use: From any main-process module that needs `app.getPath('userData')` or `app.getAppPath()` and must still load under Node.
 * Expected outcome: A folder path under Electron, and null under plain Node or when Electron is not installed.
 * Exceptions: None. A lookup that throws is reported as null.
 */

import { logError, logTrace } from './logger';

/**
 * The parts of Electron's `app` this module calls.
 *
 * Purpose: Types the two methods without importing Electron's types at runtime.
 * When to use: Only inside this module.
 * Expected outcome: Either method may be missing, as under a test mock.
 * Exceptions: None.
 */
interface ElectronAppParts {
  /**
   * Resolves a named folder, such as `userData`.
   *
   * Contract: Must be called as a method of `app`, because Electron rejects a detached call.
   * When to use: Through `electronUserDataRoot`.
   * Expected outcome: An absolute path.
   * Exceptions: May throw.
   */
  readonly getPath?: (name: string) => string;
  /**
   * Resolves the folder the app was loaded from.
   *
   * Contract: Must be called as a method of `app`.
   * When to use: Through `electronAppPath`.
   * Expected outcome: An absolute path.
   * Exceptions: May throw.
   */
  readonly getAppPath?: () => string;
}

/**
 * Loads Electron's `app` object when Electron is present.
 *
 * Purpose: Both public lookups start from the same guarded load.
 * When to use: First step of each lookup in this module.
 * Expected outcome: The `app` object, or null when `require('electron')` is not an object (plain Node returns the binary's path) or has no `app`.
 * Exceptions: Throws when `require('electron')` throws. The callers catch it.
 */
function loadElectronApp(): ElectronAppParts | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const electron = require('electron') as Record<string, unknown> | string | undefined;
  if (!electron || typeof electron !== 'object') return null;
  return (electron.app as ElectronAppParts | undefined) ?? null;
}

/**
 * The per-user application data folder.
 *
 * Purpose: Extracted packs, the match database, and other writable files live under it, never under the install folder.
 * When to use: Wherever a writable per-user path is needed and Electron may be absent.
 * Expected outcome: `app.getPath('userData')` under Electron, otherwise null.
 * Exceptions: None. A thrown `getPath` is logged and returns null.
 */
export function electronUserDataRoot(): string | null {
  try {
    const app = loadElectronApp();
    if (!app || typeof app.getPath !== 'function') {
      logTrace('electronAppAccess electronUserDataRoot', { source: 'none' });
      return null;
    }
    const root = app.getPath('userData');
    logTrace('electronAppAccess electronUserDataRoot', { source: 'electron' });
    return root;
  } catch (err) {
    logError('electronAppAccess electronUserDataRoot: failed', err);
    return null;
  }
}

/**
 * The folder the app was loaded from.
 *
 * Purpose: Read-only resources such as terrain CSVs are searched for under it when the working directory does not hold them.
 * When to use: When building the list of places to look for a shipped file.
 * Expected outcome: `app.getAppPath()` under Electron, otherwise null.
 * Exceptions: None. Any failure returns null without logging, because a missing app path only means one fewer place to look.
 */
export function electronAppPath(): string | null {
  try {
    const appPath = loadElectronApp()?.getAppPath?.();
    return typeof appPath === 'string' && appPath.length > 0 ? appPath : null;
  } catch {
    return null;
  }
}
