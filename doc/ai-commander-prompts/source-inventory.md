# Source inventory and discrepancy log

Catalog of what the AI commander prompt **currently emits**, what the engine **currently provides**, and where they still disagree. This is not a backlog. Requirements for *game* rules live in the engine; wording lives in the builders cited below.

Every row cites a symbol or file so a later reader can re-verify. Paths are repo-relative from the workspace root.

## 1. Authority reminder

1. **Live engine behavior is first authority** for facts, stats, ranges, caps, phase order, and legality.
2. **Builders under `src/main/openRouter/` are first authority for wording.** This file describes those emissions.
3. [`example-strategic-prompt.md`](example-strategic-prompt.md) is a reading copy of one strategic consultation. `debug-last-strategic-prompt-N.txt` and `debug-last-user-prompt-N.txt` are runtime captures of emitted shape. N is `aiIndexForSeatId` of the seat being consulted. Opponent 1 writes `debug-last-strategic-prompt-1.txt`. None of these is a contract.
4. [`example-tactical-prompt.md`](example-tactical-prompt.md) is a reading copy of one tactical system message. Its situation message is not in the logs. Tactical catalogs below are derived from code. `debug-last-tactical-prompt-N.txt` **is not used as a source** for those catalogs.
5. [`example-strategic-response.md`](example-strategic-response.md) is a reading copy of one strategic completion. `debug-last-openrouter-response-body-N.txt` is the runtime capture for opponent N. Neither is a contract.
6. [`doc/devleopment-plan-v3.4.md`](../devleopment-plan-v3.4.md) is historical architecture and is not prompt authority.

## 2. Strategic section catalog

Assembled by `buildConsultPromptParts` in `src/main/openRouter/consultPromptParts.ts`. `buildSystemPromptForTools` joins the system message and the situation message. The briefing body is produced by `formatBriefing` in `src/main/briefingFormatter.ts` and passed in as `briefingOverride`.

Rules subsections come from `buildRulesSections` in `src/main/openRouter/promptSpec/gameRuleText.ts`. Turn-invariant briefing rules come from `buildBriefingGuideSection` in `promptSpec/briefingGuideText.ts`. Distance caveat lines come from `briefingDistanceCaveatLines` in `src/main/briefing/briefingDistanceCaveat.ts`. Weather and terrain cover are `buildWeatherRule` and `buildTerrainCoverRule` in `src/main/openRouter/promptSpec/gameRuleEnvironmentText.ts`. The production submit clause is `buildProductionSubmitClause` in `src/main/openRouter/promptSpec/productionSubmitText.ts`.

Coaching bullets come from `buildCoachingBullets` → `buildStrategicCoachingBullets`. The Campaign rules are `buildCampaignRuleBlock` in `src/main/openRouter/promptSpec/campaignRuleText.ts`. The Operations rules are `buildOperationRuleBlock` in `src/main/openRouter/promptSpec/operationRuleText.ts`. The Postures rules are `buildPostureRuleBlock` in `src/main/openRouter/promptSpec/postureRuleText.ts`. Posture is `buildPostureSection` in `src/main/openRouter/briefingSectionsPosture.ts`, with its Ships and Fit lines from `buildPostureFitReport` in `src/main/openRouter/postureFit.ts`. Active Operations is `buildOperationsSection` in `src/main/openRouter/briefingSectionsOperations.ts`. Which units an operation holds is `operationForceIds` in `src/main/operations/operationForce.ts`. The orderless-mission count is `orderlessMissionCount` in `src/main/briefing/briefingOrderlessMission.ts`.

The stored objective and the consult plan are `campaignRules.ts`, `campaignObjectiveResolution.ts`, and `campaignObjectiveFlow.ts`, with target and staging choice in `campaignTargetSelection.ts` and sea routes in `campaignSeaFlow.ts` and `campaignSeaRules.ts`. Envelope text comes from `buildFinalJsonContractInstruction` / `getFinalJsonOrdersExampleBlock`. Build gates for naval and missiles before the seat owns them are `seatBuildCapabilities`. Production priority lines are `buildProductionPriorityLines`. The raise attention line is `formatMercenaryRaiseAttention`. The treasury forecast, run-out bullet, and hoard bullet are in `src/main/openRouter/treasuryForecast.ts`. Neighbor counts shared by assessment and the raise table are `countNeighborTerrain`.

### 2.1 System message opening

The system message holds the role, the scenario rules, `# Rules`, the reading guide, the tools, `# Orders Guidance`, and the envelope. The clock and the tool-budget warning are in the situation message. The scouting bullet is strategic orders guidance.

| Content | Builder | Include condition | Empty-state |
| --- | --- | --- | --- |
| `You command {home region} in a WEGO (simultaneous movement) hex wargame with {N} sides. Every other side is your enemy, and so are neutral garrisons.` | identity sentence | always, system message | `{N}` is the roster length, or 2 when the roster is absent. The clock is not in this sentence |
| Win-condition reminder | `buildWinConditionReminderClause` (`scenarioGoals.ts`) | `coordinateContext.mode !== 'tactical'` | generic sentence when `scenarioId` is not `region_vs_region` and no victory rule is set. A known rule uses the last-side sentence, the mutual-wipe sentence, and, for a turn limit, the turn-limit sentence |
| Scouting bullet | `SCOUTING_BULLET` in `buildStrategicCoachingSections` | strategic, always, under `## Using the Briefing` | n/a |
| Tool-limit warning | `buildToolBudgetExceededWarning` | situation message, when `getAndClearAiToolLimitExceededLastTurn()` is true and planning or standing-order tools are enabled | omitted. Called once, from the situation builder |
| Coordinate preamble (two paragraphs) | `buildLatLngPreamble` (`promptText.ts`) | always (strategic) | n/a |
| `# Rules` | `buildRulesSections` | always; empty subsections omitted. Production when strategic and production is on. Rule Lookup when `rules` is enabled | n/a |
| Naval land-target routing hint | `NAVAL_PLAN_ROUTE_LAND_TARGET_HINT` | `hasNaval && planningEnabled` | omitted |
| Assessment / estimate hints | `combatTargetHint`, `combatAssessHint` | assessment or estimation on **and** no precomputed briefing | omitted when a briefing is attached |

`buildRulesSections` prints one subsection per topic from the clauses `combatRuleGatesForPrompt` (`promptSpec/gameRuleSituationGates.ts`) leaves on:

