/**
 * The Agreements section of Game Options keeps its contract in the files the screen loads.
 *
 * Purpose: The markup, the layout, and the wiring are checked by reading the files, so they are checked on a machine with no browser too. `rendererAgreementOptionsBehavior.test.ts` runs the dropdowns' behavior.
 * When to use: `npm run build:main`, then `node dist/main/rendererAgreementOptionsContracts.test.js`.
 * Expected outcome: The markup, the stylesheet, and the option modules match the section's contract.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';
import { SIDE_AGREEMENT_KINDS } from '../shared/sideAgreements';
import { getFunctionSource, readRendererSource } from './testSupport/rendererSourceAssertions';

/**
 * Reads a file from the repo root.
 *
 * Purpose: The contract checks the page markup and stylesheet, which the renderer bundle does not contain.
 * When to use: Each test that reads HTML or CSS.
 * Expected outcome: The file's UTF-8 text.
 * Exceptions: Throws when the file cannot be read.
 */
function readRepoFile(...segments: string[]): string {
  return fs.readFileSync(path.resolve(process.cwd(), ...segments), 'utf8');
}

/**
 * The id of one kind's dropdown.
 *
 * Purpose: Each case names the dropdowns the same way the markup does.
 * When to use: The dropdown cases.
 * Expected outcome: The kind with `_` replaced by `-`, between the prefix and `-select`.
 * Exceptions: None.
 */
function selectIdFor(kind: string): string {
  return `new-game-agreement-${kind.replaceAll('_', '-')}-select`;
}

/**
 * The markup of one dropdown.
 *
 * Purpose: Option and tooltip checks look at one control, not the whole page.
 * When to use: The dropdown cases.
 * Expected outcome: The text from the control's `<select` to its `</select>`.
 * Exceptions: Throws an assertion error when the control is missing.
 */
function selectMarkup(html: string, kind: string): string {
  const marker = html.indexOf(`<select id="${selectIdFor(kind)}"`);
  assert.notEqual(marker, -1, kind);
  return html.slice(marker, html.indexOf('</select>', marker));
}

test('the Agreements section sits between Rules and Other', () => {
  const html = readRepoFile('static', 'index.html');
  const rules = html.indexOf('id="new-game-section-rules"');
  const agreements = html.indexOf('id="new-game-section-agreements"');
  const other = html.indexOf('id="new-game-section-other"');
  assert.ok(rules !== -1 && agreements > rules && other > agreements, `${rules} ${agreements} ${other}`);
});

test('each kind has a dropdown with the four choices, Default selected, and a tip', () => {
  const html = readRepoFile('static', 'index.html');
  for (const kind of SIDE_AGREEMENT_KINDS) {
    const markup = selectMarkup(html, kind);
    const order = ['value="off"', 'value="exclusive"', 'value="limited" selected', 'value="unlimited"'].map((value) => markup.indexOf(value));
    assert.ok(order.every((position, index) => position !== -1 && (index === 0 || position > order[index - 1]!)), `${kind} ${order.join(',')}`);
    assert.ok(markup.includes('data-control-tooltip="'), kind);
  }
});

test('information sharing sits alone on the last row', () => {
  const html = readRepoFile('static', 'index.html');
  const start = html.indexOf('class="new-game-agreements-last"');
  assert.notEqual(start, -1);
  const lastRow = html.slice(start, html.indexOf('</div>', start));
  for (const kind of SIDE_AGREEMENT_KINDS) {
    assert.equal(lastRow.includes(selectIdFor(kind)), kind === 'information_sharing', kind);
  }
});

test('the Game Options button names the section', () => {
  const html = readRepoFile('static', 'index.html');
  const marker = html.indexOf('id="new-game-options-btn"');
  const tag = html.slice(marker, html.indexOf('>', marker));
  assert.ok(tag.includes('bonuses, agreements, fog of war'), tag);
});

test('the stylesheet is linked and centers the last row', () => {
  assert.ok(readRepoFile('static', 'index.html').includes('href="newGameAgreements.css"'));
  const css = readRepoFile('static', 'newGameAgreements.css');
  assert.ok(css.includes('.new-game-agreements-last'));
  assert.ok(css.includes('grid-column: 1 / -1'));
});

test('a new match sends the choices and the screen resets them', () => {
  const options = readRendererSource('gameplay', 'newGameOptionsUi.ts');
  assert.ok(getFunctionSource(options, 'readNewGameOptionChoices').includes('readNewGameSideAgreementOptions()'));
  assert.ok(getFunctionSource(options, 'resetNewGameOptionControls').includes('setNewGameSideAgreementOptions('));
});

test('the in-match dialog shows the stored choices', () => {
  const controls = readRendererSource('gameplay', 'matchOptionsControls.ts');
  assert.ok(getFunctionSource(controls, 'fillOptionControlsFromMatch').includes('setNewGameSideAgreementOptions('));
});

test('the in-match dialog sends the choices', () => {
  const controls = readRendererSource('gameplay', 'matchOptionsControls.ts');
  assert.ok(getFunctionSource(controls, 'readMatchOptionsUpdate').includes('sideAgreementOptions'));
});

test('the agreement dropdowns are editable with the rest', () => {
  const lock = getFunctionSource(readRendererSource('gameplay', 'matchOptionsControls.ts'), 'lockOptionControls');
  const editable = lock.indexOf('if (!editable)');
  assert.ok(editable !== -1 && lock.indexOf('NEW_GAME_AGREEMENT_SELECT_IDS') > editable);
  assert.equal(/NEW_GAME_AGREEMENT_SELECT_IDS\)\) \{[^}]*disabled = true/.test(lock), false);
});
