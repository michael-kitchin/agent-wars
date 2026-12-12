/**
 * Stores the agreements of one strategic talk reply.
 *
 * Purpose: A reply entry becomes a stored agreement, or a change to one, only when it passes the limits that depend on the match.
 * When to use: From `persistTalkRound`, inside its transaction, once per commander that sent agreements.
 * Expected outcome: Each accepted entry is stored and recorded. Each refused entry is counted. One refused by the match's agreement limits is also reported to the caller.
 * Exceptions: Propagates a SQLite error to the caller, whose transaction rolls back the whole round.
 */

import { logDebug, logInfo } from '../logger';
import { createUnseededRandom } from '../seededRng';
import { gameDbOps } from '../gameDb/dbConnection';
import {
  getSideAgreement,
  insertSideAgreement,
  listSideAgreementsForSeat,
  updateSideAgreement,
  type SideAgreementRow,
} from '../gameDb/sideAgreementStore';
import type { SideAgreementNotRecorded } from '../gameDb/sideAgreementLimitNotes';
import { recordSideAgreementRecorded } from '../recorder/sideAgreementRecordingEvents';
import type { TalkReplyAgreement } from '../openRouter/talk/sideAgreementReply';
import type { StepKey } from '../../shared/matchRecording';
import type { AiSeatId } from '../../shared/seatIds';
import { chooseNewAgreementIndexes, type SideAgreementLimits, type SideAgreementNewRequest } from '../../shared/sideAgreementCapRules';
import {
  isOpenSideAgreementStanding,
  resolveSideAgreementEndTurn,
  SIDE_AGREEMENT_MAX_OPEN_PER_SIDE,
  SIDE_AGREEMENT_NEW_STATUSES,
  sideAgreementStanding,
  type SideAgreementKind,
} from '../../shared/sideAgreements';
import { endSideAgreementByGame } from './sideAgreementGameClose';
import { STRATEGIC_ZONE_CODE_TRANSLATOR, zoneCodesToH3, type ZoneCodeTranslator } from './sideAgreementZoneCodes';

/**
 * What `persistTalkAgreements` needs.
 *
 * Contract: All fields except `zoneTranslator`, `limits`, and `random` are required.
 * When to use: One call per commander's reply.
 * Expected outcome: The values the entries are stored with.
 * Exceptions: None.
 */
export interface PersistTalkAgreementsArgs {
  /**
   * The commander that sent the reply.
   *
   * Contract: An AI seat id.
   * When to use: The owner of every stored row.
   * Expected outcome: Only this seat's agreements are created or changed.
   * Exceptions: None.
   */
  readonly seatId: AiSeatId;
  /**
   * The step of the talk round.
   *
   * Contract: A strategic step. A tactical step stores nothing.
   * When to use: The current turn and the recorder events.
   * Expected outcome: Its turn is the start turn of a new agreement.
   * Exceptions: None.
   */
  readonly step: StepKey;
  /**
   * The entries that passed the reply rules.
   *
   * Contract: From `parseTalkReply`.
   * When to use: The entries to store, in order.
   * Expected outcome: Each is stored or counted as dropped.
   * Exceptions: None.
   */
  readonly agreements: readonly TalkReplyAgreement[];
  /**
   * The seats still in the match.
   *
   * Contract: Seat ids.
   * When to use: Refusing a new agreement with a side that left, and working out standing.
   * Expected outcome: A seat missing here counts as out of the match.
   * Exceptions: None.
   */
  readonly activeSeatIds: ReadonlySet<string>;
  /**
   * The lookups for hex codes.
   *
   * Contract: Defaults to the strategic registry.
   * When to use: A test passes a fake.
   * Expected outcome: Used for every no-entry zone.
   * Exceptions: None.
   */
  readonly zoneTranslator?: ZoneCodeTranslator;
  /**
   * The agreement limits in force.
   *
   * Contract: Omitted or null means no cap and no replacement.
   * When to use: A strategic reply of a running match.
   * Expected outcome: New entries past a cap are not recorded, and a one-per-side kind keeps only the newest.
   * Exceptions: None.
   */
  readonly limits?: SideAgreementLimits | null;
  /**
   * The draw that breaks a tie between equally good choices.
   *
   * Contract: Returns a number from 0 up to, not including, 1. Defaults to a recorded `Math.random` source.
   * When to use: A test passes a fixed value.
   * Expected outcome: Used once per reply when limits are given.
   * Exceptions: None.
   */
  readonly random?: () => number;
}

