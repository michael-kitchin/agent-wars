import type { GameApi, GameReadyIpcPayload } from '../../shared/ipcTypes';
import { READY_REQUEST_TIMEOUT_MS } from '../core/constants';
import { rendererSharedState as S } from '../core/state';
import {
  MAP_TOAST_SECTION_BULLET_INDENT,
  appendMapToastMessageBody,
  appendMapToastSectionHeader,
} from './mapToastBody';
import {
  isDeferredResolutionConsultRunning,
  isDeferredResolutionPlaybackConsultPending,
  isWaitingForPrecomputedAiOrders,
} from './aiPlanningState';
import { commanderSeatCostUsd, commanderPoolStatuses, longestPlanningElapsedMs } from './commanderPoolClient';
import { markCommanderLogLine, renderCommanderCards } from './commanderCardsUi';
import { setReadyButtonLabelAiWait, setReadyButtonLabelReady } from './readyButtonLabel';
import { isObservingRoster } from '../../shared/observeModeControls';
import { activeAiSeats } from '../../shared/seatRoster';
import { sideDisplayName } from '../../shared/sideNicknames';
import { replayActive } from '../replay/replayState';
import { commanderFooterLabel, commanderPlanningSentence, modelNameFromOptionLabel, commanderPlanningStatus } from '../../shared/commanderPlanningStatus';
export { updateOpenRouterToolCountLabels } from './openRouterToolCountLabels';

/**
 * Enables Ready and sets its label from the match and the commander pool.
 *
 * Purpose: The button stays disabled until the player can advance, and the label shows whose consult is running.
 * When to use: After Ready, Run, a consult, or a tactical annihilation dialog changes.
 * Expected outcome: Disables the control while the game is over, while any commander is still planning, while
 * deferred post-resolution / post-beat consultation is outstanding (`isDeferredResolutionPlaybackConsultPending`), or
 * while `readyRequestInFlight` is true. The "AI:" label uses the longest planning seat's elapsed time. Before that
 * seat is planning, a deferred consult that has been notified uses a local clock. During the playback that precedes
 * a deferred consultation, the label stays "Ready". Turning Run off returns the label to "Ready".
 * Exceptions: None. A missing button is skipped.
 */
export function updateReadyButtonState(): void {
  const readyBtn = typedElementById('ready-btn', HTMLButtonElement);
  if (!readyBtn) return;
  const gameOver = S.gameState?.gameOver ?? false;
  const deferredConsult = isDeferredResolutionPlaybackConsultPending();
  const waitingOnAi = isWaitingForPrecomputedAiOrders();
  const tacticalAnnihilationDialogOpen = S.tacticalAnnihilationOutcomeDialog != null || S.aiOnlyBattleResultSentence != null;
  readyBtn.disabled =
    gameOver || waitingOnAi || deferredConsult || S.readyRequestInFlight || tacticalAnnihilationDialogOpen || replayActive();
  const deferredClock = S.runButtonOn && isDeferredResolutionConsultRunning() && !waitingOnAi;

  if (waitingOnAi) {
    clearReadyAiWaitClock();
    setReadyButtonLabelAiWait(readyBtn, longestPlanningElapsedMs(), planningCommanderCount());
  } else if (deferredClock) {
    const now = Date.now();
    if (S.readyBtnAiWaitStartTime === null) {
      S.readyBtnAiWaitStartTime = now;
      S.readyBtnAiWaitIntervalId = setInterval(() => {
        if (S.readyBtnAiWaitStartTime === null) return;
        const btn = typedElementById('ready-btn', HTMLButtonElement);
        if (btn) setReadyButtonLabelAiWait(btn, Date.now() - S.readyBtnAiWaitStartTime, planningCommanderCount());
      }, 1000);
    }
    setReadyButtonLabelAiWait(readyBtn, now - (S.readyBtnAiWaitStartTime ?? now), planningCommanderCount());
  } else {
    clearReadyAiWaitClock();
    setReadyButtonLabelReady(readyBtn);
  }
  renderOpponentStatus();
}

