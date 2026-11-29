/**
 * The limits on how many agreements a commander may hold.
 *
 * Purpose: The engine, the prompts, and their tests share one rule for caps, for which stored agreements to close, and for which new ones to accept.
 * When to use: Working out what a match allows, re-checking stored agreements, and trimming a diplomacy reply.
 * Expected outcome: Pure values and functions. This module does not read the database or log.
 * Exceptions: None.
 */

import type { SideAgreementAllowance, SideAgreementGameCloseCause, SideAgreementOptions } from './sideAgreementOptions';
import { SIDE_AGREEMENT_KINDS, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE, type SideAgreementKind } from './sideAgreements';

/**
 * The most other sides a commander may hold each kind with at one time.
 *
 * Contract: A whole number of zero or more for every kind.
 * When to use: Every limit check.
 * Expected outcome: Zero means the kind cannot be used.
 * Exceptions: None.
 */
export type SideAgreementCaps = Readonly<Record<SideAgreementKind, number>>;

/**
 * The limits in force on a match.
 *
 * Contract: `caps` names every kind. `onePerSideKinds` holds the kinds a commander keeps only one of with each side.
 * When to use: Re-checking stored agreements and trimming a reply.
 * Expected outcome: Everything a limit check needs apart from the commander's own agreements.
 * Exceptions: None.
 */
export interface SideAgreementLimits {
  /**
   * The cap of each kind.
   *
   * Contract: From `sideAgreementCaps`.
   * When to use: Counting partners.
   * Expected outcome: One number per kind.
   * Exceptions: None.
   */
  readonly caps: SideAgreementCaps;
  /**
   * The kinds limited to one open agreement with each side.
   *
   * Contract: From `sideAgreementOnePerSideKinds`.
   * When to use: Replacing an older agreement with a newer one.
   * Expected outcome: The kinds set to `exclusive` or `limited`.
   * Exceptions: None.
   */
  readonly onePerSideKinds: ReadonlySet<SideAgreementKind>;
}

/**
 * What the re-check reads from one open agreement.
 *
 * Contract: An open agreement of one commander.
 * When to use: `sideAgreementCloseCauses`.
 * Expected outcome: Its age, kind, and other side.
 * Exceptions: None.
 */
export interface SideAgreementCapRow {
  /**
   * The stored id.
   *
   * Contract: A higher id was stored later.
   * When to use: Naming the row to close and breaking an age tie.
   * Expected outcome: A positive integer.
   * Exceptions: None.
   */
  readonly agreementId: number;
  /**
   * The kind.
   *
   * Contract: A member of `SIDE_AGREEMENT_KINDS`.
   * When to use: Counting each kind alone.
   * Expected outcome: One of the five kinds.
   * Exceptions: None.
   */
  readonly kind: SideAgreementKind;
  /**
   * The other side.
   *
   * Contract: A seat id.
   * When to use: Counting distinct partners.
   * Expected outcome: The partner of this row.
   * Exceptions: None.
   */
  readonly counterpartSeatId: string;
  /**
   * The turn the agreement was recorded.
   *
   * Contract: A turn number.
   * When to use: Deciding which agreement is newest.
   * Expected outcome: A higher turn is newer.
   * Exceptions: None.
   */
  readonly startTurn: number;
}

/**
 * One new agreement a diplomacy reply asks to record.
 *
 * Contract: An entry that nothing but a limit would stop.
 * When to use: `chooseNewAgreementIndexes`.
 * Expected outcome: Enough to count the room it would use.
 * Exceptions: None.
 */
export interface SideAgreementNewRequest {
  /**
   * The entry's position in the reply.
   *
   * Contract: Unique within one reply.
   * When to use: Naming the accepted entries.
   * Expected outcome: A zero-based position.
   * Exceptions: None.
   */
  readonly index: number;
  /**
   * The kind asked for.
   *
   * Contract: A member of `SIDE_AGREEMENT_KINDS`.
   * When to use: The kind's cap.
   * Expected outcome: One of the five kinds.
   * Exceptions: None.
   */
  readonly kind: SideAgreementKind;
  /**
   * The other side asked for.
   *
   * Contract: A seat id.
   * When to use: The partner count and the room with that side.
   * Expected outcome: The partner of this entry.
   * Exceptions: None.
   */
  readonly counterpartSeatId: string;
  /**
   * What would make two entries one stored agreement.
   *
   * Contract: Equal for two entries of one kind and side that would be stored once.
   * When to use: Counting the room a kind uses with a side.
   * Expected outcome: An opaque string.
   * Exceptions: None.
   */
  readonly identity: string;
  /**
   * Whether the entry repeats an agreement that is already open.
   *
   * Contract: True when storing it changes that agreement and adds none.
   * When to use: Counting the room a kind uses with a side.
   * Expected outcome: A repeat uses no room.
   * Exceptions: None.
   */
  readonly repeatsOpen: boolean;
}