/**
 * What storing one reply's agreements did.
 *
 * Purpose: The caller remembers what the limits dropped.
 * When to use: The result of `persistTalkAgreements`.
 * Expected outcome: Every entry is counted once as stored or dropped.
 * Exceptions: None.
 */
export interface PersistTalkAgreementsResult {
  /**
   * Entries that were stored or applied.
   *
   * Contract: Includes an unchanged resend.
   * When to use: Logging and tests.
   * Expected outcome: Zero or more.
   * Exceptions: None.
   */
  readonly storedCount: number;
  /**
   * Entries that were refused for any reason.
   *
   * Contract: Includes the entries in `notRecorded`.
   * When to use: Logging and tests.
   * Expected outcome: Zero or more.
   * Exceptions: None.
   */
  readonly droppedCount: number;
  /**
   * New entries that a limit of their kind refused.
   *
   * Contract: An entry refused for another reason, including only for want of room with its side, is not listed.
   * When to use: Telling the commander what was not recorded.
   * Expected outcome: In reply order, possibly empty.
   * Exceptions: None.
   */
  readonly notRecorded: readonly SideAgreementNotRecorded[];
}

/**
 * The hexes of an entry's no-entry zone.
 *
 * Purpose: Both passes refuse a zone that names no known hex.
 * When to use: Before an entry is stored.
 * Expected outcome: The hexes, an empty list for any other kind, or null for a no-entry zone with no hex.
 * Exceptions: None.
 */
function entryZoneH3(entry: TalkReplyAgreement, translator: ZoneCodeTranslator): readonly string[] | null {
  if (entry.kind !== 'no_entry_zone') return [];
  const { h3 } = zoneCodesToH3(entry.zoneCodes, translator);
  return h3.length > 0 ? h3 : null;
}

/**
 * The end turn a new agreement would get.
 *
 * Purpose: The pick and the insert fix it the same way.
 * When to use: For an entry with id 0.
 * Expected outcome: The end turn, or null when it cannot be fixed.
 * Exceptions: None.
 */
function newAgreementEndTurn(entry: TalkReplyAgreement, currentTurn: number): number | null {
  return resolveSideAgreementEndTurn({ startTurn: currentTurn, currentTurn, requestedEndTurn: entry.endTurn });
}

/**
 * Keeps the refused entries that a limit of their kind explains.
 *
 * Purpose: The note tells the commander that a kind's limit stopped an entry. An entry refused only for want of room with its side would be explained wrongly, so it is left out.
 * When to use: After a reply is stored, with the commander's agreements that are open then.
 * Expected outcome: Every `kind_unavailable` entry, and each `over_limit` entry whose kind is open with at least as many sides as its cap.
 * Exceptions: None.
 */
function entriesExplainedByKindLimit(
  refused: readonly SideAgreementNotRecorded[],
  openAfter: readonly SideAgreementRow[]
): readonly SideAgreementNotRecorded[] {
  return refused.filter((entry) => {
    if (entry.cause === 'kind_unavailable') return true;
    const sides = openAfter.filter((row) => row.kind === entry.kind).map((row) => row.counterpartSeatId);
    return new Set(sides).size >= entry.cap;
  });
}