/**
 * Stops the local clock used before a deferred consult shows up in the pool.
 *
 * Purpose: The pool's elapsed time replaces that clock once a seat is planning.
 * When to use: When the label switches to the pool clock, or back to "Ready".
 * Expected outcome: The interval is cleared and the start time is null.
 * Exceptions: None.
 */
function clearReadyAiWaitClock(): void {
  if (S.readyBtnAiWaitIntervalId !== null) {
    clearInterval(S.readyBtnAiWaitIntervalId);
    S.readyBtnAiWaitIntervalId = null;
  }
  S.readyBtnAiWaitStartTime = null;
}

/**
 * Writes the opponent's planning status: the Commanders tab's sentence and the footer line above Ready.
 *
 * Purpose: Shows whether opponent planning is on, which model plans, and what this match has cost, from any tab.
 * When to use: After Run, the opponent's wait, the selected model, or the match cost changes. `updateReadyButtonState`
 *   and `updateOpenRouterCostLabel` call it.
 * Expected outcome: `#commander-status-text` reads "Opponent planning is on." or "... is off." The footer line's
 *   `data-status` is `off`, `on`, or `planning`, with the matching label, the selected model's name (or "No model"),
 *   and the match cost. The wait is the one Ready's "AI:" timer shows.
 * Exceptions: None; missing elements are skipped.
 */
export function renderOpponentStatus(): void {
  const seats = S.gameState?.seats ?? [];
  const active = seats.length === 0 ? [] : activeAiSeats(seats);
  const statuses = commanderPoolStatuses();
  const ready = active.filter((seat) => statuses.find((row) => row.seatId === seat.seatId)?.status === 'ready').length;
  const status = commanderPlanningStatus(S.runButtonOn, isWaitingForPrecomputedAiOrders());
  const observing = isObservingRoster(seats);
  const sentence = document.getElementById('commander-status-text');
  if (sentence) sentence.textContent = commanderPlanningSentence(S.runButtonOn, active.length || 1);
  document.getElementById('commander-status-line')?.setAttribute('data-status', status);
  const label = document.getElementById('commander-status-label');
  if (label) label.textContent = commanderFooterLabel({ status, ready, active: active.length, observing });
  renderCommanderCards();
  const modelSelect = typedElementById('openrouter-model', HTMLSelectElement);
  const selectedOption = modelSelect && modelSelect.value ? modelSelect.selectedOptions[0] : undefined;
  const model = document.getElementById('commander-status-model');
  if (model) model.textContent = modelNameFromOptionLabel(selectedOption?.textContent ?? '');
  const cost = document.getElementById('commander-status-cost');
  if (cost) cost.textContent = formatOpenRouterCost(commanderSeatCostUsd());
}

/**
 * Formats a dollar amount for the match cost labels.
 *
 * Purpose: The footer and the cost readout share one currency format.
 * When to use: Any label that shows commander spend.
 * Expected outcome: A USD string with two fraction digits, for example "$0.00".
 * Exceptions: None.
 */