/**
 * What `chooseNewAgreementIndexes` needs.
 *
 * Contract: All fields describe one commander and one reply.
 * When to use: Once per reply, after its changes to existing agreements are applied.
 * Expected outcome: The facts the choice is made from.
 * Exceptions: None.
 */
export interface ChooseNewAgreementArgs {
  /**
   * The new entries of the reply.
   *
   * Contract: In reply order.
   * When to use: The candidates.
   * Expected outcome: Each is accepted or not.
   * Exceptions: None.
   */
  readonly requests: readonly SideAgreementNewRequest[];
  /**
   * The partners the commander holds each kind with now.
   *
   * Contract: A missing kind has no partner.
   * When to use: Free slots.
   * Expected outcome: A held partner needs no slot.
   * Exceptions: None.
   */
  readonly heldPartnersByKind: ReadonlyMap<SideAgreementKind, ReadonlySet<string>>;
  /**
   * The open agreements of all kinds the commander holds with each side now.
   *
   * Contract: A missing side has none.
   * When to use: The room left with each side.
   * Expected outcome: A count per side.
   * Exceptions: None.
   */
  readonly openCountBySeatId: ReadonlyMap<string, number>;
  /**
   * The limits in force.
   *
   * Contract: The match's current limits.
   * When to use: Caps and one-per-side kinds.
   * Expected outcome: The rules the choice obeys.
   * Exceptions: None.
   */
  readonly limits: SideAgreementLimits;
  /**
   * The draw that breaks a tie.
   *
   * Contract: Returns a number from 0 up to, not including, 1.
   * When to use: Picking among equally good choices.
   * Expected outcome: Called once.
   * Exceptions: None.
   */
  readonly random: () => number;
}

/**
 * The partners a choice admits for each kind with a cap above zero.
 *
 * Contract: One entry per kind that can be used.
 * When to use: Scoring and applying one possible choice.
 * Expected outcome: The new partners that choice would add.
 * Exceptions: None.
 */
type AdmittedPartners = ReadonlyMap<SideAgreementKind, ReadonlySet<string>>;

/**
 * The room one kind's requests with one side would use.
 *
 * Contract: One per kind and side that has a request.
 * When to use: Scoring a choice.
 * Expected outcome: A count of agreements that would be added with that side.
 * Exceptions: None.
 */
interface RoomDemand {
  /**
   * The kind asked for.
   *
   * Contract: A kind with a cap above zero.
   * When to use: Checking that a choice admits the demand.
   * Expected outcome: One of the five kinds.
   * Exceptions: None.
   */
  readonly kind: SideAgreementKind;
  /**
   * The side asked for.
   *
   * Contract: A seat id.
   * When to use: Adding up the demand on one side.
   * Expected outcome: The partner of these requests.
   * Exceptions: None.
   */
  readonly counterpartSeatId: string;
  /**
   * The places these requests would take.
   *
   * Contract: Zero or more.
   * When to use: Scoring.
   * Expected outcome: Zero for repeats and replacements.
   * Exceptions: None.
   */
  readonly units: number;
}

/**
 * The cap of one kind.
 *
 * Purpose: This is the one place an allowance becomes a number.
 * When to use: Building the caps of a match.
 * Expected outcome: Off is 0. Exclusive is 1 and Limited (labeled Default) is one fewer than the other sides, both only while there are at least two. Unlimited is the number of other sides. A joint action is 0 below two other sides, because it names a third side.
 * Exceptions: None.
 */
