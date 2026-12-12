/**
 * The requests and replies of one consultation, kept for full-detail recording.
 *
 * Purpose: The port compares briefing text exactly, and telemetry holds only totals. A consultation resends its whole conversation each round, so only the messages new since the previous request are stored.
 * When to use: Create one log before a consultation changes any state, note each request as it is sent, and hand the log to `recordConsultationExchange` when the consultation ends.
 * Expected outcome: Null when full detail is off, so nothing is kept. Nothing here throws into a consultation.
 * Exceptions: None.
 */

import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { logDebug, logError, logTrace } from '../logger';
import { isFullDetailRequested } from '../recorder/fullDetailFlag';
import { buildFullStatePayload, type FramePayload } from '../recorder/matchFrameCapture';
import { isRecorderEnabled } from '../recorder/matchRecorder';
import type { OpenRouterChatTransportResult } from './openRouterChatTransport';

/**
 * One request of a consultation and its reply.
 *
 * Contract: To rebuild request N, take request N-1's full messages, keep the first `sharedMessageCount`, and append `messages`.
 * When to use: Read from `ConsultExchangeLog.requests`.
 * Expected outcome: Enough to rebuild the exact body that was sent.
 * Exceptions: None.
 */
export interface ConsultExchangeRequest {
  /**
   * The label the sender gave the request.
   *
   * Contract: Free text such as `requestTalk`.
   * When to use: Telling the rounds apart.
   * Expected outcome: Never empty.
   * Exceptions: None.
   */
  readonly requestLabel: string;
  /**
   * The request body without its messages.
   *
   * Contract: Null means it is the same as the previous request's settings.
   * When to use: Rebuilding the body.
   * Expected outcome: Model, token limit, tools, and the other settings.
   * Exceptions: None.
   */
  readonly settings: Readonly<Record<string, unknown>> | null;
  /**
   * How many leading messages repeat the previous request's messages.
   *
   * Contract: Zero for the first request.
   * When to use: Rebuilding the body.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly sharedMessageCount: number;
  /**
   * The messages after the shared ones.
   *
   * Contract: Copied when the request was noted.
   * When to use: Rebuilding the body.
   * Expected outcome: Exactly what the model received after the shared messages.
   * Exceptions: None.
   */
  readonly messages: readonly unknown[];
  /**
   * The reply.
   *
   * Contract: Null until the reply arrives. A failed reply keeps only its status, because provider error text can contain account details.
   * When to use: Comparing replies.
   * Expected outcome: The raw body text for a success.
   * Exceptions: None.
   */
  readonly reply:
    | { readonly ok: true; readonly status: number; readonly bodyText: string }
    | { readonly ok: false; readonly status: number | null }
    | null;
}

/**
 * The exchanges of one consultation.
 *
 * Purpose: The seam between the transport helper and the recorder.
 * When to use: One per consultation.
 * Expected outcome: See each member.
 * Exceptions: None.
 */
export interface ConsultExchangeLog {
  /**
   * The match state when the consultation began, before it changed any stored state.
   *
   * Contract: A frame plus the growing log tables (`buildFullStatePayload`).
   * When to use: Rebuilding the briefing the model was given.
   * Expected outcome: No machine-local values.
   * Exceptions: None.
   */
  readonly stateAtStart: FramePayload;
  /**
   * Notes one request as it is sent, and returns the function that notes its result.
   *
   * Contract: Copies the body to JSON when called, because the tool loop keeps adding to the same `messages` array.
   * When to use: Just before the post.
   * Expected outcome: The returned function stores the reply. Nothing throws.
   * Exceptions: None.
   */
  noteRequest(
    requestLabel: string,
    body: Readonly<Record<string, unknown>>
  ): (result: OpenRouterChatTransportResult) => void;
  /**
   * The requests noted so far.
   *
   * Contract: In send order.
   * When to use: When the consultation ends.
   * Expected outcome: A fresh list each call.
   * Exceptions: None.
   */
  requests(): readonly ConsultExchangeRequest[];
}

/**
 * A request as kept in memory, with its messages as JSON text.
 *
 * Purpose: Messages are compared by their text, so they are kept as text until they are read.
 * When to use: Inside the log only.
 * Expected outcome: One entry per noted request.
 * Exceptions: None.
 */