export function formatOpenRouterCost(dollars: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

/**
 * Writes the match cost onto the cost readout and the footer status line.
 *
 * Purpose: Both labels stay on the sum of commander spend.
 * When to use: After a consult records a cost, and when the footer is refreshed.
 * Expected outcome: `#openrouter-cost` shows the formatted sum. The footer status line shows the same cost.
 * Exceptions: None. A missing cost element is skipped.
 */
export function updateOpenRouterCostLabel(): void {
  const el = document.getElementById('openrouter-cost');
  if (el) el.textContent = formatOpenRouterCost(commanderSeatCostUsd());
  renderOpponentStatus();
}

/**
 * Adds one timestamped line to the AI activity log and scrolls to it.
 *
 * Purpose: The player reads model calls, retries, and errors in one running list.
 * When to use: For every AI interaction or error line the renderer reports.
 * Expected outcome: A new line with the local time and `line`, styled as an error when `isError` is true. The log
 *   scrolls to that line while it is shown. A missing log is a no-op.
 * Exceptions: None.
 */
export function appendOpenRouterLog(line: string, isError = false, seatId?: string): void {
  const el = document.getElementById('openrouter-log');
  if (!el) return;
  const time = new Date().toLocaleTimeString();
  const span = document.createElement('div');
  if (seatId) span.dataset.seatId = seatId;
  span.textContent = `${time} ${activitySeatPrefix(seatId)}${line}`;
  if (isError) span.className = 'chrome-error';
  markCommanderLogLine(span);
  el.appendChild(span);
  scrollOpenRouterLogToEnd();
}

/**
 * The turn tag and display name in front of a consult line.
 *
 * Purpose: The activity log says which commander the line belongs to.
 * When to use: `appendOpenRouterLog` when the line carries a seat.
 * Expected outcome: "T7 E. Turkey " or an empty string when the line has no seat.
 * Exceptions: None.
 */
function activitySeatPrefix(seatId: string | undefined): string {
  if (!seatId) return '';
  const seat = S.gameState?.seats?.find((row) => row.seatId === seatId);
  const name = seat ? sideDisplayName(seat) : seatId;
  const turn = S.gameState?.turnNumber;
  return `${turn ? `T${turn} ` : ''}${name} `;
}

/**
 * How many commanders are planning right now.
 *
 * Purpose: Ready's wait label counts them.
 * When to use: `updateReadyButtonState`.
 * Expected outcome: The number of pool rows whose status is `planning`.
 * Exceptions: None.
 */
function planningCommanderCount(): number {
  return commanderPoolStatuses().filter((row) => row.status === 'planning').length;
}

/**
 * Scrolls the AI activity log to its newest line.
 *
 * Purpose: A line added while the log is hidden cannot scroll it, so the log is scrolled again when it is shown.
 * When to use: After a line is appended, and each time the console's Commanders tab is shown.
 * Expected outcome: `#openrouter-log` shows its last line. A missing log is a no-op; a hidden log keeps its position.
 * Exceptions: None.
 */
export function scrollOpenRouterLogToEnd(): void {
  const el = document.getElementById('openrouter-log');
  if (el) el.scrollTop = el.scrollHeight;
}

/**
 * Empties the AI activity log so a new match does not keep lines from the previous one.
 *
 * When to use: After a new match replaces the seats, before the cost label refresh.
 * Expected outcome: `#openrouter-log` has no child nodes. A missing node is a no-op.
 * Exceptions: None.
 */
export function clearOpenRouterLog(): void {
  const el = document.getElementById('openrouter-log');
  if (el) el.textContent = '';
}

export { MAP_TOAST_SECTION_BULLET_INDENT, appendMapToastMessageBody, appendMapToastSectionHeader };

export {
  hideAiStrategyToast,
  hideMapToast,
  hidePlanningChromeToasts,
  restartAiStrategyToastTimer,
  setAiStrategyToastHiddenListener,
  showFilledAiStrategyToast,
  showMapToast,
  type MapToastOptions,
} from '../chrome/mapToasts';
import { typedElementById } from '../chrome/domLookup';

/**
 * Calls Ready and rejects when the IPC does not settle in time.
 *
 * Purpose: A hung Ready must not leave the button disabled forever.
 * When to use: The Ready click handler.
 * Expected outcome: The Ready result, or a rejection when `ready` is missing or the wait exceeds `READY_REQUEST_TIMEOUT_MS`.
 * Exceptions: Throws `Ready action unavailable.` when the bridge has no `ready`. Rejects with a timeout error when the IPC does not settle.
 */
export async function callReadyWithTimeout(
  payload: GameReadyIpcPayload
): Promise<Awaited<ReturnType<NonNullable<GameApi['ready']>>>> {
  if (!window.gameApi?.ready) {
    throw new Error('Ready action unavailable.');
  }
  return Promise.race([
    window.gameApi.ready(payload as never),
    new Promise<never>((_resolve, reject) => {
      setTimeout(
        () => reject(new Error(`Ready request timed out after ${READY_REQUEST_TIMEOUT_MS}ms`)),
        READY_REQUEST_TIMEOUT_MS
      );
    }),
  ]);
}
