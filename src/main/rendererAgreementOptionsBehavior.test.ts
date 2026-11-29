/**
 * The agreement dropdowns of Game Options, run against the real page markup in a headless browser.
 *
 * Purpose: Reading, filling, locking, and restoring the dropdowns are DOM behavior. The renderer modules run with no app and no IPC.
 * When to use: `npm run build:main`, then `node dist/main/rendererAgreementOptionsBehavior.test.js`.
 * Expected outcome: The cases below. Each is skipped when neither Playwright's Chromium nor an installed Chrome can start.
 * Exceptions: None. The browser is closed afterward.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { after, before, test, type TestContext } from 'node:test';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS, UNLIMITED_SIDE_AGREEMENT_OPTIONS, type SideAgreementOptions } from '../shared/sideAgreementOptions';
import { SIDE_AGREEMENT_KINDS, type SideAgreementKind } from '../shared/sideAgreements';

/** A choice that differs from Default for most kinds. */
const CHOSEN: SideAgreementOptions = {
  non_aggression: 'off',
  ceasefire_in_place: 'exclusive',
  no_entry_zone: 'limited',
  joint_action: 'unlimited',
  information_sharing: 'off',
};

/** A second choice, different from `CHOSEN` for every kind. */
const OTHER_CHOICE: SideAgreementOptions = {
  non_aggression: 'limited',
  ceasefire_in_place: 'unlimited',
  no_entry_zone: 'off',
  joint_action: 'exclusive',
  information_sharing: 'limited',
};

let browser: Browser | null = null;
let launchFailure = '';
let bundle = '';

/**
 * Starts a headless browser.
 *
 * Purpose: A machine may have Playwright's Chromium, an installed Chrome, or neither.
 * When to use: Once, before the cases.
 * Expected outcome: The browser, or null with the last failure kept for the skip message.
 * Exceptions: None.
 */
async function launchBrowser(): Promise<Browser | null> {
  for (const options of [{}, { channel: 'chrome' }]) {
    try {
      return await chromium.launch(options);
    } catch (err) {
      launchFailure = err instanceof Error ? (err.message.split('\n')[0] ?? '') : String(err);
    }
  }
  return null;
}

/**
 * Runs a case on a fresh copy of the page with the option modules loaded.
 *
 * Purpose: Each case starts from the controls as the markup ships them.
 * When to use: Every case.
 * Expected outcome: `runCase` sees the modules' exports on the global `optionControls`. The page's own scripts and content policy are removed.
 * Exceptions: Propagates a page or case error.
 */
async function withOptionsPage(t: TestContext, runCase: (page: Page) => Promise<void>): Promise<void> {
  if (!browser) {
    t.skip(`no headless browser could start: ${launchFailure}`);
    return;
  }
  const markup = fs
    .readFileSync(path.resolve(process.cwd(), 'static', 'index.html'), 'utf8')
    .replace(/<script\b[^>]*><\/script>/g, '')
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const page = await browser.newPage();
  try {
    await page.setContent(markup);
    await page.addScriptTag({ content: bundle });
    await runCase(page);
  } finally {
    await page.close();
  }
}

/**
 * The choices the five dropdowns show.
 *
 * Purpose: The cases compare what a request would send.
 * When to use: After changing or filling the dropdowns.
 * Expected outcome: What `readNewGameSideAgreementOptions` returns.
 * Exceptions: Propagates a page error.
 */
function shownChoices(page: Page): Promise<SideAgreementOptions> {
  return page.evaluate<SideAgreementOptions>('optionControls.readNewGameSideAgreementOptions()');
}

/**
 * Picks a choice in every dropdown, as a player would.
 *
 * Purpose: The values come from the markup's own options.
 * When to use: Setting the screen's state in a case.
 * Expected outcome: Each dropdown shows its kind's choice. The popover is not opened.
 * Exceptions: Rejects when a dropdown or an option is missing.
 */