- dice + per-type stats from `buildCombatStatsLine` (`getAttack` / `getDefense` / `getRange`, with the die size and hit-number limits from `combatDice.ts`; missiles are left out of that stats line; a battle with a known roster names only the types present, and an unknown roster keeps the full line);
- `buildCasualtySortRule` (appends `MISSILE_CASUALTY_ORDER_SENTENCE` only when either side has a missile, or the roster is unknown);
- `buildOriginBonusRule` when `originBonusSettings` has a flag that applies in the mode (origin bonus on the strategic map, either flag in battle; the terrain-entry sentence only when the consulted side has armor, or naval born on wetlands, and when birth terrain cannot be read);
- `buildTechBonusRule` when the tech bonus is on;
- `buildWeatherRule` when the weather bonus is on, including a mild month or a mild battle (`tacticalWeatherApplies` and `strategicWeatherApplies` still record whether the turn is mild, and neither flag drops the rule);
- `buildTerrainCoverRule` always;
- `buildResolutionOrderRule` (strategic: embark, missile launches, air strikes, ranged fire, movement, cargo sync, ferry, melee; tactical omits missile launches and puts cargo sync after ferry);
- `Ranged uses pre-move positions.`;
- one-attack-per-unit plus `buildRangedReachRule` (the mountain line-of-sight sentence only when either side has armor or naval, or the roster is unknown) plus the tempo sentence;
- `buildMovementBudgetRule`;
- `buildDestinationOccupancyRule`;
- naval clause when `hasNavalUnits`, or on a strategic prompt when `canBuildNaval` from `seatBuildCapabilities`;
- `buildAirEmploymentRule` (`promptSpec/gameRuleAirText.ts`) when `hasAirUnits`;
- `buildMissileEmploymentRule` (`promptSpec/gameRuleMissileText.ts`) when the seat has a missile, or on a strategic prompt when `canBuildMissile` (a battle prints `Missile sub-units never move or fire.` only when a missile is present);
- `buildFortificationRule` when `includeFortificationRule` (a battle only when `hasFortifiedCells` is true; strategic when production tools are on, some hex has `fortifiedCount` above 0, or the infrastructure list is missing);
- `buildHoldFireRule` when `ordersEnabled`.

Present dice sentence: `Combat: d20 per shot — an attack hits on a roll at or below its attack value and a defensive melee roll hits at or below its defense value, after the changes below. Penalties and cover never lower an attack value below 2 before bonuses, and no value exceeds 17.`

Present stats: `infantry: 3 attack / 7 defense, melee only; armor: 10 attack / 7 defense, range 1; naval: 7 attack / 7 defense, range 2; air: 10 attack / 3 defense, range 3` (air omitted from the stats line when the roster has no air).

### 2.2 Briefing body (`formatBriefing`)

Emit order as coded. All headings quoted exactly (`promptSpec/sectionHeadings.ts` and `promptSpec/subsectionHeadings.ts`).

`formatBriefing` is in `src/main/briefingFormatter.ts`. It calls `buildStrategicNarrative` (`src/main/briefing/strategicNarrative.ts`), `buildUnitStatusTable` (`src/main/briefing/unitStatusTable.ts`), and `buildAttentionFlags` (`src/main/briefing/attentionFlags.ts`). The tactical briefing calls the last two, and shares the heading helpers in `src/main/briefing/briefingMarkdown.ts`.

| Heading | Builder | Include condition | Empty-state |
| --- | --- | --- | --- |
| `# Commander's Briefing` | `formatBriefing` | always when a briefing is supplied | n/a |
| (narrative, no heading) | `buildStrategicNarrative` | always | never empty; capped at 5 sentences. Own count 0 omits the scout clause and adds the still-in-match sentence. When standing orders are active, the critical count calls `needsAction` without the air-strike set |
| `## Unit Status and Threats` | `formatBriefing` | always | header plus `(No AI units)` |
| (distance caveats) | `briefingDistanceCaveatLines` (`briefingDistanceCaveat.ts`), printed by `buildBriefingGuideSection` as `## Distances and Intel Age` | strategic, briefing attached, and a line applies | omitted from the briefing body |
| (unit status table) | `buildUnitStatusTable` | always; a `Bonus` column follows `Hex` only when the assessments carry `originBonusHere` (origin bonus on) | header plus `(No AI units)` |
| `## Attention Flags` | `formatBriefing` | always | `None.` |
| `## Operational Map` | `buildStrategicOperationalMapSectionMarkdown` | `operational.trim().length > 0` | heading plus `(No units — map not rendered.)` when neither side has units. Otherwise one fenced block per connected patch of the window (`selectStrategicMapWindowCells`). An empty window draws the loaded set. A Shown line appears when the window is smaller than that set, and when `get_map` is enabled it also says to call `get_map` for cells outside the window |
| `### Best Options This Turn` | `formatBestOptionsThisTurnSubsection` | at least one aggregated row | heading and table omitted |
| `## Campaign Objective` | `buildCampaignObjectiveSection` (`briefingSectionsCampaign.ts`), then `shiftMarkdownHeadings` inside the briefing | a campaign plan exists | omitted |
| `## Posture` | `buildPostureSection` (`briefingSectionsPosture.ts`), prepended to the operations string, then `shiftMarkdownHeadings` inside the briefing | standing orders on and not a battle | omitted when orders are off or the consult is a battle. A missing row reads as `overland`. The Ships and Fit lines (`buildPostureFitReport` in `postureFit.ts`) print only in a `region_vs_region` match |
| `## Active Operations` | `buildOperationsSection` (`briefingSectionsOperations.ts`), then `shiftMarkdownHeadings` inside the briefing | standing orders on, not a battle, and the seat has a campaign plan, a stored operation, a candidate, or a refusal note from the previous turn | omitted when it has none of those. A campaign plan alone prints the section, and that bullet comes first. The other bullets are present only when an operation is stored. The note line is present only on the following turn |
| `## Operation Options` | `buildOperationOptionsSection` (`briefingSectionsOperations.ts`), fed by `operationCandidatesForSeat` with land included | standing orders on, not a battle, and the seat has a candidate | omitted. The section still prints when no operation is stored |
| `## Supplemental Hex Intelligence` | `buildSupplementalHexIntelligenceBlock` | `precomputed.hexAssessments.length > 0`; each bullet appends `; origin <id>` when the hex assessment carries an origin place id (origin bonus on) | omitted |
| `## Recent Turn Notes` | `buildRecentTurnNotesSection`, loss lines from `buildRecentTurnLossLines` | at least one of the previous 10 turns has a strategy, a loss, or units a tactical battle destroyed | omitted |
| `# Broadcasts` | `buildOrdersSideSections` (`talk/ordersSideSections.ts`), which calls `readPropagandaSectionText` (`talk/propagandaSection.ts`) and prints it directly before the messages block at the same heading level. The title is `SECTION_TITLE_BROADCASTS` (`promptSpec/sideSectionHeadings.ts`). The rows come from `commander_propaganda` (`listRecentCommanderPropaganda`), at most `PROPAGANDA_PROMPT_LINES` for each seat. A battle shows only the battle opponent, through `battleOpponentSeatId` (`talk/battleOpponentSeat.ts`) | any AI commander has a stored broadcast, whether AI-to-AI messages are on or off | omitted |
| `# Side Records` | `buildOrdersMessagesBlock` through its private `buildSideRecordsBlock`; the title is `SECTION_TITLE_SIDE_RECORDS` (`promptSpec/sideSectionHeadings.ts`). Records come from `readSideCombatRecords`, and the automatic-fire text from `readHoldAutomaticFireAgainstText` | nobody can exchange messages (`readSideMessageMode` is `off`) and a record or an automatic-fire list exists | omitted |
| `# Messages` | `buildOrdersMessagesBlock` (`talk/ordersMessagesBlock.ts`); a stance line shows the commander's own trust and threat (`formatStanceScores`). Shifted to H2 when a briefing is attached. Contact lines are `readPactContactLines` (`sideAgreements/pactContactLines.ts`), on the world map with agreements enabled. Battle truce text is `buildBattleTruceText` (`talk/battleTruceText.ts`), in a battle between two AI commanders, with no agreement part when the match offers no agreement kind. The automatic-fire text is `buildHoldAutomaticFireAgainstText` (`talk/holdAutomaticFireAgainstText.ts`), read by `readHoldAutomaticFireAgainstText` | a visible message, a stored stance, or a combat record (`readSideCombatRecords`), an agreement, a contact line, battle truce text, or a stored automatic-fire list for this commander | omitted |
| `## Production Status` | `buildProductionBriefingBlock`, then `shiftMarkdownHeadings` inside the briefing. `Production Priorities` is `buildProductionPriorityLines` | `flags.productionEnabled` | omitted |
| `# Mercenaries` | `buildMercenariesBriefingBlock` | strategic, `mercenaryEconomy` present, and production on or the seat has a mercenary | omitted. Production off uses `buildMercenaryUpkeepRule` and skips hire tables. Production on, 0 credits, no mercenary, no rehire, and no raise row is `Treasury: 0 credits. No one to rehire.` Otherwise the treasury line is followed by a forecast paragraph (`formatTreasuryForecastSentence`) when upkeep or queued credits are above 0, or when production is on and `isTreasuryDeep` holds, then the funds warning paragraph. With production on and a deep treasury, the paragraph ends with a sentence saying the credits are more than needed. Under production, Firing Risk (`buildMercenaryFiringRiskBlock`, `briefingSectionsMercenaryFiring.ts`; reads `mercenaryFireRisk.ts`) follows Your Mercenaries when it applies. At Ready, `gatherCommanderOrdersForReady` clears standing orders and drops orders for units the seat no longer owns, read through `seatUnitOwnership.ts`. |
| `## Controlled Hex Queues` | same | `queues.length > 0` | `No currently controlled hexes with editable production queues.` |
| `## Your Strategic Memory` | `getInjectionText` (`memory.ts`), then `shiftMarkdownHeadings` inside the briefing | `flags.memoryEnabled` | omitted |
| `## Persistent (Active Strategic Context)` | same | whenever the memory block is present | one row of `—` |
| `## Reminders Triggered This Turn` | same | whenever the memory block is present | one row of `—` |
| `## Standing Order Status` | `getInjectionText` (`standingOrdersInjectionText.ts`), then `shiftMarkdownHeadings` inside the briefing | `flags.ordersEnabled`; returns `''` in tactical | omitted |
| `## Units Without Standing Orders` | same | whenever the standing-order block is present | one row of `—` |
| `## Active Callbacks` | `buildActiveCallbacksSection` | always | one row: `—` and `None.` |

