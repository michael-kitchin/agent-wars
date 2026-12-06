# Combat Execution and Resolution Rules

*Version 3.2 — October 2026 (aligned to engine 2.5.0)*

This document describes combat, movement, production, fog, sealift, and optional tactical battles. **Live engine symbols under `src/` are first authority.** Constants cited here are the values in those symbols as of 2.5.0.

Rules are divided into two layers: **strategic** (the primary game) and **tactical** (optional zoom-in battles). On the global map those layers are H3 resolution 1 and resolution 4. The active map supplies both through `strategicH3Resolution` and `tacticalH3Resolution` in `src/shared/h3Resolutions.ts`. `GLOBAL_STRATEGIC_H3_RESOLUTION` and `GLOBAL_TACTICAL_H3_RESOLUTION` are the global values. Both layers use **WEGO** simultaneous resolution. A tactical battle pauses the rest of the strategic map until it ends.

**Stated needs addressed:**
1. **Offensive and defensive strengths** — §3 and §2 (unit roster).
2. **Ranged attack** — §2 and §7 (strategic); §12.5 (tactical baselines, terrain caps, mountain LOS).
3. **Zero player interaction at strategic resolve** — no confirmations; casualty assignment is engine-defined. Tactical entry during resolution is the one exception: a melee-intercept dialog (Fight / Ignore).
4. **Infrastructure destruction** — §8.
5. **Optional tactical battles** — §12.

---

## 1. Design principles

- **Simultaneous resolution:** The engine resolves all combat and movement in a defined phase sequence. No mid-combat input, except the melee-intercept choice to enter a tactical battle or continue strategic melee.
- **Dice-based hits:** Each unit rolls one d20; a hit is scored when the result is **less than or equal to** that unit's hit number (A&A style). The attack hit number is `min(17, max(2, attack − weather penalty − target cover) + origin bonus + tech attack bonus)`; the defense hit number is `min(17, defense + origin bonus + tech defense bonus)` (§4.9). Penalties and cover never take an attack below 2 before either bonus, and a roll of 18 to 20 always misses.
- **Automatic casualty assignment:** Hits remove units by **lowest defense first**, then type order **infantry → armor → naval → air** (`CASUALTY_PRIORITY_ORDER`). A missile is always last (`compareCasualtyOrder`). A missile never rolls. A hit that would remove the hex controller's unit strips one fortification instead, until none remain (§4.9).
- **Resolution order (strategic):** embark → missile launches → air strikes → air drops → ranged → head-on contact → ground/naval movement → ferry → cargo sync → melee. Head-on contact (§4.3) only removes move orders, from the positions after ranged fire. A siege of an enemy fortified hex is the last part of that melee step (§4.6). Production, control, and fog refresh run after melee. Control does not change a hex while `fortifiedCount` is above 0.
- **Resolution order (tactical beat):** embark → air strikes → air drops → ranged → head-on contact → movement → ferry → cargo sync → melee. No production step.
- **Participant IDs:** At the start of combat resolution, each side with at least one unit in any combat is assigned a unique random integer ID from the game RNG. Melee ordering uses these IDs.
- **RNG:** A single game seed plus turn number produces deterministic replay for a given order set.
- **Infrastructure destruction is permanent.** Destroyed urban cells, airports, and seaports do not rebuild.
- **Tactical battles are optional.** Contested strategic hexes can be fought on the tactical grid, or resolved with strategic dice.

---

## 2. Unit roster (strategic level)

The game has five unit types. A match has two to four sides, and each side is seeded the same way in its own home (`trySeedScenarioRegionVsRegion` in `src/main/gameDb/seeding/regionScenarioSeeding.ts`). Per-side caps scale with match size (`getMaxUnitsPerType`); the middle size is Default, stored as `medium`. Small is the baseline; Default is 2× Small; Large is 3× Small. Caps, costs, and starting armies do **not** otherwise change with size. A mercenary does not count toward those caps (`is_mercenary` is excluded from the unit-count query). See [game-size-unit-caps.md](game-size-unit-caps.md).

| Size | Infantry | Armor | Naval | Air | Missile |
|------|---------|-------|-------|-----|---------|
| Small | 12 | 8 | 8 | 6 | 2 |
| Default (`medium`) | 24 | 16 | 16 | 12 | 4 |
| Large | 36 | 24 | 24 | 18 | 6 |

| Unit type | Move | Attack | Defense | Strategic range | Domain | Cost | Build prerequisites |
|-----------|------|--------|---------|-----------------|--------|------|---------------------|
| **Infantry** | 1 | 3 | 7 | 0 (melee only) | Land | 20 | min 1 urban hex |
| **Armor** | 2 | 10 | 7 | 1 (adjacent hex) | Land | 40 | min 2 urban hexes |
| **Naval** | 2 | 7 | 7 | 2 hexes | Water/coastal | 100 | min 10 urban hexes and 1 seaport, with water or coast in or next to the hex |
| **Air** | 0 (ferry only) | 10 | 3 | 3 (strike radius) | Air | 60 | min 5 urban hexes and an airport |
| **Missile** | 0 | — | — | launch, 12 hexes on the global map | The hex where it was built | 200 | urban cells at least the Advanced count (21 on the global map) |

Attack and defense are hit numbers on a d20: 3 hits 15% of the time, 7 hits 35%, and 10 hits 50%.

- **Range 0:** Unit only participates in same-hex (melee) combat.
- **Range 1:** Unit can attack an enemy in any **adjacent** hex (H3 grid distance 1; includes land–water boundary; see §6 for coastal bombardment).
- **Range 2:** Unit can attack enemies in hexes at distance 1 or 2. Range is H3 grid distance (same metric as movement).
- **Range 3 (air only):** Unit can strike any hex within 3 hexes of its base airport. Air units do not use incremental movement — they strike from their base and return in the same phase.
- **Move 0 (air):** Air units have no incremental movement. They reposition by hopping controlled intact airports. Each hop is at most `AIR_FERRY_RANGE_HEXES` (4), or 2 into snow when the weather bonus is on and the unit lacks the snow tag (`strategicFerryRangeHexes`). There is no hop-count cap. Strikes and drops stay within `AIR_STRIKE_RANGE_HEXES` (3) of the airport the unit occupies when that phase runs. An air unit carries up to 2 infantry units (`AIRLIFT_INFANTRY_CAPACITY` in `src/shared/carrierCargoRules.ts`).
- **Move 0 (missile):** A missile never moves, never rolls, and sees nothing (`VISION_RANGE_BY_UNIT_TYPE`). It is built with a `hold_fire` order that cannot be cancelled, and it takes no other standing order. It launches once, from the hex where it stands, at any explored hex in `gridDisk` of `missileRangeHexes()` (the disk includes its own hex), and is then removed. That removal is not a combat loss. See §8.6.
- **Cost:** Each strategic hex generates production points equal to its tactical urban-cell count per turn (`buildProductionIncomeRule`). On the global map those are res1 hexes and res4 cells. Points accumulate toward the queued unit while that queue is still building; when accumulated points meet or exceed the cost, the unit spawns and excess carries over immediately. A paused queue does not carry its points into the next turn. A hex produces as many units per turn as its rate and caps allow. Air also requires an airport at the hex; naval requires a seaport. A neutral-border hex produces nothing and cannot host an air or naval base. Urban cells on that hex stay on the map.

  Examples: a hex with 5 urban hexes produces one infantry (cost 20) every 4 turns. A hex with 10 urban hexes and a seaport queues a naval unit (cost 100): it spawns on turn 10 when accumulated production first reaches 100. A seaport hex with only land around it (no water or coast in the hex or its neighbors) cannot build naval units or raise naval mercenaries. A naval item already queued there is still built, and Keep building does not refill naval there (`hasSeaAccess` in `src/shared/seaAccess.ts`).

  The costs and urban minimums in the roster are the global map. `unitCostFor` and `buildMinimumUrbanCells` in `src/shared/gameRules.ts` read the active map. Infantry's urban minimum stays 1. On a regional map the costs, minimums, and strike size come from that map's manifest.

  A fortification is a queue item, not a unit (`FORTIFICATION_QUEUE_ITEM`, `'fortification'`, in `src/shared/fortificationRules.ts`). It is not in `ALL_BUILD_UNIT_TYPES` and has no deployment cap. One item fortifies one intact city cell (`is_urban = 1` and `is_rubble = 0` and not already fortified). An airport-only or seaport-only cell cannot be fortified. The cost is `fortificationCostPerCell()`: the map's infantry cost times `FORTIFICATION_COST_INFANTRY_MULTIPLIER` (1), so 20 on the global map. The cell is chosen from that hex's remaining intact unfortified city cells by a seed of its own (`fortificationPlacementSeed`), not by the combat die. When none remain, that next fortification is the pause reason `allCellsFortified`, and keep-building may still be on. A neutral-border hex cannot fortify. Ownership of a fortification is the strategic hex's controller. It is not stored on the cell.

  A credits item is also a queue item, not a unit (`CREDITS_QUEUE_ITEM`, `'credits'`, in `src/shared/creditsRules.ts`). It has no deployment cap. It costs `creditsItemCost()` production points, the active map's infantry price times `CREDITS_ITEM_INFANTRY_MULTIPLIER` (1). Completing one adds `CREDITS_PER_ITEM` (20) credits on every map, including a regional map whose infantry price is not 20.

  A queue spends only in the seat's home region, or on a hex that holds at least one of that seat's units at the end of the turn (a unit aboard a ship counts), or on a hex that seat has fortified. `listQueuePauseReasons` in `src/shared/queuePauseReasons.ts` is the one list of why the next item is not spending. Nothing queued, and Keep building off, is not a pause. When an entry or Keep building supplies a next item, the reasons, from `QUEUE_PAUSE_REASON_TEXT`, are `occupation` (`occupying units or fortifications required`) outside the home with no unit or fortification of that seat, `allCellsFortified` (`every city cell fortified`) when the next item is a fortification and no intact unfortified city cell remains, and `unitCap` (`unit cap reached`) when the next item is a unit type that seat has already fielded up to `getMaxUnitsPerType` for the stored game size. A credits item is never capped. A neutral-border hex counts as having no city cell left to fortify. More than one reason can apply, in that order. The next item is one type, so a full city and the unit cap do not apply together. Occupation can apply with either. `pointsKeptAfterPass` in `src/main/gameActions/queuePauseRecording.ts` returns 0 when any pause reason applies and otherwise returns the unspent points. The pass stores that result. The queue and **Keep building** stay. Points already spent earlier in the same pass stay spent, and nothing further is spent. Running out of points is not one of these reasons. A pause is not a prune. `getAvailableBuildQueueItemTypes` does not apply it.

### 2.1 Credits and mercenaries

Each seat has one treasury (`res_s_treasury`), starting at 0. It is never negative. Neutral has none. Only that seat's snapshot includes `mercenaryEconomy`. A knockout deletes the row.

Credits hire mercenaries. A mercenary is a seat-owned unit with `is_mercenary` set. Neutral is never a mercenary, and a missile is never one. Anyone who can see the unit can see the flag. The token draws `CREDITS_SYMBOL` (`MERCENARY_BADGE_TEXT`) at the token center. Birth-hex control does not change because a mercenary was raised there.

Fees and upkeep come from `mercenaryReferenceCost` on `GLOBAL_GAME_MAP`, then `mercenaryUpkeepFor`: `ceil(reference × mercenaryTechMultiplier ÷ MERCENARY_UPKEEP_DIVISOR)`. The divisor is 4. The multiplier is `MERCENARY_ADVANCED_TECH_MULTIPLIER` (2) only when the tech bonus is on and the birth hex is advanced; otherwise it is 1. The same numbers apply on every map: infantry 5 (Advanced 10), armor 10 (20), naval 25 (50), air 15 (30) credits per turn. A raise fee is one turn of that upkeep. A rehire fee is `MERCENARY_REHIRE_FEE_MULTIPLIER` (2) times upkeep. The fee is that unit's upkeep for the turn it is hired, so it pays no second upkeep the same turn.

A raise or a rehire is placed during planning and reserves its fee from the treasury. Removing the order refunds that fee. An order the end of the turn cannot fill refunds the reserved amount for the count that did not fill. An order stored with no reserved credits is still charged only for what fills. The human cannot place one during a tactical battle. A raise is allowed on an explored hex that is not another active seat's home, that holds no unit of another owner (Neutral included), and that is not fortified by anyone else. Capacity is production points, twice the hex's city cells (`MERCENARY_RAISE_CAPACITY_MULTIPLIER`), measured against the active map's `unitCostFor`. A raise whose production cost is above the capacity still left, or whose fee is above the balance, is refused (`hireShortageLabel`) and the treasury is unchanged. A rehire names a Neutral unit the seat can see that is hireable, not embarked, not loaded, and not standing in a hex another owner has fortified. The seat judges occupancy on what it sees when it places the order, and the engine judges the true board when the turn ends.