/**
 * Stores or changes the agreements of one talk reply.
 *
 * Purpose: Applies the limits that depend on the match: who is still in it, how many agreements are open with one side, how long an agreement may run, and how many sides each kind allows.
 * When to use: Inside the talk round's transaction. This function opens none.
 * Expected outcome: Nothing happens, and zeros are returned, unless the step is strategic. Changes to existing agreements (positive id) are applied first, then new entries, each group in reply order. With `limits`, the new entries that nothing else would stop are chosen between so that as many as possible fit each kind's cap and the room with each side, and the rest are not stored. `notRecorded` lists those of the rest whose kind cannot be used, or is open with as many sides as its cap once the reply is stored. For a one-per-side kind, a new agreement ends the commander's older open agreements of that kind with that side, and those do not count against the room. A new entry (id 0) is dropped when its side or third side is out, its status is not `proposed` or `active`, the commander already holds `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` open agreements with that side, its end turn cannot be fixed, or a no-entry zone translates to no hex. A new entry that repeats an open agreement of the same side, kind, third side, terms, and zone is applied to that agreement as a change, so it adds no copy. A change (positive id) is dropped when the agreement is missing, belongs to another seat, differs in side or kind, is not open, or has an end turn or zone that cannot be fixed. A change that alters a stored field is recorded with the previous status. An unchanged entry counts as stored.
 * Exceptions: Propagates a SQLite error.
 */