Table columns as coded:

- Unit status: `Unit ID` | `Type` | `Hex` | `Nearest enemy + distance` | `Threat severity` | `Action needed`. **No row cap.**
- Best Options: `Unit IDs` | `Action` | `Target Hexes` | `Target Units` | `Target Infrastructure` | `Odds`. At most 5 target hexes per unit; each distinct action on a hex is then its own row, in the order air strike, air drop, ranged, advance, approach, ferry, move/melee. An `advance` row is a one-step move toward the campaign hex. Identical action, hex, and target rows merge.

  An `air drop` row is added for an air unit that has infantry aboard, or an unembarked friendly infantry unit on its hex. The lead side of an AI-only battle lists a drop only when the infantry is already aboard, because that side embarks after the drop. Strategic targets are other land hexes within strike range of that unit's intact airport, and only when the airport hex is not a neutral border: an enemy unit is on the hex, or it has urban cells and the controller is not the air unit's owner. In a battle the targets are footprint cells that hold an enemy sub-unit, or urban cells whose enclosing hex is not controlled by the air unit's owner. The air unit's own cell, a cell another owner fortified, rubble, a cell outside the footprint, and a cell that blocks infantry are not listed, and the drop does not require an airport cell.

  `Target Infrastructure` is the hex feature text. `|` is written as a space. On an `air strike` row, text from `; strike:` onward is then omitted; a cell with no `; strike:` suffix is otherwise unchanged. An empty cell is `—`. An approach row's Target Units cell lists at most `APPROACH_TARGET_UNITS_LISTED` (3) nearest enemy ids. When more enemies share that distance, the cell ends with ` +N more`. `Odds` is `Kill: N%, Hurt: N%, Loss: N%` for a ranged or move/melee row, from `probabilityDefenderEliminated`, `probabilityAtLeastOneHit`, and `probabilityAttackerLosesUnit`. An air strike, approach, ferry, uncontested, or failed estimate is an em dash, and so is an air drop.
- Controlled Hex Queues: `Hex` | `Urban Hexes` | `Fortified` | `Exposed` | `Airports` | `Seaports` | `Available Unit Types` | `Current Queue` | `Building`. `Exposed` is `yes` when `listExposedCityHexes` in `productionExposure.ts` includes the hex: a visible or remembered enemy unit is within `PRODUCTION_EXPOSED_RADIUS` (4) hexes. Otherwise it is `no`. `Building` is `paused` when `buildPaused` is true or the row has any pause reason, otherwise `yes`. Top 10 plus any further hex with queued entries. Available Unit Types lists unit types that can still be queued, then fortification and credits when the hex can queue them. When every listed unit type is at cap, those types stay and the cell appends `(all unit types at cap)` (`ALL_AVAILABLE_TYPES_AT_CAP_NOTE`). Fortification and credits are not part of that cap test.
- Memory persistent: `Key` | `Updated Turn` | `Content`. Reminders: `Key` | `Tier` | `Recurring` | `Content`.
- Standing Order Status: `Unit ID` | `Unit Type` | `Order Type` | `Destination / Target` | `Status` | `Next Move` | `Turns Remaining` | `Attention`. `Next Move` is the step about to be taken. Before the briefing is built, a step the unit has already entered is replaced by the following stored step when turns remain. A step not yet entered is left as stored. March, pursue, defend, and patrol store that route when they queue a step.
- Units Without Standing Orders: `Unit ID` | `Unit Type` | `Suggested Destination`.
- Campaign Orders, when a plan exists: `Unit ID` | `Unit Type` | `Current Order` | `Campaign Order`. Built by `buildCampaignOrderRows`. A row appears only when the stored order differs, or when a home defender's stored march goes to the target or staging hex; that row names `defend` on the defender's hex.
- Active Callbacks: `Event` | `Details` (parameters, not just the event name). A stored H3 index that is not in the active registry is written `specified territory`. A value that is already a two-character code is left as written.