`executeDismissMercenary` runs only in strategic planning, for the human seat and for commanders. It rejects an embarked land unit, and it refuses a fire that would by itself knock the side out (`fireWouldKnockOut` in `mercenaryFireRisk.ts`): in a region versus region match, with the seat active, the side is not knocked out now and would be if Neutral took every unfortified hex of the side that a Neutral unit stands in, counting the fired unit's hex. Knockout there means the home-loss rule or no hex with urban cells. It calls `convertUnitsToNeutral` for the unit and a loaded ship's cargo, leaves transport rows and the treasury balance unchanged, and removes those units from payroll, including this turn's, because `is_mercenary` is cleared before `resolveMercenariesAtEndOfTurn`. Commanders fire with a `dismiss_mercenary` production row, which runs `executeCommanderDismissMercenary`: it also refuses a ship that still carries units (`DISMISS_REASON_SHIP_CARGO`). That check runs after the ownership, mercenary, and embarked checks, so another side's ship is refused as not yours. A database error during a commander's fire becomes a production drop reason. At Ready, `gatherCommanderOrdersForReady` deletes a seat's standing orders for units it no longer owns and drops queued orders for them, with ownership read from the `units` table.

`resolveMercenariesAtEndOfTurn` runs after production and before the outcome is recorded. It returns before opening a transaction or drawing a number when the match has no mercenary and no hire order. Otherwise each active seat pays upkeep, then deserts, then every seat's hire orders run in one shuffle. Desertion (`settleMercenaryPayroll`) draws groups whose upkeep the treasury cannot cover: units on foot, then loaded mercenary ships, each pool shuffled from a seed of the match seed, the turn, and the seat. A second pass keeps a drawn group when the credits still unpaid would cover it. A mercenary aboard a ship that is not itself a mercenary is not drawn; that upkeep is forgiven and the remainder is clamped at 0. A deserting ship turns every unit in its cargo Neutral, including a regular unit of the same seat. Hires then fill in one shuffle seeded from the match seed and the turn, with no seat in that seed. A raise that meets units the seat could not see is left unfilled. Two seats that order the same Neutral unit leave one order unfilled.

  Air strikes that destroy urban cells permanently reduce the production rate. On the global map one strategic hit destroys 9 tactical urban cells (`strategicUrbanCellsDestroyedPerHit` in `src/shared/gameRules.ts`). On a regional map the same hit destroys the strike size stored in that map's manifest.

  Each new unit records where it was born: its strategic hex, and one tactical cell inside that hex when the hex has land. An intact urban cell is chosen when the hex has one; otherwise any land cell. Rubble is not intact urban. A hex with no land cell records no cell, uses that hex's own terrain, and has no country. The chosen cell also stores its terrain, whether it is intact urban, and its country from the naming data ([terrain pipeline](terrain-pipeline.md)). On the global map the unit's area id and area name are that country name. On a regional map the area is the origin unit of the birth cell: the stored id, the display name, and that origin's country code. The origin bonus matches the area id, which is the country name on the global map and the origin id on a regional map. Labels show the country once when the origin is the country, and the brief area name followed by that country when the origin is a subdivision. That country is the English name of the origin's country code from the loaded map's strategic country rows, not the birth cell's naming country. A missing name leaves a subdivision as the brief area name alone. The flag is the subdivision SVG when the origin's `iso_3166_2` has a file under `static/flags/subdivisions/`, otherwise the national flag for the country code. The origin drives the flag on unit names and the optional origin bonus and terrain bonus (§4.9). Hovering the flag lists the bonuses the unit was born with and does not repeat the birth place ([stack callout](ux/stack-callout.md)). Those lines stay the same after the unit moves. With the country and terrain bonuses off, the origin has no effect on dice and AI prompts do not mention an origin bonus.

- **Strategic movement** is a flat hex budget (`getMovementBudget`): infantry 1, armor 2, naval 2, air 0. Entering a hex does not cost extra movement. Armor that enters a rugged, arctic, or city hex ends its move there; armor already on that hex may leave. A longer route continues on the next turn, and the turn count includes that halt. With the weather bonus on, armor and naval can be shorter (§4.9). That shorter budget does not stack with the armor stop. Naval movement is restricted to water and coastal hexes (`NAVAL_MOVEMENT_PROMPT_RULE`).

---

## 3. Offensive and defensive strengths and weaknesses

### 3.1 Infantry

- **Strengths:** Cheap, defense 7, as high as any unit. Holds hexes and absorbs hits.
- **Weaknesses:** Attack 3. No strategic ranged attack; must be in the same hex to fight. Cannot return fire against strategic air strikes (strategic range 0).
- **Role:** Defensive anchor, zone control, screening, airport/infrastructure defense.
- **Tactical:** Gains ranged baseline 2 (see §12.5).

### 3.2 Armor

- **Strengths:** Attack 10. Can attack **adjacent** hexes (ranged 1). Move 2.
- **Weaknesses:** Defense 7, same as infantry.
- **Role:** Offensive punch, ranged pressure on adjacent hexes, exploitation.

### 3.3 Naval

- **Strengths:** Move 2, ranged 2. Attack 7, defense 7. Can carry land units (see §9).
- **Weaknesses:** Restricted to water and coastal hexes. No melee in land hexes; contributes from water via ranged attack.
- **Role:** Naval control, coastal bombardment, transport.

### 3.4 Air

- **Strengths:** Attack 10, strike range 3 from base. Can target enemy units **or** infrastructure. Grants a 3-hex visibility radius around its base (see §6). A missile also destroys infrastructure; see §3.6 and §8.6.
- **Weaknesses:** Defense 3. No incremental movement; one air action consumes the unit's turn. Destroyed if an enemy ground unit captures its base airport hex, or if a strike hits that hex's airport. Infantry it is carrying is destroyed with it (§9.4).
- **Role:** Reconnaissance, deep strike, infrastructure destruction, air superiority via airport strikes.

### 3.5 Cross-domain and terrain (summary)

- **Land vs. land:** Infantry and armor fight on land; both can melee in the same hex; armor can also fire into an adjacent hex.
- **Naval vs. naval:** In water hexes, naval units can melee (same hex) or use range 2.
- **Naval vs. land:** Naval can use range 2 to hit land units within 2 hexes. Armor in a land hex may attack naval in an adjacent water hex; infantry may not on the strategic map. See §6 (Coastal bombardment).
- **Air vs. ground/naval:** Air units strike during the air strike phase (before ranged). When targeting units, defending units with **strategic** range ≥ 1 in the target hex (armor, naval, and air based there) may return fire at their attack value — no range-to-base check. Embarked land units on a water hex do not. Infantry cannot return fire against air on the strategic map. In a tactical battle, defending sub-units with a tactical ranged baseline (including infantry) may counter-fire; see §12.5. When targeting infrastructure, only the infrastructure's fixed counter-fire roll applies.
- **Ground vs. air (base attack):** If an enemy ground unit enters a hex containing an airport with a based air unit, they share that hex in melee. The air unit is destroyed after melee when the hex is no longer its own (see §6). Infantry aboard it is destroyed with it (§9.4).
- **Strategic terrain combat modifiers:** Terrain cover (§4.9, "Terrain cover"), plus city cover of 2 against ground and naval fire and 1 against air strikes, and rugged cover of 2 against ground and naval fire. Each column uses the higher of those values. A target hex whose main terrain is forest, mountain, or wetlands lowers ranged and air-strike hit numbers. Strategic ranged and air strikes are not blocked by terrain or intervening units.
- **Tactical terrain combat modifiers:** Implemented. See §12.4 and §12.5 (enter-hex costs, origin MP collapse, forest/urban/rubble range cap, road/rail enter costs, mountain LOS).

### 3.6 Missile

- **Strengths:** A missile does not roll to hit. Each flagged city, airport, and seaport cell in the target hex rolls its own d20 and is destroyed when the face is at or below `getAttack('air')` (10). A higher face leaves that flag. A fortified cell is the exception: it rolls once, a face at or below `getAttack('air')` removes only the fortification, and a higher face leaves it. The cell stays a city, airport, or seaport, and it is not counted among the cells destroyed. Based air at that hex is destroyed when any airport cell is destroyed. Other units in the hex are unharmed. Launch range is `missileRangeHexes()`: 12 hexes on the global map.
- **Weaknesses:** Move 0 and vision 0. It never rolls, and `compareCasualtyOrder` removes it last. It launches once and is then deleted. That deletion is not a combat loss. It cannot launch during a battle, and its only standing order is `hold_fire`.
- **Role:** One long-range strike against infrastructure.

---

## 4. Combat resolution procedure (WEGO, no player input except melee intercept)

Resolution uses **current unit positions** at each step. Strategic `executeReadyStrategicTurn` runs this order:

### 4.0 Embark (pre-combat)

Apply pending embark orders so cargo is aboard before any shooting. Embarked land still occupies the carrier's hex.

### 4.0a Missile launches (pre-move positions)

After embark, and before air strikes, `resolveMissileLaunchPhase` fires every pending launch. A human launch comes from `pending_missile_launches`. A commander's launch comes from `OwnerTurnOrders.missileLaunchOrders`. Each missile launches at most once. The target must be on the map, inside `missileReachSet` (the memoized `gridDisk`), and explored for the owner: any `player_hex_intel` row counts, including `seen_state = 'stale'`. With fog off, every hex counts as explored. The missile's own hex is in range. A launch during a battle is not accepted.

The missile is deleted when it launches. It is not added to the removed-unit lists that raise `unit_destroyed`. Infrastructure damage and any based air destroyed by an airport hit are filed as a missile strike, ahead of air-strike removals.

### 4.1 Air strike phase (pre-move positions)