export function sideAgreementPartnerCap(kind: SideAgreementKind, allowance: SideAgreementAllowance, opponentCount: number): number {
  const others = Math.max(0, Math.floor(opponentCount));
  if (kind === 'joint_action' && others < 2) return 0;
  switch (allowance) {
    case 'off':
      return 0;
    case 'exclusive':
      return others >= 2 ? 1 : 0;
    case 'limited':
      return others >= 2 ? others - 1 : 0;
    case 'unlimited':
      return others;
  }
}

/**
 * The cap of every kind.
 *
 * Purpose: Callers hold one record instead of asking kind by kind.
 * When to use: Reading what a match allows.
 * Expected outcome: One cap per kind.
 * Exceptions: None.
 */
export function sideAgreementCaps(options: SideAgreementOptions, opponentCount: number): SideAgreementCaps {
  const entries = SIDE_AGREEMENT_KINDS.map((kind) => [kind, sideAgreementPartnerCap(kind, options[kind], opponentCount)] as const);
  return Object.fromEntries(entries) as Record<SideAgreementKind, number>;
}

/**
 * The kinds that can be used.
 *
 * Purpose: Prompts and replies name only these.
 * When to use: After the caps are known.
 * Expected outcome: The kinds with a cap above zero, in `SIDE_AGREEMENT_KINDS` order.
 * Exceptions: None.
 */
export function availableSideAgreementKinds(caps: SideAgreementCaps): readonly SideAgreementKind[] {
  return SIDE_AGREEMENT_KINDS.filter((kind) => caps[kind] > 0);
}

/**
 * The kinds limited to one open agreement with each side.
 *
 * Purpose: Exclusive and Limited keep only the newest agreement of a kind with a side.
 * When to use: Building the limits of a match.
 * Expected outcome: The kinds set to `exclusive` or `limited`.
 * Exceptions: None.
 */
export function sideAgreementOnePerSideKinds(options: SideAgreementOptions): ReadonlySet<SideAgreementKind> {
  return new Set(SIDE_AGREEMENT_KINDS.filter((kind) => options[kind] === 'exclusive' || options[kind] === 'limited'));
}

/**
 * The open agreements of one commander that no longer fit, and why each does not.
 *
 * Purpose: When the limits shrink, the newest agreements stay.
 * When to use: Re-checking one commander's open agreements.
 * Expected outcome: For each kind, the partners are ranked by their newest agreement, a later start turn and then a higher id. Every row of a partner past the cap maps to `not_allowed`. For a one-per-side kind, every row but the newest of a kept partner maps to `replaced`. A row that fits is not in the map.
 * Exceptions: None.
 */
export function sideAgreementCloseCauses(
  rows: readonly SideAgreementCapRow[],
  limits: SideAgreementLimits
): ReadonlyMap<number, SideAgreementGameCloseCause> {
  const causes = new Map<number, SideAgreementGameCloseCause>();
  for (const kind of SIDE_AGREEMENT_KINDS) {
    const newestFirst = rows
      .filter((row) => row.kind === kind)
      .sort((left, right) => right.startTurn - left.startTurn || right.agreementId - left.agreementId);
    const partners = [...new Set(newestFirst.map((row) => row.counterpartSeatId))];
    const kept = new Set(partners.slice(0, Math.max(0, limits.caps[kind])));
    const seen = new Set<string>();
    for (const row of newestFirst) {
      const olderWithSamePartner = seen.has(row.counterpartSeatId);
      seen.add(row.counterpartSeatId);
      if (!kept.has(row.counterpartSeatId)) causes.set(row.agreementId, 'not_allowed');
      else if (olderWithSamePartner && limits.onePerSideKinds.has(kind)) causes.set(row.agreementId, 'replaced');
    }
  }
  return causes;
}

/**
 * Every way to take a number of items.
 *
 * Purpose: The choice of new partners is made by trying each one.
 * When to use: Listing the ways to fill a kind's free slots.
 * Expected outcome: The subsets of that size, earlier items first. Size zero gives one empty subset.
 * Exceptions: None.
 */
function subsetsOfSize(items: readonly string[], size: number): readonly (readonly string[])[] {
  if (size === 0) return [[]];
  const [first, ...rest] = items;
  if (first === undefined) return [];
  return [...subsetsOfSize(rest, size - 1).map((subset) => [first, ...subset]), ...subsetsOfSize(rest, size)];
}