Attention Flags is a bullet list: rank-sorted, capped at 5. The armed-units sentence is `armedUnitsBulletText` in `src/main/briefing/briefingArmedUnits.ts`. The armed-units bullet names at most 12 ids plus overflow (`ATTENTION_ARMED_UNITS_LISTED` in `src/main/briefing/attentionFlags.ts`).

On the strategic map it includes every non-infantry unit with an in-range attack, including same-hex contact, and leaves infantry off. A Best Options air-strike row counts, including a strike whose target is infrastructure and including an air unit that already has a standing defend order. Same-hex armor and naval are told not to order a ranged_attack, that they are already in contact, and that melee resolves if they stay. The shot clause tells the model to copy a Best Options ranged row for each and not invent a target, and names a ranged or air-strike row when an air shooter is listed. In a battle it includes only a ranged attack or an air strike already expressed as `canAttackThisTurn`.

On the strategic map a production bullet may follow those unit bullets. It does not count against the five-bullet cap, and it replaces `None.` when it is the only bullet. `findIdleProductionHexes` supplies the hexes. `formatProductionAttentionBullet` groups them by queue state and buildable types and names at most `PRODUCTION_ATTENTION_LISTED_HEXES` (60). Past that it counts the rest and asks for a `set_build_queue` row only for the listed hexes. `formatPausedProductionPointer` may add one more line that names the Paused Queues heading and does not name hexes. `formatPausedQueuesSection` writes that subsection's paragraphs under Production Status. A battle has no production bullet.

On a strategic prompt, `additionalAttention` may add a missile bullet from `formatMissileLaunchAttention` then a mercenary bullet from `formatMercenaryRaiseAttention` (left out while the run-out bullet shows), then at most one treasury bullet from `treasuryAttention`, after the campaign bullet. A battle leaves that list empty.

Production status keeps the unit counts and the at-maximum line. Cost, caps, income, buildability, and spawn timing are `buildProductionRulesParagraphs` under `## Production`.

### 2.3 Sections after the briefing body

| Heading | Builder | Include condition | Empty-state |
| --- | --- | --- | --- |
| `# Scenario Objective (Required)` | `buildScenarioObjectiveRulesBlock`, system message | `state.scenarioId === 'region_vs_region'` and not tactical | omitted |
| `# Scenario Progress` | `buildScenarioProgressLines` over `knockoutStatusForSeat` (`knockoutStatus.ts`), plus explored and controlled counts, situation message. It ends with the Standings subsection from `buildCityHexStandingsBody` (`cityHexStandingsText.ts`) | same scenario | omitted |
| `# Strategic Context` | `buildContextCoaching` | always (strategic) | n/a. Explored, controlled, and home-region bullets are in the situation message |
| `# Air Operations Status` | `buildAirOperationsBriefingBlock` | opponent has at least one air unit | **section omitted** (empty string, no dash row) |
| `# Missile Forces` | `buildMissileForcesBriefingBlock` | strategic, and the opponent has at least one missile | **section omitted** in a battle and when the roster has no missile |
| `# Naval Transport Status` | `buildSealiftBriefingBlock` | opponent has at least one naval unit | **section omitted** |
| `# Available Tools` | `toolsSection` + `buildAvailableToolsIntro` + numbered `promptLine`s + `buildToolUsageGuidance` | always | heading plus `No tools available.` |
| `Enemy units (currently observed): …` | `buildEnemyUnitsPromptLine` | always | groups by side in seat order, then Neutral. Empty-roster phrasing from the same helper |
| Final JSON contract | `buildFinalJsonContractInstruction`; `buildHoldAutomaticFireAgainstParagraph` writes the `holdAutomaticFireAgainst` paragraph | always | n/a |
| Final JSON example | `getFinalJsonOrdersExampleBlock` | always | n/a |

When a strategic briefing is present, planning or assessment tools are on, and standing-order tools are on, the intro says that status is already in the briefing and limits `query_orders` to a rare detail. Memory and production, when those tools are on, are named in the following selective-tools sentence.

`# Strategic Context` contents, in order: goals (six lines when `includeScenarioWinPaths`, otherwise four), the strategy list, `Your tools are:` when `buildStrategicToolsBlock` keeps a line, `buildStrategicDoctrineBlock`, then the message rules (`sideMessageRuleBlock`, with the three agreement bullets when `sideAgreementsEnabled('strategic')` is true, and the empty string while nobody can exchange messages, with `onePartner` set when AI-to-AI messages are off and a player is in the match). While `offeredPactKinds()` is not empty, the Campaign block (`buildCampaignRuleBlock`) and the Operations block (`buildOperationRuleBlock`) say the engine leaves active partners of those kinds alone. When the campaign gate is on, `## Campaign` follows the message rules. When standing orders are on and the consult is not a battle, `## Operations` follows that block, or the message rules when the campaign block is absent, and `## Postures` follows Operations. `Explored:` land-hex progress, `Controlled:` land-hex progress, and `regionHomeProgressAndHexBullets` are in the situation message after the scenario objective. There is **no** unconditional enemy-intent opening sentence.

Air Operations columns (strategic): `Unit ID` | `Base Hex` | `Aboard` | `Base Intact` | `Base Controlled` | `Enemy Unit Targets` | `Strikeable Urban` | `Strikeable Airports` | `Strikeable Seaports` | `Ferry Destinations`. In a battle the columns are `Unit ID` | `Hex` | `Aboard` | `Enemy Unit Targets`. `Aboard` lists every infantry id aboard, sorted and joined with `, `, or `none`. Missile Forces, when present, starts with `missileForcesRulesLine`, then `| Unit ID | Hex |`, then either the target intro and `| Target | Owner | City Cells | Airports | Seaports | Enemy Air Based | In Range Of |` (at most `MISSILE_BRIEFING_TARGET_LIMIT`, 8) or `NO_MISSILE_TARGETS_LINE`. Naval Transport columns: `Unit ID` | `Hex` | `Your control` | `Seaport Here` | `Aboard` | `Capacity Used` | `Nearest Embark Hex`. Embark prose states coastal or a land seaport with water or coast next to it (control not required), or a water seaport the opponent controls.