Using the **current** (pre-movement) positions:
- Build air strikes: for each air unit with a strike order, identify the target hex and target type (units, urban hex, airport, or seaport).
- Resolve all air strikes. Apply casualties to targets. Evaluate counter-fire against each striking air unit. Remove eliminated units and destroyed infrastructure. Process strikes in deterministic order (by striking air unit's base hex H3 index ascending).
- Air units destroyed during this phase do not execute their own strike if they haven't been processed yet.

**One action per turn:** An air unit may strike, drop, or ferry, and only one of those. An explicit strike drops the ferry and the drop. An explicit drop drops the ferry. A generated strike does not replace an explicit ferry or drop.

**Air drop:** `resolveAirDropPhase` runs after air-strike transport losses and before the ranged-fire list is built. The air unit stays on its airport. Every embarked infantry unit lands on a land hex within strike range, including a hex another side occupies. There is no attack roll against the defenders. Units on that hex may shoot the air unit down the way they counter an air strike. If they do, all of that infantry is lost and never lands. Anti-air dice join `airStrikeDiceRolls` with `kind: 'antiAir'`. Strategic infantry does not shoot (`getRange` is 0). Armor does. In a battle, a drop covers the footprint, a cell fortified by the other side is illegal, and a drop onto an enemy cell is fought in that beat's melee if both remain. Tactical infantry can shoot a drop down.

An AI seat's air operation supplies the ferry and the drop for that air unit. Ready adds one of those orders and replaces any other strike, ferry, or drop already stored for the same unit. The air unit holds fire for the rest of the operation.

### 4.2 Ranged phase (pre-move positions)

Using the **current** positions, after air strike casualties:
- Build ranged attacks: for each unit with range ≥ 1 (armor, naval — **not** air). Each (attacker hex, defender hex) is a ranged attack.
- Resolve all ranged engagements. Apply casualties. No melee yet.
- An explored enemy fortified hex that holds no units is also a legal ranged target (`validateRangedAttack`). There is no return fire. DEFEND standing orders and the tempo sweep still look only at enemy units, so they do not fire at that empty hex on their own.

**DEFEND standing orders (strategic):** Each turn, a unit holding a DEFEND order automatically issues one ranged attack (armor/naval) or one air strike against enemy units (air only, `targetType: units`) at the closest enemy within weapon range, measured from the unit's **current** hex — including while still marching toward its defend post. Infantry has no strategic ranged attack and does not auto-fire. Explicit human pending orders override standing-generated attack rows for the same unit id. A DEFEND unit never chooses a unit of a side in its owner's `holdAutomaticFireAgainst` list (`readHoldAutomaticFireAgainstSeatIds`, `appendNearestLegalEngagement` in `src/main/tools/nearestLegalEngagement.ts`), and `engageEnRoute` fire on a march skips those sides too.

**Defend posts.** `refreshDefendPostProgress` sets status `holding` when the unit is on its post and `en_route` with a route back when it is not. When no route back exists, or the route planner returns an empty path because the unit is already as close as it can get, it moves the post to the center of the unit's own hex and sets `holding`, so the unit holds and fires where it stands. Air defenders stay where they are and are not rewritten. The stored next step is the move Best Options treats as this turn's departure. The human map does not draw that walk-back.

`assignOrder` refuses a defend post the unit has no route to (`defendPostRouteProblem`) with `Defend post is out of reach for this unit: <reason>`, as it refuses a march with no route. It uses the same route options as the walk-back. Air units, land units aboard a ship, and a post on the unit's own hex are not checked. A ship given a post on land is accepted when the route planner can bring it to the nearest water, because the walk-back does the same.

For an AI commander, `moveDefendPostsToExplicitMoveDestinations` moves the defend post to the destination of a validated explicit move that leaves the current post, unless that same response assigned or cancelled the unit's standing order. Air defenders are left as they are.

**DEFEND standing orders (tactical):** Tactical beats generate no standing-order attacks. A sub-unit whose strategic parent carries a DEFEND order fires through the tempo sweep, like any other sub-unit with no attack order: ranged (non-air) or an air strike (air, `targetType: units`) at the closest enemy it has a legal shot at (`collectTacticalTempoAttacks`). The commander's own attack rows are kept. A sub-unit never fires on its own at a side in its owner's `holdAutomaticFireAgainst` list (see **Tempo sweep** below).

**Tempo sweep:** After player and model orders are merged, `collectTempoRuleAttacks` (strategic) / `collectTacticalTempoAttacks` (tactical) adds one legal attack for each unit that can fire and was not already ordered. Units with a `hold_fire` standing order are skipped. Model or human orders beat standing orders, which beat the sweep. The sweep never chooses a unit of a side in the seat's `holdAutomaticFireAgainst` list, on the world map or in a battle. A world-map hex that also holds a unit of an unlisted side can still be picked, by the sweep, DEFEND, or `engageEnRoute`, and the hits can fall on listed units there. An attack the commander ordered against such a side is kept, and return fire and melee are unchanged. The sweep is engine behavior, and an AI commander is told about it only through the `holdAutomaticFireAgainst` texts, chiefly the paragraph of `buildHoldAutomaticFireAgainstParagraph`. When the list changes, a stored world-map plan drops the attacks the engine chose that now reach only listed sides (`repickStoredPlanAttacks`).

### 4.3 Apply ground and naval movement

Move every ground and naval unit that has a movement order to its destination. Positions are now final for ground and naval units. Friendly stacking is legal. An **enemy**-occupied cell is legal contact (move/melee).

**Head-on contact.** Before any unit moves, the engine compares every side's moves. When units of two different owners would trade hexes, so that one ends where an enemy started and that enemy ends where the first started, neither move happens as ordered. Every unit moving between those two hexes, of any owner, takes part. A 50/50 roll seeded from the match seed, the turn, and the two hexes (`createHeadOnInitiativePicker` in `src/main/headOnInitiative.ts`) picks one of them. Units moving out of that hex stay in it, and units moving into it complete their moves. The hex then holds both sides and fights in the melee phase (§4.6), which can pause for the melee intercept as usual. Only exact trades count: paths that cross partway, and rings of three or more hexes, still move as ordered. The rule is `resolveHeadOnContacts` in `src/shared/headOnContact.ts`. A unit destroyed before movement does not take part.

### 4.4 Cargo sync (after ferry)

Embarked land units that did not receive an independent move are moved to stay with their carrier. `syncEmbarkedLandToNavalHex` follows a naval unit or an air unit. Both theaters run ferry **before** cargo sync, so infantry aboard an air unit arrives at the ferry destination. A drop clears the assignment before that sync, so landed infantry is not pulled back.

### 4.5 Ferry movement (post ground/naval movement)

For each air unit with a ferry order:
1. Check the destination airport: is it still owned by the air unit's player, and is the airport still intact?
2. **If yes:** The air unit relocates to the destination airport.
3. **If no:** Ferry aborts. If the origin airport is still owned and intact, the air unit stays. If the origin is also lost, the air unit is destroyed, and infantry aboard it is destroyed with it.

A ferry whose destination is the air unit's current hex is rejected (`Air unit is already based at that airport`). Resolution skips that order, so the unit is not moved and is not destroyed. A group ferry to an airport where only some of the selected air units are already based still proceeds for the others; the units already there are left out of the order. Strategic ferry is a chain of the owner's intact airports (`findAirportFerryRoute`). Each hop is at most 4 hexes, or 2 into snow when the weather bonus is on and the unit lacks the snow tag (§4.9). The path is the origin, the intermediate airports, and the destination. Neighbors are ordered by `<` on the H3 string. Tactical ferry is one hop between intact airport cells in the footprint and does not search that chain. A destination that is missing, wrecked, or on a neutral border is `Destination airport is not intact`. A destination another side controls is `Destination airport must be controlled by unit owner`. No chain is `No chain of your airports stays within ferry range.` An unreachable ferry stays when the origin airport is still intact and owned, and deletes the unit when that origin is gone. Infantry aboard follows a completed ferry and is deleted with the air unit when that ferry deletes it.

### 4.6 Melee phase (post-move positions)

Using the **post-movement** positions:
- Build melee combats: each hex that has units from two or more sides is one melee engagement. An air unit on that hex takes part. Infantry embarked on an air unit does not. Ship cargo on open water does not. Ship cargo on a coast does.
- If a contested hex is eligible, the engine may **pause** here for a melee-intercept dialog (Fight tactical battle / Ignore and resolve strategically). See §12.1.
- Resolve remaining same-hex combats in a deterministic order.
- Two sides in one hex: the side with the lower participant id rolls attack values and the other rolls defense values. Three or more sides: every unit rolls once, the first side in the shuffled order rolling attack values and the others rolling defense values. Each side then assigns its hits one at a time. A hit picks an enemy side at random, weighted by how many of that side's units are not yet casualties, and removes that side's next casualty. Hits left after every enemy unit is gone are lost. One side left holds the hex, unless any fortification remains: `resolveStrategicControlAfterCombatAndMovement` does not change the controller while `fortifiedCount` is above 0, including when movement enters an empty fortified hex. Knockout still sets the hex to Neutral (`NEUTRAL_OWNER_ID`). Otherwise the hex stays contested.
- **Siege.** After that melee, a hex that had no melee this turn, still has a fortification, and holds units of exactly one player who is not the controller is a siege (`runSiegeRolls`). Each unit that rolls in combat rolls its attack once. Each hit strips one fortification, and the rolls stop when none remain. Two or more non-controller players do not siege, even when the melee that just ended leaves only one of them. A siege hex is listed with the melee hexes, so its dice play back with melee.

### 4.7 Resolution ordering and determinism

This order ensures: cargo is aboard before shooting; missile launches resolve first, then air strikes; ranged attacks resolve when targets are still where the player aimed; movement is applied only after ranged resolution; ferry validation uses post-movement ground truth. Casualties are applied immediately after each engagement.

Within each phase, process engagements in a **deterministic order** (attacker/defender hex H3 index ascending). With a single game seed, replay is deterministic. The head-on contact roll (§4.3) has its own seed and draws nothing from the combat RNG, so it never changes a combat die.

### 4.8 One round per phase

- Air strike phase: each striking air unit rolls once. Counter-fire depends on target type (see §8).
- Ranged phase: each eligible attacker rolls once per eligible target hex. **Return fire:** a defending unit returns fire only when it could legally plan the reverse shot at that attacker hex (planning parity). Each eligible defender rolls once (**attack** value).
- Melee phase: one round of rolls, then apply hits. In a two-side melee, the side with the lower participant ID rolls **attack** values and the other side rolls **defense** values. Participant IDs are random, so which side rolls which is random each resolution and does not depend on who moved in; `estimate_combat` averages both cases ([ai-tools.md](ai-tools.md)).

No "continue or retreat." If both sides remain in the same hex after melee, they fight again in the **next** turn's resolution.

### 4.9 Hit and casualty rules

- **Roll:** One die per unit (d20, result 1–20). Each roll draws once from the seeded game RNG (`createCombatDieRoller` in `src/main/combatDice.ts`). The roll site also records the face and hit number for the playback dice chips (§13.1) without drawing again, so showing dice never changes a result (`rollCombatDieAgainst` in `src/main/combatDiceRecording.ts`).
- **Hit:** For **attack** (including return fire), hit if `roll ≤ min(17, max(2, attack − weather penalty − target cover) + origin bonus + tech attack bonus)`. For **defense** (melee only), hit if `roll ≤ min(17, defense + origin bonus + tech defense bonus)`. The weather penalty, cover, origin bonus, and tech bonus are each 0 unless the rules below apply (`attackHitThreshold` and `defenseHitThreshold` in `src/main/combatHitThresholds.ts`).
- **Floor and cap:** The floor of 2 applies after penalties and cover and before the origin and tech bonuses, so a shot keeps at least a 10% chance and a qualifying unit gets its full bonuses. The cap of 17 means a roll of 18, 19, or 20 always misses.
- **Return fire (ranged phase):** A defending unit returns fire only if at least one attacker hex is a legal reverse shot under planning rules. **Strategic ground** (infantry/armor/naval): strategic ranged range + H3 grid distance. Infantry strategic range is 0, so infantry never returns fire on the strategic map. **Tactical ground:** tactical ranged baselines with terrain caps and mountain LOS (same as direct-fire validation), including infantry. **Air** in the ranged phase: strike-planning rules — intact airport at base, and on the strategic map within air strike range of the attacker hex; in a tactical battle, airport only (engagement hexes are already in footprint). Air-strike phase counter-fire (§8) is separate and still has **no** range-to-base check.
- **Fortification soak:** Before a casualty is chosen, a hit that would destroy one of the hex controller's units strips one fortified cell instead (`absorbHit` in `src/main/gameActions/fortificationCombatLedger.ts`). That applies to ranged fire, return fire, melee, and an air strike against units. Units that do not belong to the controller are never soaked, and neither is anti-air or infrastructure counter-fire. The combat RNG draws an extra value only when a fortification is actually stripped. When none remain, the hit removes a unit as below.
- **Casualty assignment:** When a side receives N hits, remove N of its units using **lowest defense first**. Ties: **infantry → armor → naval → air**. In a hex with three or more sides, those hits are spread across the other sides by the weighted draw in §4.6, and the same order chooses the unit inside the side that was drawn. A soaked hit does not advance that casualty.

#### Origin bonus and terrain bonus (optional)

Two new-game dropdowns, **Origin bonus** and **Terrain bonus**, each offer Off, Default, and High, and start at Default. A match saved before levels existed plays at Default. Each dropdown is set independently. When a unit qualifies where it stands at the moment of a roll, it adds that bonus's amount to its attack or defense value for that roll (hit if `roll ≤ value + amount`). The number of dice never changes.

| Level | Added to a qualifying roll |
|---|---|
| Default | +2 |
| High | +4 |

The highest printed attack is 10, so origin alone reaches 14, under the cap of 17. The highest defense hit number from origin alone is 11.

- **Origin bonus (strategic and tactical):** the unit's area id equals the place id where it rolls. On the global map that id is the country name, matched by the canonical name and not by code. On a regional map that id is the origin-unit id. On the strategic map, a hex's place id is the majority value among its tactical cells: the country name on the global map, or the origin id on a regional map. Ties go to the value that sorts first. A hex with no counted cells has no place id. In a battle, a cell's place id is that cell's own value, the same one used for unit births.
- **Terrain bonus (tactical only):** the unit's birth terrain kind equals the cell's effective terrain kind. Urban and rubble are flags, not kinds, and never affect the match. The strategic map ignores this flag.
- **No stacking:** a unit that qualifies on both counts adds only the larger of the two amounts. For example, country High and terrain Default add 4.
- **Who qualifies:** a unit without a recorded origin never qualifies. A missing birth area skips the country test. A missing birth terrain skips the terrain test. Tactical sub-units use their parent unit's origin.
- **Where a unit stands:** air strikes and ranged fire use pre-move positions; melee uses the melee hex or cell. An air unit is judged at its base, whatever it strikes. Cargo shares its carrier's position.
- **Rolls that change:** ranged fire and return fire (including standing-order defend fire), both melee rolls, air strikes on units and on infrastructure, air-strike counter-fire by defending units, and tactical ranged fire at infrastructure.
- **The origin bonus does not change:** infrastructure's fixed counter-fire, every casualty sort and air-strike victim pick (they keep the printed defense values), movement, ranges, enter costs, ferry range, sub-unit counts, and production. The terrain bonus leaves the same things alone, except for the battle movement step below. Weather, below, is a separate option.
- **Terrain-bonus movement (tactical only):** while the terrain bonus is Default or High, a unit may enter one cell of its birth terrain category that the §12.4 table bars it from, unless that category is water. The entry uses the rest of the beat's movement points, and the unit stops on that cell. The next beat it may march on normally or make another such entry. Armor born on mountains, wetlands, or arctic terrain gets this step. A naval unit gets it only when born on wetlands, and only into wetlands. Infantry never needs it, because the table bars infantry only from water. Air does not march. Embarked cargo moves on the carrier's naval row and gets no step of its own.
  - Only the terrain-kind bar is lifted. Every step the existing rules price stays a normal step at its usual cost, so a road or rail through mountains still lets armor cross several cells in one beat. Urban cells, rubble, and the naval rule against stepping from one land seaport cell to another keep their own rules, and a naval unit never makes this entry onto a seaport cell.
  - A march uses these entries only when they arrive in strictly fewer beats than the best route without them. On a tie, the usual route stands. The rule is `terrainBonusMarchCategoryFor` in `src/shared/terrainBonusMarch.ts`; the route choice is `preferFasterTerrainBonusMarch` in `src/shared/tacticalMarchBeatSearch.ts`. Ready movement, hover previews, Best Options, and the battle tools all plan through it.

`estimate_combat` uses the same effective values. `assess_unit`, `assess_hex`, the briefing Unit Status table, and the AI combat rules paragraph report the bonus only while a flag that applies in that mode is on ([ai-tools.md](ai-tools.md)).

#### Weather bonus (optional)

**Weather bonus** is a new-game dropdown offering Off, Default, and High, and starts at Default. The starting month is beside Game size. The dialog opens on a random month, and the player can pick another month or draw again. A global turn is one month, shown as `November, Year 3`. A regional turn is one week, shown as `November 22nd, Year 1`, and the match starts on the 1st of the selected month in a leap year. The year advances when that start month comes around again. February has 29 days in Years 1, 5, 9, and so on, and 28 days otherwise. Weather changes when the date enters a new month. Every beat of a battle stays on that date and uses the weather of the enclosing hex. The date is shown whether or not this bonus is on.

Weather is Mild, Rain, Snow, or Heat, from a fixed monthly climate, not a roll. A month is snow when its mean temperature is at or below 0°C; otherwise rain when precipitation is at least 120 mm; otherwise heat when the mean is at least 23°C; otherwise mild. A hot wet month displays as rain and still counts as heat. Every hex, land or water, uses the mean of a 10-arc-minute box around its centroid. A hex the climate raster does not cover copies the nearest sampled hex within the search radius, and is mild all year when none is that close ([terrain pipeline](terrain-pipeline.md)).

A unit is tagged for rain, snow, or heat when its birth hex has that condition in at least 3 of 12 months. Mild is never a tag. At most two tags. When three qualify, the two with more months are kept; equal counts keep snow, then heat, then rain. Tags are shown in the order snow, rain, heat. No birth hex means no tags. Sub-units inherit the parent.

Penalties apply only to units that lack the tag. They never raise a printed stat. A match with no saved weather setting plays with the bonus off. A match saved before levels existed plays at Default. An unreadable start month is January. Turn 1 of a January match is January, Year 1. On a regional map that is January 1st.

| Rule | Default | High |
|---|---|---|
| Weather that slows untagged armor | snow, rain | snow, rain, heat |
| Weather that slows untagged naval | snow | snow, rain |
| Strategic movement when slowed | 1 hex | 1 hex |
| Tactical point budget cap when slowed | 2 | 1 |
| Armor ranged attack in snow or heat | -3 | -5 |
| Air strike when base or target is snow, rain, or heat the unit lacks | -3 | -5 |
| Infantry open-ground enter cost in snow or rain | 2 | 2 |
| Strategic ferry into snow | 2 hexes | 2 hexes |

- **Strategic movement** is always infantry 1, armor 2, naval 2, air 0, with the weather bonus off. At Default or High, armor and naval in weather that slows them move 1 hex. The weather is the hex the unit occupies now, so it can still enter a worse hex at full speed and is slowed on the next turn. Route and distance estimates use that same budget for the whole path.
- **Tactical movement:** in weather that slows it, armor's or naval's budget becomes the level's cap (2 at Default, 1 at High), then the lower of that and the existing forest or urban budget. A slowed unit's budget is never below 1, and a march always makes at least one cell of progress. Infantry's budget stays 2. Snow or rain raises the cost of entering open ground (plains, desert, wetlands, arctic, coastal) to 2. Roads, rubble, and urban costs do not change.
- **Attack:** armor ranged attack, including return fire and air-strike counter-fire, is lower in snow or heat by the level's penalty (3 at Default, 5 at High). An air strike is lower by the same amount once when the base or the target is snow, rain, or heat the unit lacks. The attack is at least 2 after the penalty and any cover, and before the origin and tech bonuses. High origin and High weather do not cancel exactly: home armor firing in snow ends at `max(2, 10 − 5) + 4 = 9`, one below its printed 10. Rain does not cut armor attack. Infantry attack is unchanged.
- **Unchanged:** defense, melee dice, casualty order, and tactical ferry. A strategic ferry into snow is 2 hexes instead of 4 when the unit lacks the snow tag, at either level.

`estimate_combat` uses the same attack thresholds. The turn line names the date whether or not this bonus is on. With the bonus on, the combat paragraph states the penalties for the chosen level.

#### Tech bonus (optional)

**Tech bonus** is a new-game dropdown offering Off, Default, and High, and starts at Default. It sits on the first bonus line, to the right of Origin bonus. A match saved with no tech row plays with the bonus off. A saved flag with no level plays at Default.

A unit's tier is fixed from the generated urban-cell count of its birth strategic hex, not from the live count after air strikes destroy urban cells. The Advanced cutoff is `advancedTechMinUrbanCells()`: 21 urban cells on the global map, and that map's manifest threshold when a regional map is loaded. That many or more is Advanced. Fewer, a missing birth hex, or an unloaded count is Basic. The tier does not follow the hex the unit stands on now, and it does not change when the unit moves. Tactical sub-units use the parent unit's birth hex.

| Level | Advanced attack | Advanced defense | Basic |
|---|---|---|---|
| Default | +2 | 0 | 0 |
| High | +2 | +2 | 0 |

The points are added after the floor of 2, in the same place as the origin bonus, and the cap of 17 still applies. Origin and tech are different bonuses and both apply. Real armor with High origin and High tech attacks at 16. Defense at High tech is the printed defense plus 2, so infantry and armor defend at 9 before any origin bonus.

- **Rolls that change:** the same attack rolls as the origin bonus, including unit counter-fire. High also changes melee defense.
- **Unchanged:** casualty order and air-strike victim picks (they keep printed defense), infrastructure counter-fire, movement, range, and production.

The unit-flag tooltip lists Tech for a Basic or Advanced unit, with that tier's icon and word. The world-hex tooltip and the single-hex build popup use that same icon and word for the tier of units the hex produces, from the hex's generated urban count, including after its cities are destroyed. The multi-hex build popup lists each selected tier once, Basic then Advanced, with that same icon and word. A match with tech off omits the unit line, the world-hex line, and both build-popup lines. A hex that produces no units omits its line, and the multi-hex line is omitted when no selected hex produces units. A zoomed cell and a battle cell omit the world-hex line ([hex tooltips](ux/hex-tooltips.md), [build popup](ux/build-popup.md), [multi-hex build popup](ux/multi-hex-build-popup.md)). With the option off, the combat paragraph does not mention tech. With it on, `assess_unit` reports `techLevel`, `estimate_combat` reports effective values plus `techBonus`, and the briefing Bonus cell names the clause.

#### Terrain cover

Cover lowers the shooter's attack hit number based on the **target's** terrain. It is always on; there is no setting. Values live in `TERRAIN_COVER_BY_CATEGORY` and `URBAN_OR_RUBBLE_TERRAIN_COVER` (`src/shared/terrainCoverRules.ts`).

| Target terrain | Against ground and naval fire | Against air strikes |
|---|---|---|
| Forest | 2 | 1 |
| Mountain | 2 | 0 |
| Wetlands | 1 | 0 |
| Urban or rubble (battle cells only) | 2 | 1 |
| Everything else | 0 | 0 |

- **Applies to:** ranged fire at units and air strikes on units, on the strategic map and in battles. Cover is subtracted together with any weather penalty, before the floor of 2.
- **Never applies to:** melee, return fire, anti-air counter-fire, air strikes on infrastructure, battle ranged fire at infrastructure, and infrastructure counter-fire.
- **Shared by the target:** cover belongs to the target hex or cell, not to each defender. Every unit there shares it, including fleets and embarked cargo in a coastal hex whose main terrain is forest or mountain. It is applied once per shot, before hits are assigned by casualty order.
- **Strategic source:** the target hex's main terrain, `hexes.terrain_kind`, which is the dominant detail-cell kind stored at seeding and never changes during a match. A water-dominant hex is stored as `coastal` when `storedStrategicTerrainKind` says so: the land-mass record is occupiable by a land unit and `waterPct` is strictly below `STRATEGIC_LAND_MAX_WATER_PCT` (85). A hex on a named naval passage of a regional map (`naval_passages` in the manifest) is stored as `coastal` unless it is already water or coastal (`storedKindWithNavalPassage`), so ships can sail through a strait or canal that is mostly land. That label is fixed at seeding; an existing match is not relabeled, except that opening a save raises a saved passage hex to `coastal` when the pack stores it as coastal and the saved row is not already water or coastal (`reconcileSavedHexesWithFootprint`). That relabel never lowers a hex. The coastal label applies only to the strategic hex. Each tactical cell keeps its classified kind, so an open-water cell under that hex stays water in a battle (`buildTacticalOverrideRows`). A battle already in progress keeps the terrain captured when it started. The battle map and the battle-cell tooltip use that captured kind. A feature-override row, such as rubble, still updates that cell. A city hex also has cover 2 against ground and naval fire and 1 against air strikes. A rugged hex also has cover 2 against ground and naval fire. Each column uses the higher of the terrain cover and those values. The urban and rubble flags do not add cover on the strategic map.
- **Battle source:** the target cell's effective terrain kind (a cell without its own kind takes the battle hex's kind, as movement does), plus its urban and rubble flags. When a cell has both, the larger cover applies in each column.