interface StoredRequest {
  /**
   * The request label.
   *
   * Contract: As given.
   * When to use: `requests`.
   * Expected outcome: The label.
   * Exceptions: None.
   */
  readonly requestLabel: string;
  /**
   * Settings JSON, or null when equal to the previous request's.
   *
   * Contract: JSON text.
   * When to use: `requests`.
   * Expected outcome: Parsed there.
   * Exceptions: None.
   */
  readonly settingsText: string | null;
  /**
   * The leading messages shared with the previous request.
   *
   * Contract: A count.
   * When to use: `requests`.
   * Expected outcome: The stored count.
   * Exceptions: None.
   */
  readonly sharedMessageCount: number;
  /**
   * JSON text of the messages after the shared ones.
   *
   * Contract: One text per message.
   * When to use: `requests`.
   * Expected outcome: Parsed there.
   * Exceptions: None.
   */
  readonly messageTexts: readonly string[];
  /**
   * The reply, once noted.
   *
   * Contract: Null until then.
   * When to use: `requests`.
   * Expected outcome: The stored reply.
   * Exceptions: None.
   */
  reply: ConsultExchangeRequest['reply'];
}

/**
 * Creates the log for one consultation.
 *
 * Purpose: Reads the state before the consultation changes it, so the briefing can be rebuilt.
 * When to use: Before the consultation's first state change.
 * Expected outcome: Null when full detail is off, the recorder is off, there is no database, or the state could not be read.
 * Exceptions: None. A failed read is logged and returns null.
 */
export function createConsultExchangeLog(): ConsultExchangeLog | null {
  logDebug('consultExchangeLog createConsultExchangeLog', { fullDetail: isFullDetailRequested() });
  if (!isFullDetailRequested() || !isRecorderEnabled() || !hasDbHandle()) return null;
  let stateAtStart: FramePayload;
  try {
    stateAtStart = buildFullStatePayload(gameDbOps);
  } catch (err) {
    logError('consultExchangeLog createConsultExchangeLog failed', { err });
    return null;
  }
  const stored: StoredRequest[] = [];
  let previousMessageTexts: readonly string[] = [];
  let previousSettingsText: string | null = null;
  return {
    stateAtStart,
    noteRequest(requestLabel, body) {
      const entry = storeRequest(requestLabel, body, previousMessageTexts, previousSettingsText);
      if (!entry) return () => undefined;
      stored.push(entry.request);
      previousMessageTexts = entry.allMessageTexts;
      previousSettingsText = entry.settingsText;
      return (result) => {
        entry.request.reply = result.ok
          ? { ok: true, status: result.status, bodyText: result.bodyText }
          : { ok: false, status: result.status ?? null };
      };
    },
    requests() {
      return stored.map(readRequest);
    },
  };
}

/**
 * Copies one request body to text and finds what it shares with the previous request.
 *
 * Purpose: Only the messages after the shared leading ones are stored.
 * When to use: `noteRequest`.
 * Expected outcome: The stored request with the full message texts and settings text, or null when the body cannot be serialized.
 * Exceptions: None. A body that cannot be copied is logged and skipped.
 */
function storeRequest(
  requestLabel: string,
  body: Readonly<Record<string, unknown>>,
  previousMessageTexts: readonly string[],
  previousSettingsText: string | null
): { readonly request: StoredRequest; readonly allMessageTexts: readonly string[]; readonly settingsText: string } | null {
  try {
    const { messages, ...settings } = body;
    const messageTexts = (Array.isArray(messages) ? messages : []).map((message) => JSON.stringify(message));
    const settingsText = JSON.stringify(settings);
    let shared = 0;
    while (shared < previousMessageTexts.length && shared < messageTexts.length && previousMessageTexts[shared] === messageTexts[shared]) {
      shared += 1;
    }
    logTrace('consultExchangeLog storeRequest', { requestLabel, messageCount: messageTexts.length, shared });
    return {
      request: {
        requestLabel,
        settingsText: settingsText === previousSettingsText ? null : settingsText,
        sharedMessageCount: shared,
        messageTexts: messageTexts.slice(shared),
        reply: null,
      },
      allMessageTexts: messageTexts,
      settingsText,
    };
  } catch (err) {
    logError('consultExchangeLog storeRequest failed', { requestLabel, err });
    return null;
  }
}

/**
 * Turns a stored request back into its readable form.
 *
 * Purpose: The messages and settings are parsed only when the log is read.
 * When to use: `requests`.
 * Expected outcome: A `ConsultExchangeRequest`.
 * Exceptions: None.
 */
function readRequest(request: StoredRequest): ConsultExchangeRequest {
  return {
    requestLabel: request.requestLabel,
    settings: request.settingsText === null ? null : (JSON.parse(request.settingsText) as Record<string, unknown>),
    sharedMessageCount: request.sharedMessageCount,
    messages: request.messageTexts.map((text) => JSON.parse(text) as unknown),
    reply: request.reply,
  };
}