When a briefing override is present, `buildSystemPromptForTools` still computes memory, standing-order, and production injection but does not emit them in the shell; the same text is inside `formatBriefing`. Two call sites, one output. See `DUP_INJECTION`.

`### Unit Roster` exists in neither code nor dumps. It must not be reintroduced.

### 2.4 Tool lines and orders guidance

After the numbered tool lines, `buildToolUsageGuidance` emits mechanic bullets only (briefing-already-contains, tool-call batching, memory tiers, production query/set) under `## How to Use These Tools Effectively`. `buildOrdersGuidanceSection` then prints `# Orders Guidance` from `buildCoachingSections`. Membership is gated by `CoachingGates`. The scouting bullet is always in the strategic Using the Briefing section. Tempo wording tells the model to copy listed Best Options rows and not invent a target, and does **not** contain `damage given up for free`.

## 3. Tactical section catalog

Derived from `formatTacticalBriefing`, `tacticalBriefingAssessments.ts`, the tactical branches of `buildSystemPromptForTools`, `gameRuleText.ts`, `coachingTextTactical.ts`, and `envelopeContract.ts`.

### 3.1 Tactical briefing body

| Heading | Builder | Include condition | Empty-state |
| --- | --- | --- | --- |
| `# Commander's Briefing` | `formatTacticalBriefing` | always when the map block is non-empty | caller treats a blank map as briefing-absent |
| (narrative) | `buildTacticalBriefingNarrative` | always | opens with beat number, own sub-unit count, human sub-unit count, full visibility |
| `## Unit Status and Threats` | `buildUnitStatusTable(..., false)` | always; a `Bonus` column follows `Hex` when either origin bonus flag is on | `(No AI units)` |
| `## Attention Flags` | `buildAttentionFlags(..., 'tactical', false)` | always | `None.` |
| `## Operational Map` | `buildTacticalOperationalMapSectionMarkdown` | always when briefing is built | `_No tactical cells — map not rendered._` |
| `### Best Options This Turn` | same as strategic | at least one aggregated row | omitted |
| `## Recent Beat Notes` | `buildRecentTurnNotesSection` with `scope: 'tactical'` and `SECTION_TITLE_RECENT_BEAT_NOTES`, loss lines from `buildRecentTurnLossLines` | at least one of the previous 10 periods has a strategy or a loss (`RECENT_TURN_NOTES_LIMIT`) | omitted |
| `# Broadcasts` | `buildOrdersSideSections`, as on the strategic prompt, with only the battle opponent as a rival | any AI commander has a stored broadcast | omitted |
| `# Messages` | `buildOrdersMessagesBlock`; `buildBattleTruceText` adds the battle truce text while the talk stage is on, with the agreement part only while `sideAgreementsShownInBattle()` is true; `buildHoldAutomaticFireAgainstText` adds the automatic-fire text when the list is not empty | a visible message, a stored stance, or a combat record (`readSideCombatRecords`), battle truce text, or a stored automatic-fire list for this commander | omitted |
| `## Active Callbacks` | `buildActiveCallbacksSection` | always | same empty row as strategic |

Tactical unit status uses the same six columns and has **no** standing-order column. Best Options actions in battle: `air strike`, `air drop`, `ranged`, `approach`, `ferry`, `move/melee`.

### 3.2 Tactical system-prompt shell

| Surface | Tactical value |
| --- | --- |
| Turn header | Situation message, under `# Current Situation`: `Strategic turn: {turnNumber}, date: {currentDateLabel}, tactical beat: {tacticalTurnNumber}, phase: {phase}.` The date clause is omitted when `currentDateLabel` is absent. An AI-only battle with a numeric `aiOnlyBeatLimit` adds the next paragraph from `formatAiOnlyBeatsLeftPrompt`. The count is `aiOnlyBeatsLeft`, and 0 is the last beat. A human battle and an unlimited limit omit it. |
| Goal clause | `buildTacticalBattleGoalClause` |
| Coordinate preamble | `buildTacticalLatLngPreamble` |
| Combat paragraph | same composer and the same `combatRuleGatesForPrompt` gates; tactical reach, MP, first-leg truncation, resolution order **embark, air strikes, air drops, ranged fire, movement, ferry, cargo sync, melee, no production** (no missile launches); a known roster names only the types present; `buildMissileEmploymentRule` adds `Missile sub-units never move or fire.` when the roster has a missile; `buildFortificationRule` adds the tactical fortification sentence only when `hasFortifiedCells` is true; weather text has no strategic movement sentence and no strategic ferry sentence; no hold-fire (standing orders are not issuable) |
| Coaching | `buildOrdersGuidanceSection` from `buildTacticalCoachingSections`, plus `# Battle Context` with engage-priority, doctrine, and the message rules (`sideMessageRuleBlock`, which opens with `Messages from other sides:` and is the empty string while nobody can exchange messages) |
| Scenario objective | omitted |
| Scouting sentence | omitted in battle. Strategic orders guidance always includes the scouting bullet |
| Envelope | no `assign_order` / `cancel_order`; no `memoryUpdates` / `productionOrders`; `airStrikes`, `ferryOrders`, and `airDrops` listed when the roster has air; Best Options may list airport ferry dests and air-drop cells |
| Tools | planning (`plan_route`, `check_distance`, `get_map`, `rules`), `assess_unit`, and `estimate_combat` when their groups are enabled, with battle prompt lines (`getFilteredToolMetadata` tactical mode) and battle guidance bullets (`buildToolUsageGuidance`); `assess_hex`, memory, orders, and production stripped (`filterToolNamesForTacticalBattle`). A strategic consult keeps `get_map` and `rules`. `get_map` clips to the loaded strategic cells. `AIR_PLAN_ROUTE_PROMPT_SUFFIX` is on the `plan_route` line only for a strategic roster that has air |

Always omitted: `## Standing Order Status`, the orderless table, Supplemental Hex Intelligence, Production Status, Strategic Memory, Scenario Objective, the strategic own-unit roster line, hop-honesty line, Explored/Controlled bullets, the strategic no-briefing `assess_unit` / `estimate_combat` hints. The tactical prompt does include `# Unit Roster` for the enemy listing.

Forbidden substrings (`TACTICAL_AI_PROMPT_STRATEGIC_SECTION_MARKERS`): `memoryupdates`, `productionorders`, `query_production`, `enemyintel`, `set_build_queue`.

## 4. Consultation-message catalog

Built in `requestOrdersFlow.ts`. The system message is constructed once and is never replaced mid-consultation. The tool-limit warning reaches the model on the **next** consultation's situation message.