`estimate_combat` subtracts the same cover from ranged attack values, and the AI combat rules paragraph always states it. Hex tooltips include that cover on the Effects line, with an up icon for 1 and a double up icon for 2, labeled Ground & Naval Cover and Air Cover. The effects tooltip names the cover source while aiming at covered units, and a ranged aim on that tooltip also shows the wipe chance, the chance at least one hit lands, and the chance of losing a unit ([hex tooltips](ux/hex-tooltips.md)).

#### Reference odds

Single-roll hit chances, useful for checking tests and play.

| Situation | Hit number | Chance |
|---|---|---|
| Armor ranged, clear | 10 | 50% |
| Armor ranged, High origin | 14 | 70% |
| Armor ranged, untagged Default snow | 7 | 35% |
| Armor ranged, untagged High snow | 5 | 25% |
| Armor ranged, High snow and High origin | 9 | 45% |
| Armor ranged at a forest hex, clear / Default snow / High snow | 8 / 5 / 3 | 40% / 25% / 15% |
| Naval bombarding a forest coast | 5 | 25% |
| Air strike, untagged High weather | 5 | 25% |
| Air strike on units in forest | 9 | 45% |
| Battle infantry firing at an urban cell | 2 (floor) | 10% |
| Infantry melee defense, High origin | 11 | 55% |
| Melee, 1 armor attacking 1 infantry (average over roles): defender lost / attacker lost | — | 42.5% / 25% |

### 4.10 Elimination

When a unit is chosen as a casualty (one hit = one unit removed), it is removed from the map. No capture, no retreat step. If a naval unit or an air unit carrying cargo is destroyed, the embarked units are destroyed with it (see §9.4). The controller's units are not chosen while a fortification remains to soak the hit (§4.9). Control of the hex waits for the same condition (§4.6).

---

## 5. Detailed resolution flow (single resolution phase)

High-level flow: **embark → missile launches → air strikes → air drops → ranged at pre-move positions → head-on contact → ground/naval movement → ferry → cargo sync → melee at post-move positions** (strategic). Tactical beats omit missile launches, add air drops after air strikes, run head-on contact on each sub-unit's first-leg stop, and omit production.

Before positions are read, `prepareNeutralTransportsForTurn` unloads a loaded Neutral ship that is already on a landing hex, or gives one that is not a march toward a landing. `buildNeutralTurnOrders` then adds Neutral's movement, ranged, and air orders from the omniscient snapshot. A caller cannot submit Neutral orders.