async function pickChoices(page: Page, choices: SideAgreementOptions): Promise<void> {
  const ids = await page.evaluate<Record<SideAgreementKind, string>>('optionControls.NEW_GAME_AGREEMENT_SELECT_IDS');
  for (const kind of SIDE_AGREEMENT_KINDS) {
    await page.selectOption(`#${ids[kind]}`, choices[kind], { force: true });
  }
}

/**
 * Whether each dropdown is disabled, in kind order.
 *
 * Purpose: The dialog locks or unlocks all five together.
 * When to use: After locking the controls.
 * Expected outcome: Five flags.
 * Exceptions: Propagates a page error.
 */
function disabledFlags(page: Page): Promise<boolean[]> {
  return page.evaluate<boolean[]>(
    'Object.values(optionControls.NEW_GAME_AGREEMENT_SELECT_IDS).map((id) => document.getElementById(id).disabled)'
  );
}

before(async () => {
  const built = await build({
    stdin: {
      contents: "export * from './newGameOptionsUi'; export * from './matchOptionsControls';",
      resolveDir: path.resolve(process.cwd(), 'src', 'renderer', 'gameplay'),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'optionControls',
    platform: 'browser',
    target: 'es2022',
  });
  bundle = built.outputFiles[0]?.text ?? '';
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
});

test('a new match sends what the dropdowns show, and the reset puts every one back to Default', async (t) => {
  await withOptionsPage(t, async (page) => {
    assert.deepEqual(await shownChoices(page), DEFAULT_SIDE_AGREEMENT_OPTIONS);
    await pickChoices(page, CHOSEN);
    assert.deepEqual(await page.evaluate('optionControls.readNewGameOptionChoices().sideAgreementOptions'), CHOSEN);
    await page.evaluate('optionControls.resetNewGameOptionControls()');
    assert.deepEqual(await shownChoices(page), DEFAULT_SIDE_AGREEMENT_OPTIONS);
  });
});

test('the in-match dialog shows the stored choices, and Unlimited for a match that stored none', async (t) => {
  await withOptionsPage(t, async (page) => {
    await page.evaluate(`optionControls.fillOptionControlsFromMatch(${JSON.stringify({ sideAgreementOptions: CHOSEN })}, false)`);
    assert.deepEqual(await shownChoices(page), CHOSEN);
    await page.evaluate('optionControls.fillOptionControlsFromMatch({}, false)');
    assert.deepEqual(await shownChoices(page), UNLIMITED_SIDE_AGREEMENT_OPTIONS);
  });
});

test('a read-only dialog disables the dropdowns, and an editable one enables them and applies what they show', async (t) => {
  await withOptionsPage(t, async (page) => {
    await page.evaluate('optionControls.lockOptionControls(false, 3)');
    assert.deepEqual(await disabledFlags(page), [true, true, true, true, true]);
    await page.evaluate('optionControls.lockOptionControls(true, 3)');
    assert.deepEqual(await disabledFlags(page), [false, false, false, false, false]);
    await pickChoices(page, OTHER_CHOICE);
    assert.deepEqual(await page.evaluate('optionControls.readMatchOptionsUpdate().sideAgreementOptions'), OTHER_CHOICE);
  });
});

test('closing the dialog gives the new-game screen back its own choices', async (t) => {
  await withOptionsPage(t, async (page) => {
    await pickChoices(page, CHOSEN);
    await page.evaluate('globalThis.memo = optionControls.captureOptionControls()');
    await page.evaluate(`optionControls.fillOptionControlsFromMatch(${JSON.stringify({ sideAgreementOptions: OTHER_CHOICE })}, false)`);
    await page.evaluate('optionControls.lockOptionControls(false, 3)');
    await page.evaluate('optionControls.restoreOptionControls(globalThis.memo)');
    assert.deepEqual(await shownChoices(page), CHOSEN);
    assert.deepEqual(await disabledFlags(page), [false, false, false, false, false]);
  });
});