Loop: at most `REQUEST_ORDERS_MAX_TOOL_ROUNDS` (20) rounds (`requestOrdersToolLoop.ts`) and `REQUEST_ORDERS_MAX_WALL_CLOCK_MS` (600000) (`requestOrdersFlowSupport.ts`). Hitting the round cap sends one final orders call with tools withheld. A single model call aborts after `AI_MODEL_REQUEST_TIMEOUT_MS` (180000) and is not sent again. A network error or HTTP 408, 429, 502, 503, or 504 is sent once more. The round-cap warning quotes `String(REQUEST_ORDERS_MAX_TOOL_ROUNDS)`. The wall-clock stop during the tool rounds does not set that warning. Skipping the final orders call because the wall clock has already passed does set it. A cancellation does not.

| Message kind | Source | When appended | Tools on that call | States a rule? |
| --- | --- | --- | --- | --- |
| Initial user | `getInitialUserMessage` → `buildOpeningUserMessage` | once | yes (`tool_choice: 'auto'` and the schema on every round; no `tool_choice` when the model does not accept it) | no, except the tactical standing-order prohibition |
| Tool result | `encodeOpenRouterToolResultForLlm` | one per tool call | yes | no (facts and engine error strings) |
| Malformed-completion corrective | `buildMalformedCompletionCorrectiveMessage` | before the final retry (`MALFORMED_COMPLETION_RETRY_LIMIT` = 2) | same as the failed round (the note asks for exactly one of a tool call or the envelope while tools are offered, and only for the envelope when no tools are offered; `answerShape` from `resolveOrderFlowRoundShape`) | no (submit-shape only) |
| Final orders user | `buildFinalOrdersRequestMessage` | at most once, at the cap | `tool_choice: 'none'` with the tool list, or no tools when `tool_choice` is unsupported | no |
| Parse-repair user | `buildRepairRequestMessage` | at most once | **no** | no (schema only) |

The repair call uses a copy of the message array; neither the unparseable assistant text nor the repair exchange is merged back.

### 4.1 Opening user message

`buildOpeningUserMessage` (`promptSpec/consultationText.ts`). Three parts: situation pointer, one action clause, quoted envelope field list. Branches:

| Gate | Action clause (abbreviated) |
| --- | --- |
| Planning on, briefing, tactical, options present | Copy one move or approach row per sub-unit, and one ranged row only when the table lists one for that sub-unit; route only for unlisted dests. Appends `TACTICAL_STANDING_ORDER_PROHIBITION`. |
| Same, no options table | No options listed; use the routing tool. |
| Planning on, briefing, strategic, options present | Copy one option row per unit per action; orderless pointer when `ordersEnabled`. |
| Planning on, no briefing | Use listed tools; no options table. |
| Planning off, orders on | Issue missions as standing orders; leave movement empty. |
| Planning off, orders off, fallback on | Use the adjacent-cell listing. |
| Remainder | Point at the briefing; empty `orders` is acceptable. |

`getToolFlags` sets `fallbackMovementEnabled = !planningEnabled && !ordersEnabled`, so the last two branches are the fallback listing versus empty-orders. Production doctrine, cap rules, and option-copy mapping are **not** in the user message.

### 4.2 Tool-result encoding

Unchanged from the previous catalog: failures pass through; successes rewrite geography to briefing codes (`encodeOpenRouterToolResultForLlm`). Model-visible errors: tool disabled, invalid briefing hex code, unknown tool.

### 4.3 Retry and repair

- Corrective message: neither tool call nor text; answer with one tool call, the JSON object matching the system schema, or exactly one of the two, whichever the round allows; never empty.
- Repair: compact JSON only; schema from `buildRepairSchemaText` using `ENVELOPE_FIELD_ORDER`, with no example for `holdAutomaticFireAgainst`; `productionOrders` only when production is on and mode is strategic.
- Hitting the round cap makes `buildFinalOrdersRequestMessage` the last transcript message, replacing a trailing user message when there is one, and sends one call with tools withheld (`runFinalOrdersRound`). Its text is parsed like any other final reply, including the one repair call. The next-prompt warning is set whether or not that call produced orders. A tool-call reply is not executed. The call is skipped when the wall clock has already passed, and that skip records a successful-but-empty consult and sets the warning. A cancellation does not send the call and does not set the warning.

### 4.4 Request options (`ordersChatRequestHelpers.ts`)

Every tool round, the final orders call, and the repair call go through `postOrdersChatRequest`. `resolveOrdersRequestProfile` (`ordersRequestProfile.ts`) resolves the consultation's options once, from the cached models list and the saved reasoning choice: reasoning effort, schema support, and whether the model accepts `tools` (`supportsToolCalling`) and `tool_choice` (`supportsToolChoice`, both in `openRouterModelCapabilities.ts`).

`resolveOrderFlowRoundShape` (`orderFlowRoundShape.ts`) then picks each round's `tool_choice` and whether the schema is attached: when tools are offered and the model accepts `tool_choice`, every round sends `auto` with the schema; when the model accepts tools but not `tool_choice`, the tools and the schema go out with no `tool_choice`; with no tools, neither `tools` nor `tool_choice`, and the schema.

A request body that still arrives with `tool_choice: required` is retried once with `auto` when the provider rejects that choice, and that model stays on `auto` for the rest of the session. The order loop does not send `required`.

A model that does not accept `tools` is consulted with an empty enabled tool-name set, so its prompt, tool list, and envelope gates match a consultation with every model-callable group off ([`variants.md`](variants.md) section 2.6); the strategic briefing is still attached.

The final orders call attaches the schema. It keeps the tool list and sends `tool_choice: 'none'` when the consultation offered tools and the model accepts `tool_choice`, and sends neither when it does not. The repair call sends no tool list, `tool_choice: 'none'` only when the consultation offered tools and the model accepts `tool_choice`, and the schema.