```
1. Set phase to resolution.
2. Get current unit positions (before any movement). Assign participant IDs.
3. Apply embark orders.
4. Missile launches (pre-move positions, strategic only):
   `resolveMissileLaunchPhase` fires every pending launch. See §4.0a and §8.6.
   A tactical beat has no missile-launch step.
5. Air strike phase (pre-move positions):
   Build air strikes from declared orders. Process in deterministic order
   (striking unit's base hex H3 index ascending).
   For each air strike:
   a. If striking air unit was destroyed by an earlier strike this phase,
      skip.
   b. Determine target type (units, urban hex, airport, seaport).
   c. For unit targets: air unit rolls attack (hit on roll ≤ 10 minus the
      target's air cover). If hit, assign casualty to target hex using
      casualty priority. Defending units with range ≥ 1 in the target hex
      return fire (roll ≤ attack value, no cover); no range-to-base check.
      Any hit destroys the air unit.
   d. For infrastructure targets: see §8.3.
   e. Apply all casualties and infrastructure destruction immediately.
6. Ranged phase (pre-move positions, post-air-strike casualties):
   Build ranged attacks from declared orders, standing-order DEFEND rows,
   and the tempo sweep. Group by defender hex; process in deterministic order.
   For each ranged engagement (one defender hex D, set of attacker hexes):
   - All units in attacker hexes that have D in range each roll once,
     with D's ground-and-naval cover subtracted from their attack.
   - Return fire: defending units in D that pass planning-parity reverse
     reach each roll once (attack value, no cover).
   - Assign attacker hits to D; assign defender return-fire hits to attacker
     hexes (most units remaining, then lowest H3 index).
7. Head-on contact (§4.3): for each pair of hexes that two owners would
   trade, roll for the held hex and cancel the moves out of it. Then apply
   ground and naval movement orders.
8. Cargo sync (strategic): embarked land follows the carrier unless it
   received an independent move. Tactical: this step runs after ferry.
9. Apply ferry movement orders (destination airport owned and intact;
   else abort to origin, or destroy the air unit and infantry aboard it
   if the origin is also lost).
10. Melee phase (post-move positions):
   Optionally pause for melee intercept on contested hexes.
   Build melee combats: hexes that have units from two or more sides.
   An air unit on the hex takes part. Infantry embarked on an air unit
   does not. Process hexes in H3 index order.
   For each melee hex: order sides by participant ID; resolve one round
   (attacker rolls attack, defender rolls defense); assign hits by casualty
   priority. A hit on the controller is soaked by a fortification first (§4.9).
10a. Siege: hexes that had no melee, still have a fortification, and hold
   exactly one non-controller player. Each rolling unit rolls attack once;
   each hit strips one fortification (§4.6).
11. Post-melee air unit check: if an airport hex is no longer owned by the
    air unit's player, the based air unit is destroyed, and infantry
    aboard it is destroyed with it.
12. Production, then mercenary payroll and hires (§2.1), then the game-over
    check and knockouts, then clear pending orders, advance the turn, refresh
    fog, and set phase back to planning (strategic only). Production spends a
    queued fortification on one intact city cell and a credits item into the
    treasury (§2). Control, which is resolved before production, skips a hex
    whose `fortifiedCount` is still above 0.
```

No player input during steps 2–12 except the melee-intercept dialog at step 10.

---

## 6. Edge cases and clarifications

- **Stacking:** If multiple friendly units are in one hex, they all defend together in melee. When they attack (ranged or melee), each unit rolls. No stacking limit is assumed unless specified elsewhere. Friendly stacking is legal on both the strategic and tactical maps. Enemy-occupied cells are legal move/melee contact destinations.
- **Units that trade hexes:** They do not pass each other. Head-on contact (§4.3) puts both in one of the two hexes, picked by a seeded 50/50 roll, and they melee there. In a battle the comparison uses the cell each sub-unit's first leg stops on this beat.
- **Ranged vs. same hex:** A unit with range 1 or 2 can still participate in melee if it is in the same hex as the enemy. Armor in a hex with enemy infantry both (a) can be resolved in ranged phase as attacker against **other** hexes, and (b) participates in melee in its own hex. Each unit rolls at most once per phase for its declared action.
- **Coastal bombardment:** Naval at range 2 can target land units in hexes within 2. Armor in a land hex may attack naval units in an adjacent water hex (range 1). Infantry (range 0) cannot attack naval on the strategic map.
- **Multiple attackers on one hex:** When several hexes attack the same defender hex, resolve as one combined engagement. Assign defender return-fire hits to attacker hexes one at a time: most units remaining (ties: lowest H3 index); within that hex apply casualty priority.
- **Arbitrary number of players:** Participant IDs are assigned once per side. Melee with three or more sides follows §4.6. A match has two to four sides.
- **Line of sight / blocking (strategic):** Ranged and air strikes are not blocked by terrain or intervening units. Any enemy-occupied hex within the attacker's range is a valid target, and so is an explored enemy fortified hex that holds no units (§4.2).
- **Cover never blocks:** terrain cover (§4.9) lowers hit numbers but never makes a shot illegal.
- **Line of sight (tactical):** A mountain cell strictly between the shooter and the target blocks armor and naval shots. The shooter's cell and the target cell do not. Infantry is exempt. Air strikes and ferry are not blocked by mountains. The target cell still applies its cover. See §12.5.
- **Reproducibility:** A single RNG seed for the entire game so that replay is deterministic.
- **Air unit base capture:** If an enemy ground unit enters a hex containing an airport with a based air unit, that air unit is in the melee on that hex. If it is still there after melee and the hex is no longer its own, the post-melee check destroys it, and infantry aboard it is destroyed with it.
- **Air unit destroyed during air strike phase:** If air unit A strikes air unit B's airport and destroys it, and air unit B has not yet resolved its own strike (higher H3 index), air unit B is destroyed before it can act.
- **Multiple air units at same airport:** Multiple air units may be based at the same airport. A strike that hits that hex's airport destroys all of them, even when another airport cell remains.
- **Ferry to occupied airport:** An air unit may ferry to an airport that already has air units. No stacking limit for air units at airports.
- **Self-strikes (scorched earth):** A player may order an air unit to strike their own infrastructure. Self-striking an airport with your own air units based there destroys those air units. Counter-fire rules apply normally.
- **Multiple strikes on same hex:** Multiple air units may strike the same target hex in the same turn. Each strike resolves independently. Two urban strikes on the global map destroy up to 18 tactical urban cells (9 per hit, capped at remaining). On a regional map each hit destroys that map's manifest count. Two strikes on the same airport hex each turn one airport cell to rubble on a hit. A strike that finds no airport cell left has no effect.
- **Air unit survival and territorial control:** The post-melee air check uses **hex ownership**, not enemy unit presence. If an enemy ground unit enters an airport hex during movement, territorial control changes immediately — even if that enemy unit is subsequently destroyed in melee — unless a fortification remains. While `fortifiedCount` is above 0, `setHexController` is not called for that hex, so the air unit's owner is unchanged. Recapturing an airport hex requires a separate ground action on a subsequent turn, after the fortifications are gone.
- **Two non-controller players in a fortified hex:** They fight as a normal melee. There is no siege that turn, even if the melee leaves only one of them (§4.6).
- **Knockout of a fortified hex:** The hex becomes Neutral and its fortifications stay. Neutral does not strip them by the knockout itself (§14.1).
- **A contested fortified hex:** Units fight, and the controller's losses are soaked (§4.9). The controller does not change while any fortification remains.
- **No interception in transit:** Air units executing a ferry order cannot be attacked during transit. The ferry is an instantaneous relocation.
- **Visibility (fog on):** Vision is a per-type H3 disk (`VISION_RANGE_BY_UNIT_TYPE`): infantry **1**, armor **2**, naval **2**, air **3** (air measured from the base airport), missile **0**. A missile does not reveal hexes. Unexplored hexes are never seen, and they do not show fortification ticks or the fortified count. An explored hex shows those the same way it shows city and rubble. Explored-but-not-visible hexes show last-known terrain without current enemy units. Last-known enemy positions persist for `STALE_INTEL_TURNS` (2) turns, then drop. The marker's color is the owner stored on that report (`player_unit_intel.enemy_player`). When the report has no owner, the color follows the side encoded in the unit id. Own home-region hexes and the shared home-region intersection are force-visible in the `region_vs_region` scenario. Fog can be turned off for a match; then every cell is visible.
- **hold_fire:** A standing order that suppresses both DEFEND auto-engagement and the tempo sweep for that unit until replaced. Omitting an attack is not the same as `hold_fire`. A missile is built with `hold_fire`, and that order cannot be cancelled. `hold_fire` silences one unit against every side, and `holdAutomaticFireAgainst` stops the automatic fire of every unit of a commander at the listed sides.
- **A missile alone against another side:** A hex that holds units of two sides is a melee hex, including when one side's only unit there is a missile. The missile does not roll (`unitTypeRollsInCombat`). The other side's units that do roll can still hit it. It is removed last on its side (`compareCasualtyOrder`).
- **Several missiles on one hex:** Each missile with a pending launch fires its own launch. They do not combine into one roll. In melee they still do not roll, and they are removed after every non-missile on that side.
- **Two seats hire the same unit:** Hire orders fill in one seeded shuffle after payroll. The first order that takes a Neutral unit leaves the other unfilled, and a reserved fee on the unfilled order is returned.
- **A loaded mercenary ship deserts:** The ship and every unit in its cargo become Neutral, including a regular unit of the same seat. `is_mercenary` is cleared in that same update.
- **Mercenaries aboard a regular ship:** They are not in a desertion draw. Their upkeep is forgiven. The treasury does not go below 0. A mercenary aboard a mercenary ship is part of that ship's group and deserts with it.
- **A raise meets hidden units:** The order was legal on what the seat could see. At resolution the true board is occupied, so the order is not filled, and any fee reserved for it is returned.
- **A deserter, a dismissed mercenary, or a rehire shares a hex:** A deserter or a dismissed mercenary that remains beside its former side's units, or a unit rehired into a hex that still holds another owner's units, leaves that hex with two owners. It fights in melee at the next resolution. Neutral units count as another owner.

---

## 7. Attack capabilities summary (strategic)

| Unit    | Range (hexes) | Can strike |
|---------|---------------|------------|
| Infantry| 0             | Same hex only (melee). |
| Armor   | 1             | Same hex (melee) or **any adjacent hex** (land or water). |
| Naval   | 2             | Same hex (melee) or **any hex at distance 1 or 2** (land or water). |
| Air     | 3             | **Any hex within 3 hexes of base airport** (air strike phase only). Can target units or infrastructure. Cannot participate in melee. |
| Missile | `missileRangeHexes()` (12 on the global map) | One launch at an explored hex in `missileReachSet`, including its own hex. Infrastructure only. It does not roll against units, and it does not launch in a battle. |

Tactical ranged baselines are larger; see §12.5.

---

## 8. Air operations and infrastructure destruction

### 8.1 Air strike vs. enemy units

An air unit with a strike order targeting an enemy-occupied hex resolves as follows:

1. The air unit rolls d20. Hit if roll ≤ 10 (attack value), less the target's air cover (§4.9): 9 against forest, urban, or rubble.
2. If hit, assign one casualty to the target hex using the standard casualty priority. A fortification of the controller soaks that hit first (§4.9). The air unit's roll still happens. Anti-air does not soak.
3. **Counter-fire:** Every defending unit in the target hex with **strategic** range ≥ 1 rolls d20; hit if roll ≤ that unit's attack value. Cover never lowers counter-fire. If any counter-fire roll hits, the air unit is destroyed. There is no range-to-base check.
   - Armor (range 1, attack 10): returns fire, hitting on 1–10 (50%).
   - Naval (range 2, attack 7): returns fire, hitting on 1–7 (35%).
   - Infantry (range 0): cannot return fire against air on the strategic map.
   - Air (range 3, attack 10): air units based at the target hex return fire, hitting on 1–10 (50%).
   - Embarked land units on a water hex: cannot return fire.

These §8.1 counter-fire rules use **strategic** range. In a tactical battle, defending sub-units with a tactical ranged baseline (including infantry) may counter-fire; see §12.5.

**Target selection:** Players order air strikes against "units" as a generic target type. Casualty priority assigns the hit automatically.

### 8.2 Air visibility

Each air unit grants its owning player visibility of all hexes within 3 hexes of its base airport. This visibility includes terrain, occupying units, build queues, and infrastructure status. It is continuous and does not require the air unit to take an action.

Air is **not** the only source of extended visibility. Ground and naval units see a disk of radius 1 (infantry) or 2 (armor, naval) around their hex. Air's 3-hex disk is still the largest.

### 8.3 Air strike vs. infrastructure

An air unit may target infrastructure at a hex within its 3-hex strike radius instead of targeting enemy units. The target hex may be enemy-controlled, neutral, or owned by the striking player. Three infrastructure target types exist. **Infrastructure counter-fire is the same whether or not the hex is occupied.** Units in the hex do not participate in counter-fire against infrastructure strikes.

Cover never applies to strikes on infrastructure or to infrastructure counter-fire. The fixed counter-fire numbers are `INFRASTRUCTURE_COUNTER_FIRE_THRESHOLD` in `src/main/combatDice.ts`.

