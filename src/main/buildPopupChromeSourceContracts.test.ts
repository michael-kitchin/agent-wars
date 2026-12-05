/**
 * Source contracts for shared build and hire popup chrome.
 * Run: `node dist/main/buildPopupChromeSourceContracts.test.js`
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countOccurrences, readRendererSource } from './testSupport/rendererSourceAssertions';

test('build and hire popups share the close row and count input', () => {
  const popup = readRendererSource('gameplay', 'buildQueuePopup.ts');
  const multi = readRendererSource('gameplay', 'buildQueueMultiPopup.ts');
  const hire = readRendererSource('gameplay', 'hirePanel.ts');
  const wrapper = readRendererSource('gameplay', 'buildHirePopup.ts');
  const formatting = readRendererSource('gameplay', 'buildQueuePopupFormatting.ts');
  for (const source of [popup, multi, hire, wrapper]) {
    assert.equal(countOccurrences(source, 'build-popup-close-row'), 0);
    assert.equal(countOccurrences(source, 'ArrowLeft'), 0);
    assert.equal(countOccurrences(source, 'build-count-input'), 0);
  }
  assert.equal(countOccurrences(popup, 'createBuildPopupCloseRow('), 1);
  assert.equal(countOccurrences(multi, 'createBuildPopupCloseRow('), 2);
  assert.equal(countOccurrences(hire, 'createBuildPopupCloseRow('), 1);
  assert.equal(countOccurrences(wrapper, 'createBuildPopupCloseRow('), 1);
  assert.equal(countOccurrences(popup, 'createBuildCountInput('), 1);
  assert.equal(countOccurrences(multi, 'createBuildCountInput('), 1);
  assert.equal(countOccurrences(hire, 'createBuildCountInput('), 1);
  assert.equal(countOccurrences(formatting, 'function createBuildPopupCloseRow('), 1);
  assert.equal(countOccurrences(formatting, 'function createBuildCountInput('), 1);
  assert.equal(countOccurrences(formatting, 'function readSanitizedBuildCount('), 1);
});