- `reasoning: { effort }` only when the player saved a level the model offers. Otherwise no `reasoning` field is sent and the model's default applies.
- The saved provider choice goes on every request through `applyProviderSortToChatBody` (`openRouterProviderRouting.ts`). The stored values are `throughput`, `price`, `latency`, and `nitro`. `throughput`, `price`, and `latency` send `provider: { sort }` with that value and leave `model` unchanged. `nitro` appends `:nitro` to a model id that contains no `:`, and that request has no `provider` field. A model id that is missing, empty, or already contains `:` is left unchanged and the request sends `provider: { sort: 'throughput' }`.
- `response_format` (`buildOrdersEnvelopeResponseFormat` in `promptSpec/envelopeJsonSchema.ts`) plus the `response-healing` plugin, only when the model's `supported_parameters` list both `response_format` and `structured_outputs` (`supportsStructuredOutputs` in `openRouterModelCapabilities.ts`).

  Anthropic models get it too. Anthropic caps a structured-output schema at 24 optional parameters and 16 union parameters. The envelope's row unions can exceed that cap, so Anthropic may answer its first schema request, which is the first order round, with HTTP 400, and the model continues without the schema for the rest of the session. A refusal is remembered only after the retry that dropped it succeeds.

  Setting the developer environment flag `AGENT_WARS_DISABLE_STRUCTURED_OUTPUTS` to `1`, `true`, `yes`, or `on` before launch withholds the schema from every model, so a run can be compared with and without it; the request-profile debug log reports the flag as `structuredOutputsDisabledByEnvironment`.

  The schema is closed at every level and uses the same `EnvelopeGates` as the repair schema, so its top-level fields match the taught envelope. Its `orders[].action` enum always allows the sealift actions, even when the prompt omits them for a side without naval units; that superset never blocks a taught action. Each `orders[]` item is a bare `anyOf` (that key alone, with no sibling `type` or `properties`). `ranged_attack` is two closed rows. Every other action is one closed row. `unitId` and `unitIds` stay optional on every row.
  - `explicit_move` and `disembark` require `destination`.
  - `transport_move` requires `navalUnitId` and `destination`.
  - `embark` requires `navalUnitId`. `assign_order` requires `order`.
  - `cancel_order` requires nothing beyond `action`.
  - `ranged_attack` has one row that requires `targetHexCode` and does not list `targetUnitId`, and one row that requires `targetUnitId` and does not list `targetHexCode`.

  `order` on `assign_order` is itself a bare `anyOf`, one closed object per standing-order type. `march` requires `destination`, `defend` requires `defendHex`, `pursue` requires `targetUnitId`, `patrol` requires `waypoints`, and `hold_fire` requires `type` only. Each type branch still lists the other taught place and option keys so they are not stripped. The schema does not check reach: `assignOrder` refuses a `defend` post away from the unit when the unit has no route to it.

  An `airStrikes[]` item is a bare `anyOf` of two closed rows: one requires `targetType` and `targetHexCode`, the other requires `targetType` and `targetUnitId`. A `memoryUpdates[]` item is a bare `anyOf` of two closed rows, with no sibling `type` or `properties`. The write row requires `action`, `key`, `content`, and `tier`. The delete row requires `action` and `key` and does not list `content` or `tier`.

  A provider that rejects a bare `anyOf` (DeepSeek rejects `anyOf` without a sibling `type`) gets the HTTP 400 retry below and then runs without the schema for the session. `strict` is false.

  The parser (`processV3OrdersArray` in `envelopeOrderRows.ts`) still checks every row the schema let through, and records each object row it drops (no unit, an unknown action, a missing or off-map destination or target, both target keys, a missing naval unit) as a drop reason. In a strategic consult it also drops `assign_order`, `cancel_order`, `explicit_move`, `disembark`, `embark`, and `transport_move` when `unitId` is aboard one of the seat's operation ships or air units (`createOperationCargoLookup`). A battle consult does not. An order whose `unitId` is the ship or air unit still runs.

  When every expanded actor row was dropped and production applied nothing, `requestOrdersFlow` sends the one repair call. A repair that parses replaces the original, even when that repair's actor rows were also all dropped. A repair that does not parse leaves the original envelope in place.
- On HTTP 400, 404, or 422 to a request carrying the schema, the identical body minus `response_format` and `plugins` is sent once. If that succeeds, the model gets no schema for the rest of the session. This does not count against the one-repair budget.
- `max_tokens` is the cached model's `top_provider.max_completion_tokens` on every round and the repair call, at every reasoning level. A missing limit uses `OPENROUTER_ORDER_FLOW_COMPLETION_MAX_TOKENS` (8192). A 402 that names an affordable count of at least 512, and below the request, retries at that count and remembers it for later calls. The remembered count can lower a later request, and the request is never above the chosen budget. An affordable count below 512 is not used as a cap.
- Models missing from the cached list get no reasoning or schema options, are assumed to accept `tools` and `tool_choice`, and use that 8192 completion budget.

## 5. Engine information versus prompt

`prompt` column: `present` = stated; `partial` = related fact only, or only in one mode; `absent` = never stated.

### 5.1 Combat, movement, caps (now stated)

| Symbol | Prompt |
| --- | --- |
| `ATTACK` / `DEFENSE` / `getRange` | present |
| `RANGED_RANGE_BY_UNIT_TYPE` | present in tactical |
| `getMovementBudget` | present in strategic combat paragraph |
| `MOVEMENT_RANGE_BY_UNIT_TYPE` plus origin urban/rubble, armor-in-forest, flat road and rail enter costs, and rubble on or off a line | present in tactical combat paragraph |
| `CASUALTY_PRIORITY_ORDER` / lowest-defense-first | present (`buildCasualtySortRule`) |
| `executeReadyStrategicTurn` phase order | present (`buildResolutionOrderRule`) |
| `AIR_STRIKE_RANGE_HEXES` / `AIR_FERRY_RANGE_HEXES` | present when air is on the roster |
| `getMaxUnitsPerType` | present as the deployment-cap line |
| `UNIT_COST_BY_TYPE` / `BUILD_PREREQUISITES_BY_TYPE` / `NAVAL_SEA_ACCESS_RULE_PART` | present (`buildProductionCostRulesLine`). Naval's clause is `water or coast in or next to the hex` |
| `buildProductionIncomeRule` | present in production status |
| `STALE_INTEL_TURNS` | present when fog is on (`buildIntelStalenessRule`) |
| `KEY_MAX_LENGTH` / `CONTENT_MAX_LENGTH` | present when memory updates are offered |
| `CALLBACK_EVENT_VOCAB` taught subset | present (`buildCallbackVocabularyClause`); `territory_changed` is **not** taught |
| `hold_fire` semantics | present when standing-order tools are on |
| `canEmbarkAtHex` control condition | present in naval transport prose and the sealift coaching bullet |
| `GENERIC_OBJECTIVE_SENTENCE` | present when `scenarioId` is not `region_vs_region` |

### 5.2 Still absent or partial

| Symbol | Prompt |
| --- | --- |
| `VISION_RANGE_BY_UNIT_TYPE` | absent (correctly hidden) |
| `collectTempoRuleAttacks` / `collectTacticalTempoAttacks` | present only in the `holdAutomaticFireAgainst` texts (`TEMPO_SWEEP_SILENCE`) |
| Mandatory override names (`first_consultation`, `deadman`, …) | partial — coaching says the model is consulted when a subscribed event fires or the engine forces a consult; it does not list override ids |
| `territory_changed` | accepted by the parser, never fires, not taught |
| `storedPoints` on queues | absent |
| `contestedHomeRegionHexes` | absent |
| `pendingOrders` | absent (correctly hidden) |
| Embarked infantry and armor in Units Without Standing Orders | em dash — the unit stays in the table and is offered no march or defend |
| Units held by an operation in Units Without Standing Orders | omitted — `getInjectionText` drops ids from `operationForceIds` |