/**
 * Every way to fill the free slots of all kinds.
 *
 * Purpose: Kinds share the room a side has left, so they are chosen together.
 * When to use: Once per reply.
 * Expected outcome: One entry per combination, each filling as many free slots of every kind as there are new partners for them. A match has four sides at most, so there are never more than 243.
 * Exceptions: None.
 */
function admittedPartnerChoices(args: ChooseNewAgreementArgs): readonly AdmittedPartners[] {
  let choices: readonly AdmittedPartners[] = [new Map()];
  for (const kind of SIDE_AGREEMENT_KINDS) {
    const cap = args.limits.caps[kind];
    if (cap <= 0) continue;
    const held = args.heldPartnersByKind.get(kind) ?? new Set<string>();
    const newPartners = [
      ...new Set(args.requests.filter((request) => request.kind === kind && !held.has(request.counterpartSeatId)).map((request) => request.counterpartSeatId)),
    ];
    const free = Math.max(0, cap - held.size);
    const subsets = subsetsOfSize(newPartners, Math.min(free, newPartners.length));
    choices = choices.flatMap((choice) => subsets.map((subset) => new Map(choice).set(kind, new Set(subset))));
  }
  return choices;
}

/**
 * The room each kind's requests with each side would use.
 *
 * Purpose: A repeat, a copy, and a replacement add nothing to the count with a side.
 * When to use: Once per reply, before scoring.
 * Expected outcome: For a one-per-side kind, one place with a new partner and none with a held one. For any other kind, one place per distinct entry that repeats no open agreement.
 * Exceptions: None.
 */
function roomDemands(args: ChooseNewAgreementArgs, usable: readonly SideAgreementNewRequest[]): readonly RoomDemand[] {
  const groups = new Map<string, readonly SideAgreementNewRequest[]>();
  for (const request of usable) {
    const key = `${request.kind} ${request.counterpartSeatId}`;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  return [...groups.values()].map((group) => {
    const { kind, counterpartSeatId } = group[0]!;
    const held = args.heldPartnersByKind.get(kind)?.has(counterpartSeatId) === true;
    const distinct = new Set(group.filter((request) => !request.repeatsOpen).map((request) => request.identity)).size;
    const onePerSideUnits = held ? 0 : 1;
    return { kind, counterpartSeatId, units: args.limits.onePerSideKinds.has(kind) ? onePerSideUnits : distinct };
  });
}

/**
 * The new entries of a reply that may be recorded.
 *
 * Purpose: A reply that asks for too much has as many of its agreements recorded as the limits allow.
 * When to use: After the reply's changes to existing agreements are applied.
 * Expected outcome: The positions of the accepted entries. A kind with a cap of zero accepts none. A held partner is always accepted. New partners fill the free slots so that the most agreements fit the room left with every side, and the draw picks among equally good choices.
 * Exceptions: None.
 */
export function chooseNewAgreementIndexes(args: ChooseNewAgreementArgs): ReadonlySet<number> {
  const usable = args.requests.filter((request) => args.limits.caps[request.kind] > 0);
  const admits = (choice: AdmittedPartners, kind: SideAgreementKind, counterpartSeatId: string): boolean =>
    args.heldPartnersByKind.get(kind)?.has(counterpartSeatId) === true || choice.get(kind)?.has(counterpartSeatId) === true;
  const demands = roomDemands(args, usable);
  const score = (choice: AdmittedPartners): number => {
    const wanted = new Map<string, number>();
    for (const demand of demands) {
      if (!admits(choice, demand.kind, demand.counterpartSeatId)) continue;
      wanted.set(demand.counterpartSeatId, (wanted.get(demand.counterpartSeatId) ?? 0) + demand.units);
    }
    let total = 0;
    for (const [seatId, units] of wanted) {
      const room = Math.max(0, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - (args.openCountBySeatId.get(seatId) ?? 0));
      total += Math.min(room, units);
    }
    return total;
  };
  const scored = admittedPartnerChoices(args).map((choice) => ({ choice, score: score(choice) }));
  const highest = Math.max(...scored.map((entry) => entry.score));
  const best = scored.filter((entry) => entry.score === highest);
  const chosen = best[Math.floor(args.random() * best.length)]!.choice;
  return new Set(usable.filter((request) => admits(chosen, request.kind, request.counterpartSeatId)).map((request) => request.index));
}
