/**
 * Fixtures shared by the briefing builder tests.
 *
 * Purpose: The briefing formatter and each section builder are tested against the same small match.
 * When to use: Import from a briefing test that needs a state, unit assessments, or precomputed assessments.
 * Expected outcome: Constants only. Nothing here changes after it loads.
 * Exceptions: None.
 */

import { gridDisk, latLngToCell } from 'h3-js';
import type { GameStateSnapshot } from '../gameDb';
import type { PrecomputationResult, UnitAssessmentResult } from '../precomputation';

/**
 * A strategic cell on the equator.
 *
 * Purpose: Briefing tests need a real H3 cell to place units and hexes on.
 * When to use: As the hex of the fixture units.
 * Expected outcome: The res-3 cell at latitude 0, longitude 0.
 * Exceptions: None.
 */
export const fixtureOriginH3 = latLngToCell(0, 0, 3);
/**
 * A cell next to `fixtureOriginH3`.
 *
 * Purpose: Contact and distance tests need a second cell one step from the first.
 * When to use: As the hex of a nearby enemy.
 * Expected outcome: A res-3 cell one ring from `fixtureOriginH3`.
 * Exceptions: None.
 */
export const fixtureNeighborH3 = gridDisk(fixtureOriginH3, 1).find((h3) => h3 !== fixtureOriginH3)!;

/**
 * A small match snapshot for briefing tests.
 *
 * Purpose: The briefing builders read units, hexes, and economy from one snapshot, and these tests share the same one.
 * When to use: As the `state` argument of a briefing builder.
 * Expected outcome: A `GameStateSnapshot` with a few units for each side.
 * Exceptions: None.
 */
export const fixtureState: GameStateSnapshot = {
    /**
   * Documents the object literal property `hexes` (hexes: [ { h3Index: fixtureOriginH3, terrain: 'land', terrainKind: 'plains' }, { h3Index: fixtureNeighborH3, terrain: 'land', terrainKind: 'plains' },).

   * Purpose: Supports maintainability by documenting why `hexes` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
hexes: [
    { h3Index: fixtureOriginH3, terrain: 'land', terrainKind: 'plains' },
    { h3Index: fixtureNeighborH3, terrain: 'land', terrainKind: 'plains' },
  ],
    /**
   * Documents the object literal property `units` (units: [ { id: 'opponent-armor-1', player: 'opponent', unitType: 'armor', h3Index: fixtureOriginH3 }, { id: 'opponent-infantry-1', player: 'opponent',).

   * Purpose: Supports maintainability by documenting why `units` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
units: [
    { id: 'opponent-armor-1', player: 'opponent', unitType: 'armor', h3Index: fixtureOriginH3 },
    { id: 'opponent-infantry-1', player: 'opponent', unitType: 'infantry', h3Index: fixtureOriginH3 },
    { id: 'human-inf-1', player: 'human', unitType: 'infantry', h3Index: fixtureNeighborH3 },
  ],
    /**
   * Documents the object literal property `phase` (phase: 'planning').

   * Purpose: Supports maintainability by documenting why `phase` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
phase: 'planning',
    /**
   * Documents the object literal property `turnNumber` (turnNumber: 2).

   * Purpose: Supports maintainability by documenting why `turnNumber` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
turnNumber: 2,
    /**
   * Documents the object literal property `pendingOrders` (pendingOrders: []).

   * Purpose: Supports maintainability by documenting why `pendingOrders` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
pendingOrders: [],
};

/**
 * Assessments for the fixture units.
 *
 * Purpose: The unit table and attention flags read one assessment per unit.
 * When to use: As the `unitAssessments` argument of a briefing builder.
 * Expected outcome: One `UnitAssessmentResult` per fixture unit.
 * Exceptions: None.
 */
export const fixtureUnitAssessments: UnitAssessmentResult[] = [
  {
    unitId: 'opponent-armor-1',
    result: {
      status: 'ok',
      unit: {
        unitId: 'opponent-armor-1',
        type: 'armor',
        position: [2.1, 0.5],
        currentStandingOrder: null,
      },
      nearbyEnemies: [
        { unitId: 'human-inf-1', hexDistance: 1, inRangedRange: true, inMeleeRange: true } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'in range', severity: 'critical', sourceUnit: 'human-inf-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  },
  {
    unitId: 'opponent-infantry-1',
    result: {
      status: 'ok',
      unit: {
        unitId: 'opponent-infantry-1',
        type: 'infantry',
        position: [8.2, 4.3],
        currentStandingOrder: { type: 'march', destination: [1, 1], status: 'en_route' },
      },
      nearbyEnemies: [],
      threats: [],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  },
];

/**
 * The precomputation result for the fixture match.
 *
 * Purpose: `formatBriefing` takes the precomputed assessments as one object.
 * When to use: As the `precomputed` argument of `formatBriefing`.
 * Expected outcome: The fixture unit assessments and no hex assessments.
 * Exceptions: None.
 */
export const precomputed: PrecomputationResult = {
    /**
   * Documents the object literal property `unitAssessments` (unitAssessments: fixtureUnitAssessments).

   * Purpose: Supports maintainability by documenting why `unitAssessments` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
unitAssessments: fixtureUnitAssessments,
    /**
   * Documents the object literal property `hexAssessments` (hexAssessments: []).

   * Purpose: Supports maintainability by documenting why `hexAssessments` exists.
   * When to use: Use per team conventions when this declaration is the correct extension point for the current task.
   * Expected outcome: Callers and maintainers can rely on the described behavior without reading the full implementation.
   * Exceptions: None.
   */
hexAssessments: [],
};
