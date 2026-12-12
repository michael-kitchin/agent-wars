/**
 * Contracts for the full-detail consultation exchange log.
 * Run with: node dist/main/openRouter/consultExchangeLog.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { largestHomeRegions } from '../testSupport/scenarioFixtures';
import { withEnvValue } from '../testSupport/withEnvValue';
import { withSeatedTempGameDb } from '../testSupport/withSeatedTempGameDb';
import { createConsultExchangeLog, type ConsultExchangeRequest } from './consultExchangeLog';

/**
 * Opens a seated match with full detail on and runs one case.
 *
 * Purpose: The log reads the open match, so every case needs one.
 * When to use: Each case in this file.
 * Expected outcome: The case runs with the flag on.
 * Exceptions: Propagates the case's failure.
 */
function withLog(run: () => void): void {
  const regions = largestHomeRegions(2);
  withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', () => {
    withSeatedTempGameDb('aw-exchange-log-', {
      gameMapId: 'global',
      seats: regions.map((homeRegion) => ({ kind: 'ai' as const, homeRegion })),
    }, run);
  });
}

/**
 * Rebuilds the full messages of request `index` from the stored parts.
 *
 * Purpose: The documented rebuild rule is the contract.
 * When to use: Comparing stored requests with what was sent.
 * Expected outcome: The messages the request carried.
 * Exceptions: None.
 */
function rebuild(requests: readonly ConsultExchangeRequest[], index: number): unknown[] {
  let full: unknown[] = [];
  for (let i = 0; i <= index; i += 1) full = [...full.slice(0, requests[i]!.sharedMessageCount), ...requests[i]!.messages];
  return full;
}

test('two requests rebuild exactly, even when the source array changed after the first note', () => {
  withLog(() => {
    const log = createConsultExchangeLog();
    assert.ok(log);
    const messages: unknown[] = [{ role: 'system', content: 'rules' }, { role: 'user', content: 'situation' }];
    const first = JSON.parse(JSON.stringify(messages)) as unknown[];
    log.noteRequest('round1', { model: 'm', messages })({ ok: true, status: 200, headers: {}, bodyText: '{}' });
    messages.push({ role: 'assistant', content: 'tool call' });
    const second = JSON.parse(JSON.stringify(messages)) as unknown[];
    log.noteRequest('round2', { model: 'm', messages });
    const requests = log.requests();
    assert.deepEqual(rebuild(requests, 0), first);
    assert.deepEqual(rebuild(requests, 1), second);
    assert.equal(requests[1]!.sharedMessageCount, 2);
    assert.equal(requests[1]!.settings, null);
    assert.equal(requests[1]!.messages.length, 1);
  });
});

test('a changed earlier message lowers the shared count', () => {
  withLog(() => {
    const log = createConsultExchangeLog();
    assert.ok(log);
    log.noteRequest('a', { model: 'm', messages: [{ content: 'one' }, { content: 'two' }] });
    log.noteRequest('b', { model: 'm', messages: [{ content: 'one' }, { content: 'TWO' }, { content: 'three' }] });
    assert.equal(log.requests()[1]!.sharedMessageCount, 1);
  });
});

test('a failed reply keeps its status and no error text', () => {
  withLog(() => {
    const log = createConsultExchangeLog();
    assert.ok(log);
    log.noteRequest('a', { model: 'm', messages: [] })({ ok: false, error: 'account acct-123 has no credit', status: 402 });
    assert.deepEqual(log.requests()[0]!.reply, { ok: false, status: 402 });
    assert.equal(JSON.stringify(log.requests()).includes('acct-123'), false);
  });
});

test('with the flag off there is no log', () => {
  const regions = largestHomeRegions(2);
  withSeatedTempGameDb('aw-exchange-log-off-', {
    gameMapId: 'global',
    seats: regions.map((homeRegion) => ({ kind: 'ai' as const, homeRegion })),
  }, () => assert.equal(createConsultExchangeLog(), null));
});
