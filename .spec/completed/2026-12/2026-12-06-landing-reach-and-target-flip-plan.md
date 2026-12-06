# Landing Reach and Campaign Target Flip: Execution Plan

Two defects found in the 95-turn validation match of the operation-stall work (2026-12-05).

## Defects

### Water Landings Behind Other Sides' Units

Opponent2's `op85` loaded at its land seaport 81447 and was sent to water landing 812d3. The order pathfinder blocks every hex where another side's unit stands, for every destination. It found no route: 31 to 35 hexes were blocked, and its water fallback searches water hexes outward from the origin, so it finds nothing from a land seaport. The ships stood still for 3 turns until the stall rule picked another landing.

`arrivalSailTurns` in `src/main/operations/liftTerrain.ts` applies that blocking only when the destination is a land seaport, so it accepted 812d3.

### Campaign Target Flip

Opponent's engine target flipped between city 81447 and other cities about every 3 turns, twice in the middle of an assault with units 1 to 3 steps away. Opponent2 held 81447 throughout, with no pact.

`resolveCampaignObjective` measures a stored engine target with `engineReach`, the nearest-unit map on fallback turns and the half-force map otherwise. A target chosen on a fallback turn is missing from the half-force map on the next turn that has a force choice, so it reads as out of reach and is replaced.

## Decisions

- **Landing reach.** `arrivalSailTurns` blocks other sides' unit hexes for every destination, except the origin and the destination. The check stays conservative: it can refuse a hex the pathfinder would accept, never the reverse.
- **Target flip.** An engine target chosen from the nearest unit stores `nearestUnitReach: true`. A stored target with that flag is measured from the nearest unit, as a commander target is, by both the keep rule and `storedTargetForceSteps`. A target chosen from half the force keeps today's rules. A row without the flag reads as today.

## Steps

### Landing Reach

1. Add the test `arrivalSailTurns avoids other sides on the way into a water landing` to `liftTerrain.test.ts`, and watch it fail.
2. Remove the land-seaport condition in `arrivalSailTurns`, then update its interface comment.
3. Run `liftTerrain`, `seaOperationCandidates`, `seaOperationAdvance`, `operationTurnFlow`, `campaignLiftLaunch`, `campaignSeaFlow`, and `campaignSeaRules`.

### Target Flip

1. Add the test `an engine target chosen from the nearest unit is kept when half the force can reach another city` to `campaignObjectiveResolution.test.ts`, and watch it fail.
2. Add `nearestUnitReach?: boolean` to `CampaignObjective` in `src/shared/campaignTypes.ts`.
3. Parse it in `campaignObjectiveMemory.ts`, keeping it only when it is exactly true, and add a round-trip test to `campaignObjectiveMemory.test.ts`.
4. In `campaignObjectiveResolution.ts`, set the flag on a new engine target chosen from the nearest unit, carry it while the target is kept, and read it in `storedTargetForceSteps` and the keep rule.
5. Run `campaignObjectiveResolution`, `campaignObjectiveMemory`, `campaignObjectiveFlow`, `campaignTargetOverride`, `campaignLastEnemyTarget`, `campaignSeaRules`, and `campaignStrandedUnits`.

### Docs and Checks

1. Update `doc/hybrid-ai.md`: the landing-reach paragraph, the fallback paragraph, and the stored-target keep paragraph.
2. Run build:main, lint, check:circular, and naming:check, then rebuild the native module for Electron.

## Completion Log

Both fixes landed on 2026-12-06. Build, lint, check:circular, naming:check, and the 25 test files that touch the changed code passed.

- **Landing reach.** The new test failed first: the blocked water landing returned 1 turn, not null. `arrivalSailTurns` now blocks other sides for every destination, and the unused `isLandSeaportHex` import is gone. The existing land-seaport test was unchanged and still passes.
- **Target flip.** The new resolution test failed first: the flag was absent. The flag is set when `forceChoice` is null, not by comparing the two maps, because a caller may pass the same map for both. A mutation run that dropped the flag from a kept target failed the new test.
- **Commander adoption.** `applyCampaignTargetH3` stores an engine target it adopts for the commander with `nearestUnitReach` cleared, because the flag marks an engine choice only.
- **Memory.** `campaignObjectiveMemory.test.ts` gained a round-trip test. A value other than exactly true is left out and the entry is kept.
- **Docs.** `doc/hybrid-ai.md` (fallback, keep rule, landing reach) and `doc/save-files.md` (the new objective field, plus the operation fields `sailWatch` and `landingRepicked` the stall work added).
- **Native module.** Rebuilt for Node for the tests and for Electron at the end.