**Target: Urban hex.** The air unit rolls d20, hit if roll ≤ 10. On hit, the strike picks that many tactical urban cells at random (`strategicUrbanCellsDestroyedPerHit()`, **9** on the global map, or that map's manifest value, or fewer when fewer remain). A pick that is fortified loses only `is_fortified`, stays a city cell, and still uses one of those picks. It is not counted in `changedRubbleCount`. An unfortified pick becomes rubble as before. Fortified cells are not preferred over the others (`replaceRandomTacticalFeaturesWithRubble`). Counter-fire: roll d20; the air unit is destroyed if roll ≤ 3 (15% risk). Infrastructure counter-fire is not soaked.

**Target: Airport.** The air unit rolls d20, hit if roll ≤ 10. On hit, one of the hex's airport cells is picked at random. An unfortified pick permanently becomes rubble, and every air unit based at the hex is destroyed immediately. A fortified pick loses only the fortification and stays an airport, so based air is not destroyed by that strip. A hex with more than one airport cell keeps an airport, and can still base and build air units, until every airport cell is gone (`applyInfrastructureDestructionEffects` in `src/main/gameActions/airStrikeResolution.ts`). Counter-fire: roll d20; the air unit is destroyed if roll ≤ 7 (35% risk).

**Target: Seaport.** The air unit rolls d20, hit if roll ≤ 10. On hit, one of the hex's seaport cells is picked at random. An unfortified pick permanently becomes rubble. A fortified pick loses only the fortification and stays a seaport. Once no seaport cell remains, the hex cannot produce naval units, and queued naval builds there are dropped (`pruneBuildQueueForInfrastructureState`). Naval units already at sea are unaffected. Counter-fire: roll d20; the air unit is destroyed if roll ≤ 3 (15% risk).

In a **tactical** battle, air may also strike strikeable infrastructure inside the footprint (urban, airport, seaport, or an active road/rail corridor that is not rubble), without the strategic 3-hex radius. A fortified cell in that footprint loses only its fortification. A margin cell is never struck.

### 8.4 Infrastructure destruction is permanent

Destroyed urban hexes, airports, and seaports do not rebuild. This applies globally.

### 8.5 Counter-fire summary

| Target type | Air attack value | Counter-fire source | Counter-fire threshold |
|-------------|-----------------|---------------------|----------------------|
| Enemy units | 10 (50%), less air cover | Each defending unit with range ≥ 1 in target hex rolls independently | Defender's attack value (no range-to-base check) |
| Urban hex | 10 (50%), destroys 9 tactical cells on the global map, or the regional manifest value | Ground defenses (fixed roll, unaffected by hex occupation) | ≤ 3 (15%) |
| Airport | 10 (50%) | AA defenses (fixed roll, unaffected by hex occupation) | ≤ 7 (35%) |
| Seaport | 10 (50%) | Seaport defenses (fixed roll, unaffected by hex occupation) | ≤ 3 (15%) |

The values in §8 are the printed values. With an origin bonus on (§4.9), a qualifying air unit's strike roll and a qualifying defender's counter-fire roll each add the bonus amount (2 at Default, 4 at High). An Advanced unit also adds its tech bonus (§4.9). Infrastructure counter-fire never changes.

### 8.6 Missile strikes

A missile does not roll to hit. Every flagged city, airport, and seaport cell in the target hex rolls its own d20. The cell is destroyed when the face is at or below `getAttack('air')` (10). A higher face leaves that flag. A fortified cell rolls once: a face at or below `getAttack('air')` clears `is_fortified` only, and a higher face leaves it. That cell is not added to the city, airport, or seaport counts in the strike sentence. Other units in the hex are unharmed. If any airport cell is destroyed, every air unit based at that hex is destroyed. Destroyed cells become rubble, and build queues are pruned the same way an air strike prunes them (`pruneBuildQueueForInfrastructureState`). Stripping a fortification does not prune the queue by itself.

The range is the loaded map's `missileRangeHexes()`: 12 on the global map, and `missile_range_hexes` from the regional manifest otherwise. Cost is ten times that map's infantry cost (`missile_cost`).

A missile that is knocked out to Neutral keeps `hold_fire` and does not launch.

---

## 9. Sealift and naval transport

Naval units can transport land units across water. Transport uses an explicit cargo assignment model.

### 9.1 Cargo assignment

Each land unit has an `embarkedOn` field (strategic: `embarkedOnCarrierUnitId`; tactical: `embarkedOnSubUnitId`). The SQL column stays `naval_unit_id` and may name a naval unit or an air unit. A carrier has cargo slots (`src/shared/carrierCargoRules.ts`). A ship has `NAVAL_CARGO_SLOTS` (4) and an air unit `AIR_CARGO_SLOTS` (2). Infantry takes `INFANTRY_CARGO_SLOT_COST` (1) slot and armor `ARMOR_CARGO_SLOT_COST` (2). A ship carries 4 infantry, 2 armor, or 1 armor and 2 infantry. An air unit carries up to 2 infantry and no armor. A carrier accepts a land unit when it can carry that type and the slots used plus the unit's cost fit its slots. Cargo is packed armor first, then infantry, each in id order (`layoutCargoSlots`). Battle sub-units follow the same rule. Air cargo never fights. Ship cargo still melees on a coast and sits out combat only on water. When the carrier is destroyed, its cargo is destroyed with it (§9.4). An air unit debarks on the hex it occupies, with no port check. `disembark` then marches the infantry. A destination of the current hex unloads and stays. Neutral air with cargo unloads in place and defends. An air unit boards infantry on the same hex, one `embark` row per unit, and does not require a port. A ship assignment requires the land unit and the naval unit to be in the same hex, and that hex must be a legal embark hex (`canEmbarkAtHex`): coastal unconditionally; a land seaport unconditionally when it has water or coast in or next to its hex (`hasSeaAccess`); naval-transit terrain with a seaport **only when that hex is controlled** by the embarking player. Armor units are assigned before infantry (priority order). Players can reassign cargo via the stack popup UI, which shows one dropdown per slot: 4 for a ship and 2 for an air unit. Choosing a unit in a slot replaces whatever is in that slot, an armor unit fills its slot and the next (the next slot shows that armor and is disabled), and an edit that would overfill the carrier is refused. The LLM assigns cargo via the order format.

### 9.2 Embark and disembark

When a strategic turn becomes ready, after fog refresh and before the save, an AI seat's sea operation, a raid or a campaign lift, embarks ground units that have reached its muster port once its muster is ready (every troop and the ships they need are there, or the muster has timed out; see [hybrid-ai.md](hybrid-ai.md)). At the timeout a raid sails only when the ships at the port can carry at least `SEA_RAID_TIMEOUT_MIN_SHARE` (75%) of its remaining troops and at least `OPERATION_MIN_GROUND_UNITS`; otherwise it is called off. A campaign lift needs only its own minimum and unloads cargo whose ship has reached the landing or the home port (`advanceOperationsAfterTurn`). That is the start of the next planning window. A reply that launches an operation runs one advance before standing orders for the consult are expanded. A force already at the port embarks then, and those marches are in the plan the next Ready executes. The tick an operation is launched replaces standing orders those units and ships already have. After that tick, a standing order that is not the one the operation assigned releases that unit. A strategic reply's own orders release those units as soon as the reply is applied. A standing order on a loaded ship releases the ship and the units aboard it, and those units stay embarked. Auto-debark is unchanged: a movement order that leaves the carrier still unloads a non-human land unit at Ready.

Embark requires a legal embark hex as above. A land seaport with only land around it is not one, but ground units can still unload there. Manual debark is permitted at any coastal hex and at controlled water seaports (via stack popup or sealift slot `(none)`). Embarked land units cannot receive independent human or tactical movement orders until manually debarked. A standing order does not move embarked infantry or armor and does not advance that order. `explicit_move`, `disembark`, and an air drop still unload. At Ready, every side other than the human auto-debarks when a movement order leaves the carrier (`autoDebarkNonHumanLandUnitIfMovingIndependently`). The human must debark manually first. A loaded Neutral ship uses the landing rule in §14.1 instead of that auto-debark.

### 9.3 Embarked unit combat

Ship cargo can melee on a coastal hex and cannot use ranged fire while embarked. On a water hex it cannot fight at all. Infantry aboard an air unit cannot fight on any terrain.

### 9.4 Transport loss

A destroyed carrier takes the land units assigned to it. A land unit that has already debarked is not assigned, so it stays.

- **Strategic.** `applyTransportLossForRemovedNavalUnits` deletes every land unit assigned to a naval or air unit removed by an air strike, a shot-down drop, ranged fire, melee, a ferry whose origin airport is gone, or `destroyAirUnitsWithInvalidBase`. A lost base lists that infantry with the removed air unit. The ferry delete removes the infantry from the match and does not add a playback row.
- **Tactical.** An air strike, a shot-down drop, and ranged fire do the same for a ship or an air sub-unit. The loss is recorded with that carrier's killers. Melee removes infantry embarked on an air sub-unit the melee removed, with that air sub-unit's killers. Ship cargo that fought in the melee is removed only when the melee itself removed it. A ferry that destroys an air sub-unit because the origin airport is gone also removes its infantry.

---

## 10. Optional extensions (later)

- **Multi-round melee:** Multiple rounds of melee in the same hex until one side is eliminated or a cap is reached.
- **Strategic terrain modifiers beyond cover:** Armor stop and strategic cover are live on both maps (§3). Tactical terrain modifiers are live (§12).
- **Unit hit points:** Instead of one hit = one unit lost.
- **Infrastructure rebuilding:** If permanent destruction proves too punishing.
- **Turn replay.** Save and load are shipped. See [save-files.md](save-files.md).
- **AI-initiated tactical bail-out as a distinct order.** An AI-only battle uses the `exitBattle` flag in §12.8. A human battle has no model bail-out. The header control remains the player's.

---

## 11. Summary (strategic level)

- **A&A-style:** One d20 per unit, hit when roll ≤ attack (when attacking) or ≤ defense (when defending in melee). Attack is floored at 2 before any bonus; every hit number is capped at 17.
- **Terrain cover:** The target's forest, mountain, or wetlands (plus urban and rubble in battles) lowers ranged and air-strike attack (§4.9).
- **Origin bonus and terrain bonus (optional):** +2 (Default) or +4 (High) to that value for a unit rolling in its birth country; in battles, also on its birth terrain kind. The two never stack; the larger amount applies. In battles the terrain bonus also lets armor, and naval units born on wetlands, enter one cell of birth terrain they otherwise cannot enter, ending that beat there (§4.9).
- **Caps:** Small 12/8/8/6 infantry/armor/naval/air, scaled by game size. Global costs are 20 / 40 / 100 / 60. A fortification costs the same as one infantry unit (`fortificationCostPerCell`) and is not capped. A regional map uses the costs in its manifest.
- **Air strikes and drops:** Air units strike or drop from the airport they occupy (range 3). A ferry may hop any number of owned intact airports in the same turn, each hop at most 4 hexes. One of strike, drop, or ferry.
- **Infrastructure destruction:** Urban hexes, airports, and seaports can be permanently destroyed by air strikes and by missile launches. A pick that lands on a fortified cell clears the fortification and keeps the facility. No rebuilding.
- **Fortifications:** The controller's units are soaked one hit per fortification. Control does not change while any remain. One player alone in an enemy fortified hex sieges it. An empty explored enemy fortified hex is a legal ranged target.
- **Ranged:** Naval 2 hexes, armor 1 hex; infantry melee only on the strategic map. Return fire uses planning-parity reverse reach.
- **Fog:** Infantry vision 1, armor 2, naval 2, air 3. Stale intel lasts 2 turns.
- **Sealift:** Explicit cargo assignment. Fatal transport loss when the carrier is destroyed. A standing order does not move embarked infantry or armor. LLM opponent movement orders that do leave the carrier auto-debark.
- **WEGO:** embark → missile launches → air strike → air drop → ranged → movement → ferry → cargo sync → melee → siege; automatic casualty assignment; tempo sweep fires unordered legal shots unless `hold_fire`, never at a side in the owner's `holdAutomaticFireAgainst` list. A missile never rolls and is removed last. Production then fortifies queued cells.

---

## 12. Tactical game (optional battles at res4)

The tactical game is a separate combat layer. The battlefield is the enclosing strategic hex's own tactical cells plus three rings of neighboring tactical cells. Margin cells whose strategic hex is not on a regional map are not part of a new battle. A battle already underway keeps the cell list it was created with, and the terrain kind captured for each cell. The battle map and the battle-cell tooltip use that kind. A feature-override row, such as rubble, still updates that cell. Units deploy on the original entry edge of the enclosing hex. They may move into the margin and end there. After the battle, strategic units still occupy the enclosing hex. Infrastructure damage applies only to the enclosing hex's own tactical cells. A shot in the margin does not change any strategic hex's urban, airport, or seaport counts. A fortified margin cell blocks movement for every side but its owner (`tacticalFortificationOwnerByH3`) and is never struck or soaked. Origin bonus uses each cell's country, or its regional origin area, including a margin cell. Weather is the enclosing hex's weather for the whole battle. While a tactical battle is in progress, the rest of the strategic map does not resolve. Tactical beats use the same WEGO model as the strategic game.

### 12.1 Triggering a tactical battle

Two entry paths:

1. **Planning-time magnifier.** During strategic planning, contested **explored** strategic hexes show a tactical-entry control on the map. Clicking it starts a battle for that hex (`startTacticalBattleForEnclosingHex`). The strategic turn stays in planning until the battle ends.
2. **Melee intercept.** During strategic resolution, if melee is about to resolve in a contested hex, the engine can pause and offer **Fight** (enter tactical) or **Ignore** (continue strategic melee). The enclosing turn remains in `resolution` until the intercept is answered and, if fought, until the battle ends.

The AI opponent does not choose whether to enter. If the human declines, standard strategic resolution applies.

A battle starts in one of two shapes. The hex holds the human and exactly one other owner. That owner may be another seat or Neutral. `opposingPartyId` on the battle snapshot is that owner, and `leadPartyId` is omitted. Neutral sub-units hold their cells and fire through the tempo sweep. The other shape is a hex that holds exactly two AI seats. `leadPartyId` is the seat with the lower `seatOrder`, and `localeCompare` of the seat ids breaks a tie (`tacticalBattlePartiesForOwners`). `opposingPartyId` is the other seat. A hex with three or more owners is not a battle. An AI seat and Neutral are not a battle.

Both sides must be able to place at least one sub-unit or the battle does not start.

While a human seat is still playing, Ready does not offer an AI-only battle. Offer tactical battles still decides whether that human sees the list. While nobody is playing, Offer tactical battles is ignored. That is the ready pipeline's existing `observing` case: `human == null`, or the human seat is not active. The stored `ai_only_battles` row decides (`readAiOnlyBattles`). Start writes that row from the Game Options choice through `aiOnlyBattlesForRequest`: an omitted or unknown value is `balanced` (`DEFAULT_AI_ONLY_BATTLES`). A missing or unknown row on a match that is already running is `none` (`aiOnlyBattlesFromStored`, `STORED_AI_ONLY_BATTLES_WHEN_MISSING`). Changing the select does not rewrite a running match.

None offers no battle. Otherwise `buildAiOnlyBattleOffer` keeps a hex whose two parties are both active AI seats (`isAiSeatId` and `isSeatActive`) and that can place a sub-unit on each side. `selectAiOnlyBattle` picks one hex. Default (`balanced`) picks the pair whose tactical sub-unit ratio is nearest 1. Unbalanced picks the ratio farthest from 1. The ratio is the smaller count divided by the larger, using `tacticalSubUnitCountForOwner` and the §12.2 table. A tie uses the smaller absolute gap, then the lower hex id (`localeCompare`). Random hashes the stored `game_seed`, the strategic turn, and those hex ids sorted by `localeCompare`. The hash is FNV-1a with the same offset and prime as `tacticalSubUnitLayoutSeed32`. The beat's combat dice stay a separate draw. Every other contested hex resolves on the world map.

### 12.2 Unit multiplication

Strategic units entering the tactical battle are decomposed into sub-units on the res4 grid (`tacticalSubUnitCountForStrategicUnitType`):

| Strategic Unit | Sub-Units | Movement budget (flat terrain) | Ranged baseline (res4 steps) |
|---------------|-----------|----------------------------------|------------------------------|
| Infantry | 8 | 2 | 2 |
| Armor | 4 | 4 | 5 |
| Air | 3 | 0 (does not march) | entire footprint (cap 99) |
| Naval | 4 | 3 | 10 |
| Missile | 1 | 0 (does not march or fire) | — |

Sub-units inherit their parent's unit type for combat resolution. Each sub-unit fights as one unit in the A&A-style dice system (same attack/defense values as the strategic parent). A missile sub-unit is one unit, placed on its birth cell when that cell is in the battle core and passable (urban or rubble, otherwise a generic passable cell). It does not move or fire, and a consult whose only remaining sub-units are missiles is not called. Standing orders do **not** move sub-units during a beat; they can still generate DEFEND fire. A missile's order stays `hold_fire`.

### 12.3 Entry-side injection

Sub-units are placed on the enclosing hex's own tactical cells, at the edge corresponding to the direction from which the parent strategic unit entered that hex (`getPreviousStrategicH3IndexForUnit`). The three neighboring rings are extra ground, including behind that line, and units are not deployed there. A ring cell whose strategic hex is off a regional map's edge is left out. If a unit was already in the hex, placement uses a default edge. Road/rail corridors can allow infantry/armor to spawn on otherwise blocked cells. Urban and rubble cells are occupiable. Armor is blocked by mountains, wetlands, arctic, and water unless a transport override applies.

When the controller is the human or the opposing party and a core cell is fortified, missiles are still placed first, including on a friendly fortification. The controller's other sub-units then take the remaining fortified core cells, one each (`takeFortifiedCellForDefender`), before anyone else. No side, missiles included, is placed on a cell fortified by another owner (`placementPassableForSide`). A battle with no fortified core cell keeps the usual order. If every core cell the attacker can stand on is fortified by the defender, the attacker cannot be placed and the battle does not start.

### 12.4 Movement

Tactical movement uses a per-beat **movement-point budget** consumed as sub-units enter res4 hexes. Air sub-units do not march.

**Terrain enter-hex costs** (`tacticalEnterHexMovementCost`):

| Terrain | Infantry | Armor | Naval |
|---------|----------|-------|-------|
| Plains | 1 | 1 | — |
| Forests | 2 (slowed) | 2 (slowed) | — |
| Mountains | 2 (slowed) | ∞ (blocked) | — |
| Wetlands | 1 | ∞ (blocked) | — |
| Desert | 1 | 1 | — |
| Arctic | 1 | ∞ (blocked) | — |
| Coastal | 1 | 2 (slowed) | 1 |
| Water | ∞ (blocked) | ∞ (blocked) | 1 |

Water in that table is the cell's own kind. An open-water cell stays water when its strategic hex is stored as coastal, so infantry and armor cannot enter it and naval units can (`buildTacticalOverrideRows`).

**Origin budget modifiers** (`effectiveTacticalMovementPointBudgetForMarchLeg`):

- Infantry or armor whose **current** cell is urban or rubble: budget **1** this beat, not the type baseline.
- Armor whose current cell is forest: budget equals the **infantry** baseline (2).
- A non-air unit always retains at least 1 point.
- With the weather bonus on, the enclosing hex's weather applies after those terrain budgets (§4.9). In weather that slows it, armor's or naval's budget becomes the level's cap (2 at Default, 1 at High), then the lower of that and the urban, rubble, or forest budget, and never below 1. At Default, armor is slowed in snow or rain and naval in snow; at High, armor also in heat and naval also in rain. Infantry's budget stays 2. Snow or rain raises infantry's cost to enter open ground (plains, desert, wetlands, arctic, coastal) to 2. Roads, rubble, and urban costs do not change. The table above stays the printed costs.
- Entering an intact road cell costs half a point and an intact rail cell costs one third, for every terrain, for infantry and armor. The destination cell sets the rate (`1 / TACTICAL_TRANSPORT_ROAD_BUDGET_MULTIPLIER` and `1 / TACTICAL_TRANSPORT_RAIL_BUDGET_MULTIPLIER`). A unit may enter that cell from a neighbor that is not on the line, and may leave only onto terrain it can enter off the line or onto another intact line cell.
- Urban enter override: infantry/armor enter urban at 1 MP when the cell has no road or rail. Rubble with no road or rail still costs 2 MP. Rubble on a road or rail costs 1 MP where the unit could already enter, and does not open water for infantry or mountains, wetlands, arctic, or water for armor. Naval treats rubble as blocking land.
- Terrain-bonus movement: with the terrain bonus on, armor may enter one blocked cell of its birth terrain category, and a wetlands-born naval unit one wetlands cell, by spending the rest of the beat and stopping there (§4.9, "Origin bonus and terrain bonus"). The table above stays the printed costs. Steps those rules price keep that cost, so roads and rails stay fast. Such a route replaces the usual one only when it arrives in strictly fewer beats.

A destination beyond this beat's budget is **clamped** to the first reachable leg rather than rejected. When the planner cannot use the destination at all but a neighbouring footprint cell still closes on it, the engine may take that single step. Friendly stacking on that cell is legal. The human Ready path still clamps. An AI commander order is dropped instead when the shortened step is not the ordered cell, the sub-unit can shoot from its current cell, and the shortened step does not enter an enemy cell (`holdsShooterOnClampedMove`). A sub-unit whose only legal targets belong to sides in its owner's `holdAutomaticFireAgainst` list is not held, so its shortened step is applied.

A cell in `tacticalFortificationOwnerByH3` whose owner is not the mover is blocked (`fortified_cell`, hover text `FORTIFIED_CELL_BLOCKED_HOVER`). The mover may leave its own fortified cell. The record is written when the battle starts and when a beat ends (`withFortificationOwnersFromGameDb`), so a fortification stripped during the beat stays blocked until the next beat. Ferry uses the same block.

### 12.5 Ranged combat

At the tactical level, all unit types have a positive ranged baseline (`RANGED_RANGE_BY_UNIT_TYPE`):

- **Infantry:** 2 res4 hexes.
- **Armor:** 5 res4 hexes.
- **Naval:** 10 res4 hexes.
- **Air:** Strike or drop anywhere in the battle footprint (the strategic 3-hex radius does not apply). One air action per sub-unit per beat: a strike, a drop, or a ferry.

**Terrain caps and LOS** (`tacticalTerrainCombatModifiers.ts`):

- Forest, urban, or rubble on the **attacker's** cell caps **infantry and armor** to effective range **1**.
- A mountain cell strictly between the shooter and the target blocks **armor and naval** shots (`tacticalMountainLosBlockedState`). The shooter's cell and the target cell do not. **Infantry is exempt.** Air strikes and ferry are not blocked by mountains. The target cell still applies its cover. If no path can be derived, the shot is blocked (fail closed), except icosahedron face-crossing pairs which use a BFS fallback.
- Return fire uses the same range + LOS rules (planning parity).
- **Air-strike AA:** tactical infantry may counter-fire when an air strike targets their hex, because infantry has a positive tactical ranged baseline.
- Legal targets include enemy-occupied cells anywhere in the footprint, including a margin cell, **and** strikeable infrastructure (urban, airport, seaport, or active non-rubble road/rail) on the enclosing hex's own tactical cells. A margin city or road still slows movement and still gives cover. It is not a legal infrastructure target, and a shot there does not change a strategic hex. A fortified margin cell is never a target and never soaks.
- A fortified core cell absorbs one hit aimed at the controller's sub-units on that cell, for ranged fire and for an air strike against units (`createTacticalFortificationHooks`). The sub-unit stays and `is_fortified` is cleared. The next hit is not absorbed. An attacker's sub-unit is never absorbed. Melee does not soak: two players cannot stand on the cell, so `runMeleePhase` is not given those hooks. Fire at the cell as infrastructure removes the fortification and leaves the city, airport, or seaport. Each absorbed hit is listed in that beat's report.

Ranged attacks use the same A&A-style dice as strategic combat. Casualty assignment follows the standard fixed priority. With the origin bonus or the terrain bonus on, a unit on a cell in the area where it was built, or on a cell whose terrain kind matches its birth terrain, adds 2 (Default) or 4 (High) to its rolls there (§4.9, "Origin bonus and terrain bonus"). That area is its birth country on the global map and its origin area on a regional map. An Advanced unit adds its tech bonus on top (§4.9, "Tech bonus").

**Terrain cover in battles:** a shot at units on a forest, mountain, wetlands, urban, or rubble cell takes that cell's cover (§4.9, "Terrain cover"). The attacker-cell range cap above and the target-cell cover are separate rules and can both apply to one shot. Cover never applies to ranged fire at infrastructure. Infantry firing at an urban cell drops from 3 to the floor of 2.

**Tactical ranged target selection:** When standing-order or draft ranged rows are expanded from strategic parent units to tactical sub-units, targets must resolve to **enemy-occupied (or strikeable-infra) res4 cells** that pass tactical range and mountain LOS — not the res1-centroid footprint anchor. Sanitization re-targets invalid opponent draft rows to the closest legal enemy cell before dropping them. Naval may bombard adjacent land sub-units when range and LOS allow.

### 12.6 Tactical turn structure

The tactical game uses **WEGO** simultaneous resolution — the same model as the strategic game. Each beat:

1. **Planning:** Both sides issue movement, ranged, air strike, air drop, ferry, and sealift orders. The LLM is consulted at most once per beat under event-driven policy. An AI-only battle consults each of its two commanders at most once. `tacticalTurnNumber` increments each beat.
2. **Embark.**
3. **Air strike phase.**
4. **Air drops.** The air sub-unit stays on its cell. Every embarked infantry sub-unit lands on a land cell in the footprint, including an enemy cell. A cell fortified by the other side is illegal. A shot-down drop destroys all of that infantry, and none of it lands.
5. **Ranged phase.**
6. **Movement phase** (first-leg truncation as in §12.4). Head-on contact (§4.3) runs first, comparing each sub-unit's start cell with the cell its first leg stops on this beat, for both sides. The roll's seed also includes the battle id and the beat.
7. **Ferry** (tactical air ferry is only between intact airport cells of the enclosing hex, not a neighbor airport in the margin, and not the strategic 4-hex airport hop). If the destination is illegal and the origin airport is gone, the air unit and infantry embarked on it are destroyed; if the origin is still intact, it stays. Infantry aboard a completed hop moves with the air unit and stays aboard.
8. **Cargo sync.**
9. **Melee phase.** An air sub-unit on a contested cell takes part. Infantry embarked on an air sub-unit does not. If the melee removes that air sub-unit, the infantry is removed with it (§9.4).
10. Casualties removed. Next beat, or battle end.

There is no production step in a beat.

An AI-only beat uses that same order (`applyAiOnlyTacticalBeat`). The opposing seat embarks before air. The lead seat moves, embarks, and ferries in the human seat's place. Each order is applied as that seat's own id.

### 12.7 Visibility

**Visibility in tactical battles is universal.** All sub-units on both sides are visible at all times regardless of terrain. There is no fog of war at the tactical level. The match's strategic fog setting does not change this.

### 12.8 Ending the tactical battle

A tactical battle ends in one of these ways:

1. **Annihilation:** One side has zero remaining sub-units. The UI shows an annihilation result. Remaining strategic parents on the winning side are not run through the less-than-half pass (the bail-out eliminator skips when one side is already gone).
2. **Human voluntary exit:** The player clicks Exit Battle in the battle header. Remaining sub-units on **both** sides are mapped back using the **strict less-than-half** rule in §12.9. There is **no** extra dice-with-modifiers fight on exit. The LLM has no separate bail-out action.
3. **Failed start:** If placement cannot put at least one sub-unit on each side, the battle never begins.
4. **Quiet beats:** In an AI-only battle, a `quietBeatStreak` of `QUIET_BEATS_TO_END` (3) ends the battle. A beat is quiet when no attack shot was rolled (a ranged shot or an air strike, not return fire or counter-fire), no anti-air die was rolled (so a drop that is fired on is not quiet), no melee was rolled, and no sub-unit moved closer to the enemy (`isQuietBeat` and `anySubUnitMovedCloser` in `src/shared/tacticalQuietBeat.ts`). A sub-unit moved closer when it changed cell and its distance to the nearest enemy sub-unit after the beat is smaller than before it. The count is taken after the phases run. A beat that is not quiet resets the streak to 0. A missing streak loads as 0. Both sides map back with the §12.9 rule.
5. **Commander exit:** In an AI-only battle, the battle ends on any beat when both commanders set `exitBattle`. One flag does not end it. Orders on that beat still resolve. Both sides map back with the §12.9 rule. The header Exit Battle control is a separate path: `endTacticalBattleSessionForTwoPartyVoluntaryExit`. It does not set `aiOnlyEndReason`.
6. **Beat limit:** In an AI-only battle, the battle ends after the beat that completes the match's limit (`ai_only_beat_limit`, `aiOnlyBeatLimitReached`). The check uses the beat number before the increment, so a limit of N ends on the beat that stores N+1, after that beat's orders resolve. Unlimited never ends a battle this way. A save with no row reads as Unlimited (`aiOnlyBeatLimitFromStored`). A new match stores the chosen limit, and omitting that field stores 30 (`aiOnlyBeatLimitForRequest`). Both sides map back with the §12.9 rule.

`applyAiOnlyTacticalBeat` checks these in order after the beat resolves: a wiped side, then the quiet streak, then the flags, then the beat limit. One party remaining is elimination. Both gone is mutual. A wipe wins even when both flags are also set. Elimination and mutual do not run the §12.9 pass. The session stays up until the result is left, so the snapshot still carries `aiOnlyEndReason`.

### 12.9 Mapping sub-units back to strategic units

After a **human voluntary exit**, and after an AI-only leave that still has a sub-unit on both the lead seat and the other seat, each strategic parent is destroyed when `survivors * 2 < baseline`, where baseline is the count placed at battle start (or the theoretical multiplication count on legacy snapshots). **Exact half survives.** Fewer than half is destroyed. The two-party pass is `endTacticalBattleSessionForTwoPartyVoluntaryExit`. It covers the header control, the quiet ending, the commander-exit ending, and the beat-limit ending. It skips when either party already has no sub-unit.

Strategic units remain binary — alive or dead. There are no partial-strength units.

On annihilation, the empty side's parents are already gone with their last sub-units; the surviving side's parents remain.

### 12.10 LLM play at the tactical level

When the AI plays a tactical battle, the LLM receives a tactical briefing: full visibility, res4 operational map, unit status, Best Options for this beat, and the same WEGO order envelope minus strategic-only tails (no `assign_order`, production, or memory writes). In an AI-only battle with the talk stage on, the briefing also shows each commander its own agreements with the other side, which it cannot change in battle, and from the second beat the game's count of last beat's attack shots and melee (`buildBattleTruceText`). The count leaves out return fire and anti-air, and the prompt says so. In a match that offers no agreement kind, the briefing keeps the count and shows no agreement (`sideAgreementsShownInBattle`). Standing orders do not move sub-units. Each commander in an AI-only battle is consulted at most once per beat, the lead seat first, then the other. A reply that sets `exitBattle` and carries no orders stays stored (`tacticalDraftAlreadyDecided`). Once `aiOnlyEndReason` is set, no further consult starts for that battle. See [ai-commander-prompts/tactical-prompt.md](ai-commander-prompts/tactical-prompt.md).

---

## 13. Display (animation)

### 13.1 Strategic resolution animation

During the resolution phase, the client animates so that combat and death overlays stay on the correct units. Each stage lasts `RESOLUTION_STAGE_MS` (1.5 s). While observing, with Sight cues and fog of war both on, a sight-cue stage plays before missile flights. It draws a line from each active AI seat's units to the hexes holding another owner's units that those units could see when the seat planned, using the vision radii in §6 (`VISION_RANGE_BY_UNIT_TYPE`). It is display only and changes no outcome (`buildSightCuesForReady` in `src/main/sightCues/sightCueReadyStage.ts`). A unit whose head-on move was cancelled (§4.3) does not glide. Until the Movement stage, every unit that moves this turn is drawn on the hex it left (`unitsAtPlaybackOrigins`). An air unit flying a strike or drop is drawn by that flight instead. The same placement is used after a melee-intercept choice and in a battle.

1. **Missile flights** — A launched missile draws a continuous line to the target and is not drawn flying home. The missile is already gone. Infrastructure losses and based air destroyed by the launch are shown with the strike, before air-strike flights.
2. **Air strike indicators** — Highlight at hexes where air strikes occurred. Strike and drop flights draw those air units. Every other mover is still on the hex it left.
3. **Air strike casualties** — Red X at casualty hexes; infrastructure destruction indicators.
4. **Ranged lightning** — Yellow lightning at ranged combat hexes. Movers are still on the hex they left, except an air unit whose strike or drop flight is drawing it. Shot lines may be drawn from attacker to target.
5. **Ranged casualties** — Red X at ranged removal hexes.
6. **Movement** — Every unit that is still alive and whose move was kept glides from the hex it left to its destination, along the path resolution recorded (`buildReadyPlaybackMoves`). That includes a ground or naval march, an air ferry along the airports it flew, infantry carried by that ferry, and infantry or armor carried by a moving ship. A unit removed before movement does not move. A ferry that failed does not glide. The player's queued ferry line keeps its arrowhead until this stage ends (`ferriesHeldUntilMovementEnds`), then it is removed. A battle does not hold that ferry line.
7. **Melee lightning** — Yellow lightning at melee hexes, including a siege hex that holds only one side (§4.6). A unit that reached its destination is drawn there. A unit removed on its origin is still on that hex.
8. **Melee casualties** — Red X at melee removal hexes. Air units destroyed by base capture show destruction at their airport hex.

Air strike overlays complete before ranged overlays begin. Ranged overlays never "chase" moved units; melee overlays appear only after movement is complete.

A unit removed during the air-strike stage, including by anti-air or infrastructure counter-fire, stays through that stage's red X and is not drawn again, including on the flight home. A unit removed by ranged fire, including return fire, stays through the ranged red X and is not drawn from movement onward. A melee victim stays through the melee red X. It is drawn moving only when it dies on the march destination, and a death on the origin does not glide. An unknown casualty hex shows the unknown-battle marker and does not gain the removed unit's icon. A survivor on that hex stays.

Dice chips listing every die rolled in the air strike, ranged, and melee phases sit on top of every other playback layer. Each phase's chips appear with its lightning and stay up for twice the time from that lightning through its casualties, which can run past the other stages. They are not drawn on hexes that were outside the player's vision both before and after the turn. See [resolution-playback.md](ux/resolution-playback.md).

### 13.2 Tactical battle animation

Tactical battle animation follows the same removal rule and the same pre-movement placement as §13.1. A sub-unit that moves stays on its start cell until movement, except an air sub-unit flying a strike or drop. A battle has no unknown casualty hexes. Movement uses interpolation between that battle's tactical hexes. Ranged fire shows directional indicators. Casualties use the same red X overlay. The same dice chips sit on top of every other playback layer, for twice the time from lightning through casualties, on the battle's tactical cells.

The tactical battle UI displays the battlefield from the opening of §12, with each cell's own terrain, road and rail overlays, and sub-unit markers. Airport and seaport marks are the enclosing hex's own cells. Exit Battle, in the battle header, triggers voluntary-exit mapping (§12.8).

---

## 14. Win conditions (live scenario)

The shipped scenario id is `region_vs_region`. Details: [region-vs-region.md](region-vs-region.md). After combat, production, and control updates, `decideEndOfTurnOutcome` in `src/main/gameActions/endOfTurnOutcomeRules.ts` knocks out every active seat that meets any of these, and stores every reason that holds:

1. **Home control.** Other seats and Neutral together hold at least 80% on the global map (`GLOBAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE`) or 90% on a regional map (`REGIONAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE`) of this seat's home's original urban cells (`controlWinMinUrbanShare` on the loaded map). A home hex held by another seat or by Neutral is lost, and a hex with no controller counts for no one. Bombing does not lower the target. A home with no original urban cells, or a match whose classification cache is not loaded, uses the every-hex fallback: the seat is out only when every home hex is lost. A fortified hex still counts for its current controller until `fortifiedCount` is 0 (§4.6). The seat holding the most of the home is credited as `outBy`; Neutral is never credited.
2. **No city hexes.** The seat controls no strategic hex whose current `urbanHexCount` is greater than zero.
3. **Home cities destroyed.** The current urban sum of the seat's own home is zero.

Seats knocked out on the same turn share one place: one more than the number of seats still active after those knockouts. When one seat remains, that seat wins (`last_side_standing`). When the knockouts would leave no active seat, none of them are recorded. Those seats are ranked by city hexes (`rankSeatsByCityHexes`). Ties share a place, and several seats in first place leave no single winner. The match ends on both the global and the regional map. The reason is `mutual_elimination`, or `turn_limit` when this turn is also the stored turn limit.

The player picks the rule on either map. Deathmatch stores `last_side_standing` and a null limit (`victorySettingsForRequest`). It ends when one side remains, not at a turn count. Most city hexes at turn limit stores `most_city_hexes_at_turn_limit` and 20, 30, 40, 50, or 100 turns (`TURN_LIMIT_OPTIONS`), default 50 (`DEFAULT_TURN_LIMIT`), and ends at that limit even when seats remain. The seats still active are ranked by city hexes. Two-sided matches use these same rules.

A side with no remaining strategic units has not lost by that fact alone. The match continues, and that side can still build, until a knockout or the turn limit. Both home-region outlines stay visible on the map regardless of fog.

### 14.1 Knockout and Neutral

`applyKnockout` in `src/main/gameActions/knockoutConsequences.ts` runs for each seat knocked out on the turn, after the outcome is recorded. That seat's land becomes Neutral and its build queues and progress are cleared. Its treasury and its hire orders are deleted. Its units become Neutral and keep their ids, and `is_mercenary` is cleared, so a mercenary becomes an ordinary Neutral unit. A missile receives `hold_fire` through `insertMissileHoldOrder` and does not launch. Every other unit receives a `defend` standing order on its current hex, so a garrison holds and fires. A ship that is still loaded keeps that `defend` only until the next turn's landing check. The seat's standing orders, memory, callbacks, pending orders, consultation combat and loss rows, and fog intel are deleted. Its sea operations, operation offer, and operation event entry are cleared. Neutral does not build, and a Neutral-controlled hex accrues no production.

On later turns, Neutral garrisons hold and fire from those `defend` orders. A loaded ship that is already on a landing hex unloads there: the cargo assignment is removed, and the ship and the cargo each receive `defend` on that hex. A landing hex is one where `canManualDebarkAtHex` is true for Neutral (native coastal, wetlands, a land seaport, or a water seaport Neutral controls). Otherwise the ship marches toward the nearest reachable empty landing hex, or toward an occupied one when no empty landing has a route, with `engageEnRoute`. A ship with no route is deleted with its cargo. Neutral infantry and armor take every empty hex they enter, including a hex they only pass through, except a hex that still has a fortification. A Neutral ship does not take a hex by sailing. Fortifications that were on a knocked-out seat's hex stay, and Neutral is then their owner.