## 6. Variant-gate catalog

Unchanged in spirit from the assembler flags: fog, `getToolFlags`, `hasAir` / `hasNaval` / `hasMissile`, empty observed roster, Best Options row count, orderless units, `scenarioId`, `gameSize`, `coordinateContext.mode`, briefing present, previous-consult tool-round limit, `sideAgreementsEnabled`, `sideAgreementsShownInBattle`, `sideAgreementKindsOffered`, `offeredPactKinds` (all four in `sideAgreementGate.ts`). Air, naval, and Missile Forces **sections** omit entirely when that arm is absent (not a dash row). Missile Forces is also omitted in a battle. Envelope air tails omit when `hasAir` is false; sealift actions omit when `hasNaval` is false; `missileLaunches` is present only when the commander has a missile and the consult is strategic.

Tactical `requestOrdersFlow` always strips `assess_hex` and the memory, orders, and production tools (`filterToolNamesForTacticalBattle`). `assess_unit` and `estimate_combat` stay when their groups are enabled and run with battle rules. `get_map` and `rules` stay in battle when planning is on. A strategic consult keeps `get_map` and `rules`. `get_map` clips to the loaded strategic cells.

## 7. Coaching claim catalog

| Quoted claim (abbreviated) | Verdict | Symbol |
| --- | --- | --- |
| Dice, stats, ranges, one attack per unit, ranged uses pre-move positions | engine-true | combat constants, resolution pipeline |
| Full WEGO order including cargo sync / ferry swap | engine-true | `executeReadyStrategicTurn`, tactical beat order |
| Hits land on lowest defense then infantry, armor, naval, air. Missiles are always hit last | engine-true | casualty sort |
| Friendly stacks illegal; enemy cells are move/melee | engine-true | `getValidDestinations` / unoccupied approach |
| `hold_fire` suppresses automatic engagement | engine-true | `holdFireUnitIdsForPlayer` |
| Tempo: copy each listed Best Options ranged or air-strike row; do not invent a target | engine-true as instruction; sweep still fills omitted shots at sides not in the `holdAutomaticFireAgainst` list (`TEMPO_SWEEP_SILENCE`) | `collectTempoRuleAttacks` |
| `damage given up for free` | **not emitted** | matrix tests forbid the substring |
| Unconditional "enemy remains in play and is hunting you" | **not emitted** | matrix tests forbid the substring |
| Embark: coastal, a land seaport with water or coast next to it, or a controlled water seaport | engine-true | `canEmbarkAtHex` |
| Production income = urban count per turn | engine-true | production rules |
| Callback vocabulary excluding `territory_changed` | engine-true for taught events; parser still accepts the unfired name | `callbackEvaluation.ts` |
| An explicit_move farther than this turn's budget becomes a standing march when standing orders are on | engine-true when a route of at least two turns exists and the first step is legal; otherwise the move is dropped. Air, missiles, an invalid distance, an armor halt, and a blocked land route are not converted | `convertOverBudgetExplicitMoveToMarch` |
| A march or explicit_move onto the current cell is ignored as already arrived | engine-true; the unit holds and a standing order is not cancelled. A tactical shortened step onto the firing cell stays a drop | `explicitMoveAlreadyArrivedReason` |
| Doctrine (speed, gaps, disruption) | unverifiable | none |
| Tactical unconsulted beat: "consulted when a subscribed event fires or when the engine forces a consultation" | engine-true | `UNCONSULTED_BEAT_BULLET` |

## 8. Discrepancy log

Every row still resolves the same way: **the engine wins** for mechanics. Wording rows record whether the builders already match.

| Id | Status |
| --- | --- |
| `CAPS_V3_STALE` | Resolved in [`doc/combat-rules-v3.md`](../combat-rules-v3.md) |
| `TACTICAL_STRUCTURE_V3` | Resolved in [combat-rules](../combat-rules-v3.md) §12.6 |
| `WEGO_ORDER_UNSTATED` | Resolved: combat paragraph states the engine order |
| `INFANTRY_RANGE_SPLIT` | Resolved: combat paragraph splits by mode |
| `CALLBACK_DETAILS_THIN` | Details names parameters; unfiltered `infrastructure_destroyed` describes the unfiltered watch |
| `TEMPO_SWEEP_SILENCE` | **Narrowed by design.** The sweep exists; the prompt describes it only through the `holdAutomaticFireAgainst` texts. |
| `HOLD_FIRE_UNGUIDED` | Resolved: combat paragraph and coaching state the order |
| `OCCUPANCY_UNSTATED` | Resolved: `buildDestinationOccupancyRule` |
| `CASUALTY_ORDER_ABSENT` | Resolved: `buildCasualtySortRule` |
| `STRATEGIC_CONTEXT_OPENING_UNCONDITIONAL` | Resolved: sentence removed; tests forbid it |
| `TEMPO_FREE_CLAIM` | Resolved: sentence removed; tests forbid it |
| `CALLBACK_VOCAB_ABSENT` | Resolved: `buildCallbackVocabularyClause`; `territory_changed` still untaught |
| `EMBARK_CONTROL_CONDITION` | Resolved: naval block and sealift bullet |
| `OMNISCIENT_GATE_NARROW` | Resolved: hop line fog-off; path line fog-on |
| `FACE_CROSSING` | Resolved: both honesty lines |
| `DUP_INJECTION` | **Open as code hygiene.** Two call sites still compute injection text; one copy reaches the model. |
| `USER_RULE_DUPLICATION` | Resolved: opening message is submit-only (`consultationText.ts`) |
| `UNREACHABLE_USER_BRANCHES` | Softened: opening-message remainder branch is the empty-orders case; fallback listing is the `fallbackMovementEnabled` branch |
| `ENVELOPE_FIELD_ORDER_DRIFT` | Resolved: `ENVELOPE_FIELD_ORDER` is shared by header, example, and repair schema |
| `TOOL_ROUND_CAP_LITERAL` | Resolved: `REQUEST_ORDERS_MAX_TOOL_ROUNDS` |
| `AIR_NAVAL_DASH_ROWS` | Resolved: builders return `''` when that arm is absent |
| `GENERIC_GOAL_ABSENT` | Resolved: `GENERIC_OBJECTIVE_SENTENCE` |
| `CONSULT_POLICY_PARTIAL` | Partial: unconsulted-period bullets exist; mandatory override ids are not listed |
| `TACTICAL_FERRY_ENVELOPE` | Envelope lists `ferryOrders` and `airDrops` when air is present in battle; Best Options lists intact airport dests in the footprint and adds air-drop rows beside a strike or ferry; a strike row still drops that unit's ferry row. The lead side of an AI-only battle lists a drop only when infantry is already aboard |