export function persistTalkAgreements(args: PersistTalkAgreementsArgs): PersistTalkAgreementsResult {
  const { seatId, step, agreements, activeSeatIds, limits } = args;
  logDebug('sideAgreementTalkPersistence persistTalkAgreements', { seatId, turnNumber: step.turnNumber, entryCount: agreements.length });
  if (step.scope !== 'strategic') return { storedCount: 0, droppedCount: 0, notRecorded: [] };
  const currentTurn = step.turnNumber;
  const translator = args.zoneTranslator ?? STRATEGIC_ZONE_CODE_TRANSLATOR;
  let storedCount = 0;
  let droppedCount = 0;
  const refusedByLimits: SideAgreementNotRecorded[] = [];

  /**
   * Lists the commander's open agreements right now.
   *
   * Purpose: Includes agreements stored or ended earlier in this same call, because they are already in the table.
   * When to use: Before each decision that depends on what is open.
   * Expected outcome: The proposed and active agreements that have not expired or lapsed, in id order.
   * Exceptions: Propagates a SQLite error.
   */
  const openRows = (): SideAgreementRow[] =>
    listSideAgreementsForSeat(gameDbOps, seatId).filter((row) =>
      isOpenSideAgreementStanding(
        sideAgreementStanding({ status: row.status, endTurn: row.endTurn, currentTurn, counterpartActive: activeSeatIds.has(row.counterpartSeatId) })
      )
    );

  /**
   * Finds an open agreement that a new entry only repeats.
   *
   * Purpose: A model that proposes the same deal again with id 0 (it forgot or ignored the id) must not stack copies that each count toward the limit and show in the ledger and the chart.
   * When to use: Before a new entry (id 0) is stored.
   * Expected outcome: The lowest-id open agreement of this commander with the same other side, kind, third side, and terms (compared without regard to case), and for a no-entry zone the same hexes in the same order. Null when there is none.
   * Exceptions: Propagates a SQLite error.
   */
  const findOpenDuplicate = (entry: TalkReplyAgreement, zoneH3: readonly string[]): SideAgreementRow | null => {
    const terms = entry.terms.toLowerCase();
    return (
      openRows().find(
        (row) =>
          row.counterpartSeatId === entry.withSeatId &&
          row.kind === entry.kind &&
          row.againstSeatId === entry.againstSeatId &&
          row.terms.toLowerCase() === terms &&
          row.zoneH3.length === zoneH3.length &&
          row.zoneH3.every((hex, index) => hex === zoneH3[index])
      ) ?? null
    );
  };

  /**
   * Applies one entry to an agreement that already exists.
   *
   * Purpose: One path serves a change by id and a repeated proposal, so both are checked and recorded the same way.
   * When to use: When the entry names, or repeats, an existing agreement.
   * Expected outcome: True when the entry is stored, including an unchanged resend. False when the agreement is not this commander's, differs in side or kind, is no longer open, or its end turn cannot be fixed. A change that alters a stored field is recorded with the previous status. An active agreement sent as `proposed` stays active.
   * Exceptions: Propagates a SQLite error.
   */
  const applyToExisting = (existing: SideAgreementRow | null, entry: TalkReplyAgreement, zoneH3: readonly string[]): boolean => {
    if (!existing || existing.seatId !== seatId || existing.counterpartSeatId !== entry.withSeatId || existing.kind !== entry.kind) return false;
    const standing = sideAgreementStanding({
      status: existing.status,
      endTurn: existing.endTurn,
      currentTurn,
      counterpartActive: activeSeatIds.has(existing.counterpartSeatId),
    });
    const endTurn = resolveSideAgreementEndTurn({ startTurn: existing.startTurn, currentTurn, requestedEndTurn: entry.endTurn });
    if (!isOpenSideAgreementStanding(standing) || endTurn === null) return false;
    // Sending an active agreement again as `proposed` never takes back an acceptance that was already recorded. To end
    // one, the commander sets a closing status.
    const status = existing.status === 'active' && entry.status === 'proposed' ? existing.status : entry.status;
    const written = updateSideAgreement(gameDbOps, {
      agreementId: existing.agreementId,
      terms: entry.terms,
      zoneH3,
      endTurn,
      status,
      intent: entry.intent,
      reason: entry.reason,
      turnNumber: currentTurn,
    });
    if (written === null) return false;
    if (written.changed) recordSideAgreementRecorded({ step, row: written.row, previousStatus: written.previousStatus });
    return true;
  };

  /**
   * Tells whether a new entry may start an agreement at all.
   *
   * Purpose: An entry that is refused anyway must not take a place from another.
   * When to use: For an entry with id 0.
   * Expected outcome: False when its side or third side is out, or its status is not one a new agreement starts with.
   * Exceptions: None.
   */
  const mayStart = (entry: TalkReplyAgreement): boolean =>
    activeSeatIds.has(entry.withSeatId) &&
    (entry.againstSeatId === null || activeSeatIds.has(entry.againstSeatId)) &&
    (SIDE_AGREEMENT_NEW_STATUSES as readonly string[]).includes(entry.status);

  /**
   * Chooses which new entries the limits leave out.
   *
   * Purpose: The whole reply is weighed at once, so the choice records as many agreements as it can.
   * When to use: After the changes to existing agreements are applied.
   * Expected outcome: The positions of the entries not to record. Empty without limits.
   * Exceptions: Propagates a SQLite error.
   */
  const indexesOverLimits = (): ReadonlySet<number> => {
    if (!limits) return new Set();
    const heldPartnersByKind = new Map<SideAgreementKind, Set<string>>();
    const openCountBySeatId = new Map<string, number>();
    for (const row of openRows()) {
      heldPartnersByKind.set(row.kind, (heldPartnersByKind.get(row.kind) ?? new Set<string>()).add(row.counterpartSeatId));
      openCountBySeatId.set(row.counterpartSeatId, (openCountBySeatId.get(row.counterpartSeatId) ?? 0) + 1);
    }
    const requests = agreements.flatMap((entry, index): SideAgreementNewRequest[] => {
      if (entry.agreementId !== 0) return [];
      const zoneH3 = entryZoneH3(entry, translator);
      if (zoneH3 === null || !mayStart(entry) || newAgreementEndTurn(entry, currentTurn) === null) return [];
      const identity = JSON.stringify([entry.againstSeatId, entry.terms.toLowerCase(), zoneH3]);
      const repeatsOpen = findOpenDuplicate(entry, zoneH3) !== null;
      return [{ index, kind: entry.kind, counterpartSeatId: entry.withSeatId, identity, repeatsOpen }];
    });
    const allowed = chooseNewAgreementIndexes({ requests, heldPartnersByKind, openCountBySeatId, limits, random: args.random ?? createUnseededRandom('agreementLimits') });
    return new Set(requests.map((request) => request.index).filter((index) => !allowed.has(index)));
  };

  /**
   * Stores one new entry.
   *
   * Purpose: A repeat changes its agreement. Anything else becomes a new row, which replaces older ones of a one-per-side kind.
   * When to use: For an entry with id 0 that the limits allow.
   * Expected outcome: True when the entry is stored. False when it may not start, its end turn cannot be fixed, or no room is left with that side.
   * Exceptions: Propagates a SQLite error.
   */
  const storeNew = (entry: TalkReplyAgreement, zoneH3: readonly string[]): boolean => {
    if (!mayStart(entry)) return false;
    const duplicate = findOpenDuplicate(entry, zoneH3);
    if (duplicate) return applyToExisting(duplicate, entry, zoneH3);
    const endTurn = newAgreementEndTurn(entry, currentTurn);
    const openWithSide = openRows().filter((row) => row.counterpartSeatId === entry.withSeatId);
    const replaced = limits?.onePerSideKinds.has(entry.kind) ? openWithSide.filter((row) => row.kind === entry.kind) : [];
    if (endTurn === null || openWithSide.length - replaced.length >= SIDE_AGREEMENT_MAX_OPEN_PER_SIDE) return false;
    const row = insertSideAgreement(gameDbOps, {
      seatId,
      counterpartSeatId: entry.withSeatId,
      kind: entry.kind,
      terms: entry.terms,
      zoneH3,
      againstSeatId: entry.againstSeatId,
      startTurn: currentTurn,
      endTurn,
      status: entry.status,
      intent: entry.intent,
      reason: entry.reason,
    });
    recordSideAgreementRecorded({ step, row, previousStatus: null });
    for (const older of replaced) endSideAgreementByGame({ row: older, turnNumber: currentTurn, cause: 'replaced' });
    return true;
  };

  /**
   * Adds one entry's outcome to the counts.
   *
   * Purpose: Both passes count the same way.
   * When to use: Once per entry that was tried.
   * Expected outcome: One of the two counts rises by one.
   * Exceptions: None.
   */
  const count = (stored: boolean): void => {
    if (stored) storedCount += 1;
    else droppedCount += 1;
  };

  for (const entry of agreements) {
    if (entry.agreementId === 0) continue;
    const zoneH3 = entryZoneH3(entry, translator);
    count(zoneH3 !== null && applyToExisting(getSideAgreement(gameDbOps, entry.agreementId), entry, zoneH3));
  }
  const overLimits = indexesOverLimits();
  for (const [index, entry] of agreements.entries()) {
    if (entry.agreementId !== 0) continue;
    if (limits && overLimits.has(index)) {
      const cap = limits.caps[entry.kind];
      refusedByLimits.push({
        cause: cap <= 0 ? 'kind_unavailable' : 'over_limit',
        kind: entry.kind,
        counterpartSeatId: entry.withSeatId,
        cap,
      });
      count(false);
      continue;
    }
    const zoneH3 = entryZoneH3(entry, translator);
    count(zoneH3 !== null && storeNew(entry, zoneH3));
  }
  const notRecorded = refusedByLimits.length > 0 ? entriesExplainedByKindLimit(refusedByLimits, openRows()) : [];
  for (const refused of notRecorded) {
    logInfo('sideAgreementTalkPersistence agreement not recorded', { seatId, turnNumber: currentTurn, ...refused });
  }
  logDebug('sideAgreementTalkPersistence persistTalkAgreements done', { seatId, turnNumber: currentTurn, storedCount, droppedCount });
  return { storedCount, droppedCount, notRecorded };
}
