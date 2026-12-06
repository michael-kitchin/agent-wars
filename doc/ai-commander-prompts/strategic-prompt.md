# Strategic prompt

The strategic system prompt as `buildSystemPromptForTools` emits it. A formatted snapshot of one consultation is in [`example-strategic-prompt.md`](example-strategic-prompt.md). On the global map the preamble says `Global Earth map` at that profile's strategic resolution (`1`, from `activeGameMap().strategicResolution`). On a regional map it names that map's `displayName` at the same field. Shared assembly comes from [`assembly-contract.md`](assembly-contract.md). Messages after the system prompt are in [`consultation-flow.md`](consultation-flow.md); gates are in [`variants.md`](variants.md). If this file disagrees with the builders, the builders win.

Heading strings in backticks are exact and must match the generated prompt character for character.

## 1. Section-by-section layout

Emit order. Each entry states purpose, the information items it carries, include and omit, empty-state, and what the model is expected to do with it.

### 1.1 Role line

- **Shape:** one line naming the side the model commands, the number of sides, and that every other side and neutral garrisons are enemies. The sentence is `You command {home region} in a WEGO (simultaneous movement) hex wargame with {N} sides. Every other side is your enemy, and so are neutral garrisons.` `{home region}` is the seat's `homeRegion`. The on-screen nickname (`sideDisplayName` in `src/shared/sideNicknames.ts`) is not sent. The clock is not on this line. It is the first line under `# Current Situation` in the situation message: `Current turn: {N}, date: {D}, phase: {P}.` The date clause is omitted when `currentDateLabel` is absent.
- **Items:** the role sentence. `TURN_CLOCK` is that situation line.
- **Include:** the role line always. **Empty-state:** not possible.
- **Model use:** the role line names the commander. The clock anchors every "this turn" reference.

### 1.2 Goal statement

- **Shape:** for last side standing, `Your goal is to be the last side standing. A side is knocked out when other sides and Neutral together hold its home region (see the share below), when its home region has no cities left, or when it holds no city hexes anywhere. A knocked-out side's units become neutral garrisons and its land becomes neutral.` Deathmatch (`last_side_standing`) omits the turn-limit sentence. `most_city_hexes_at_turn_limit` appends `The match ends after turn {L}. If more than one side is left then, the side holding the most city hexes wins.` Both append `If every side would be knocked out on the same turn, none is knocked out and the match ends. The side holding the most city hexes wins. If several sides hold that many, no single side wins.` Then how they are achieved: units die to ranged and melee combat, production capacity dies to air strikes.
- **Items:** `WIN_CONDITIONS`.
- **Include:** always. **Empty-state:** when no scenario is set, state the generic objective of destroying enemy forces and taking territory, and do not name home regions. See [`variants.md`](variants.md).
- **Model use:** decides whether this turn's effort goes to territory, production, or attrition.

### 1.3 Situational directives

The tool-budget warning sits in the situation message, under the clock. The scouting rule is a strategic coaching bullet under `## Using the Briefing`, and it is present whether or not an enemy is observed.

- **Scouting directive.** `When the briefing shows no observed enemy unit, move to regain contact along plausible approaches rather than holding position.` Always, in `# Orders Guidance`. Not in the situation message.
- **Tool-budget warning.** Include when the previous consultation reached the tool-round limit before it submitted orders, and planning or standing-order tools are enabled. State the round limit, that the limit was reached before orders were submitted, and that the model must submit promptly after gathering what it needs. **Omit** otherwise. `getAndClearAiToolLimitExceededLastTurn` is called once, from the situation builder.
- **Items:** `ENEMY_ROSTER_OBSERVED`, `TOOL_BUDGET_WARNING`.
- **Model use:** overrides the default of standing still, and caps tool spending.

### 1.4 Coordinate preamble

- **Shape:** two paragraphs. First: `Global Earth map, H3 resolution 1.` when the profile id is `global`. Otherwise `{displayName}, H3 resolution {strategicResolution}.`, from `activeGameMap().displayName` and `activeGameMap().strategicResolution`. Positions are two-character briefing codes taken from the operational map and unit table, copied exactly and never invented, distances are hex counts. Second: in the response, cells are briefing codes and a pursue target is an enemy unit id; raw H3 strings and latitude/longitude pairs are never emitted.
- **Items:** `HEX_IDENTITY`, `UNIT_IDENTITY`.
- **Include:** always. **Empty-state:** not possible.

### 1.5 `# Rules`

`buildRulesSections` prints one `##` subsection per topic, and omits a subsection that has no paragraph. The parent heading is `# Rules`. Order: Combat, Bonuses, Weather, Terrain Cover, Resolution Order, Movement, Naval Units, Air Units, Missiles, Fortifications, Holding Fire, Production, Mercenaries, Rule Lookup. Production paragraphs are `buildProductionRulesParagraphs` when production is on. `RULES_POINTER_LINE` is Rule Lookup when the `rules` tool is on. The naval routing hint joins Naval Units when the side has naval units and planning tools are on.

The clauses below are the paragraphs, in that subsection order. Every clause is required unless marked.

1. Dice model: one d20 per shot; an attack hits on a roll at or below the attacking stat, a defensive hit on a roll at or below the defending stat, after the changes below. Penalties and cover never lower an attack value below 2 before bonuses, and no value exceeds 17 (`buildCombatStatsLine`).
2. Per-type stats and reach: attack, defense, and strategic ranged reach for each of infantry, armor, naval, and air. Reach values come from `strategicRangedRangeHexesForUnitType`; a reach of zero is stated as melee only. A battle names only the types present on either side; the strategic line stays the full list.
3. Casualty rule: hits land on the lowest-defense unit in the target stack first, then in the fixed type order infantry, armor, naval, air. Missiles are always hit last only when either side has a missile (`buildCasualtySortRule`).
4. Origin bonus, included only when the origin bonus is on: a unit in a hex in the area where it was built adds 2 (Low) or 4 (High) to every value it rolls there, including ranged fire, return fire, melee, and air-strike counter-fire. That area is its birth country in a global game and its origin area in a regional game. An air unit qualifies by its base when the opponent has air units. Casualty order still uses the printed defense values (`buildOriginBonusRule`).
5. Tech bonus, included only when that flag is on (`buildTechBonusRule`). An Advanced unit, born in a hex with at least the loaded map's Advanced threshold (21 urban cells on the global map), adds 2 to its attack at Low and High, and also 2 to its defense at High. A Basic unit adds nothing. At Low, the tech bonus does not change defense. Casualty order still uses the printed defense values. The Unit Status Bonus column names the clause.
6. Weather bonus, included whenever that flag is on (`buildWeatherRule`). A mild month does not drop the paragraph. The turn line names the date. A global date reads `November, Year 3`. A regional date reads `November 22nd, Year 1`. Weather changes when that date enters a new month. The Unit Status Weather column names the weather of the hex where the unit stands, including Mild, with birth tags in parentheses. Armor and naval move less in the weather they lack (High adds heat for armor and rain for naval), armor ranged attack is lower in snow or heat, air strikes are lower when the consulted side has air and the base or the target is weather the unit lacks (3 lower at Low, 5 at High), and a ferry into snow is 2 hexes. None of these penalties applies to a unit tagged for that weather. Weather does not change defense, melee, or casualty order.
7. Terrain cover, always included (`buildTerrainCoverRule`): ranged fire at a hex whose main terrain is forest or mountain needs a roll 2 lower, or 1 lower for wetlands; an air strike on units in a forest hex needs a roll 1 lower; melee, return fire, anti-air fire, and strikes on infrastructure ignore cover. A city hex uses the higher of its terrain cover and city cover in each column. A rugged hex uses the higher of its terrain cover and rugged ground cover. Values come from `TERRAIN_COVER_BY_CATEGORY`.
8. Resolution order for the turn: embark, then missile launches, then air strikes, then air drops, then ranged fire, then movement, then ferry, then cargo sync, then melee (`buildResolutionOrderRule`).
9. Copy each ranged row that Best Options This Turn lists for that unit, and do not invent a target the table omits. Those attacks resolve from turn-start positions and do not prevent movement in the same turn (`buildAttackConstraintsClause`). When the opponent has air units, that sentence names air-strike rows as well.
10. At most one ranged action per unit per turn, using exactly one of a target cell code or a target unit id. A unit may fire at a cell and move into that same cell in the same turn; the shot resolves first (`buildAttackConstraintsClause`).
11. Infantry has no strategic ranged action and closes to melee instead.
12. Movement budgets in clear weather: one cell for infantry, two for armor and naval, and air never marches (`buildMovementBudgetRule`). When clause 6 states a lower budget for a unit that lacks that weather, the lower number is this turn's budget; that shorter budget does not stack with the armor stop. Armor that enters a rugged, arctic, or city hex ends its move there. Armor already on that hex may leave. A longer route continues on the next turn, and the turn count includes that halt. An explicit_move farther than this turn's budget becomes a standing march to that hex when standing orders are on, and is dropped, not shortened, when they are off.
13. Friendly units may stack on the same cell. A cell holding an enemy is legal as a move/melee Target Hex. Approach Target Hexes omit stay-put friendlies; a cell a friendly is leaving this period is a legal dest (`buildDestinationOccupancyRule`).
14. Invalid attacks are dropped before submission.
15. Naval clause, included when the opponent has naval units, and also on a strategic prompt when `canBuildNaval` is true (`seatBuildCapabilities`): naval units fire on land targets at one or two cells, move on water and coastal cells, and reach a land target by routing to the nearest water or coastal cell. `canBuildNaval` is true only when some controlled hex can queue naval, which needs its seaport minimum and water or coast in or next to the hex (`hasSeaAccess`). The check reads true terrain, never the commander's fog-masked snapshot. A battle omits the clause when the roster has no naval unit.
16. Air clause, included only when the opponent has air units: the tempo sentence names air strikes alongside ranged attacks, and `buildAirEmploymentRule` states the airport chain (4 hexes a hop, 2 into snow without the snow tag), a strike or drop within 3 of the current airport, up to 2 infantry units, a drop that lands every unit aboard (all of it is lost if the drop is shot down), that infantry cannot fight and is destroyed if the air unit is destroyed, and that strike, drop, and ferry are mutually exclusive.
17. Hold-fire sentence, included only when standing-order tools are enabled: a fire-withholding standing order suppresses automatic engagement until replaced; omitting an attack is not the same (`buildHoldFireRule`).
18. Missile sentence (`buildMissileEmploymentRule`). Empty when the seat neither owns nor can build a missile. A battle with a missile prints only `Missile sub-units never move or fire.`

    A strategic seat that owns a missile keeps the launch sentence: a missile never moves and is spent when it launches; the launch is a `missileLaunches` entry at an explored hex within `missileRangeHexes()` hexes; launches resolve before air strikes and always hit; each city, airport, and seaport cell is destroyed when its own d20 roll is at or below the air unit's attack of 10 (`getAttack('air')`); based air is destroyed when an airport cell is destroyed; other units in the hex are unharmed; the missile keeps `hold_fire` and takes no other standing order.

    A strategic seat that can build a missile and owns none gets the build sentence: a city needs at least `buildMinimumUrbanCells('missile')` urban cells, the missile never moves and is spent on launch, and it reaches any explored hex within `missileRangeHexes()` of the city where it was built. That sentence does not mention `missileLaunches`.
19. Fortification sentence, from `buildFortificationRule`, when production tools are on, some hex has `fortifiedCount` above 0, or the infrastructure list is missing: the controller fortifies intact city cells through production, one cell per item; a hit that would destroy one of the controller's units destroys one fortification instead; control cannot change while any remain; one player alone in an enemy fortified hex attacks the fortifications; a `ranged_attack` may target an explored enemy fortified hex with no units, and that is the one ranged target that needs no Best Options row; air strikes and missiles remove a cell's fortification before they can destroy the cell. The item name and its cost are only on the production cost line (`buildFortificationProductionRulePart`).

- **Items:** `COMBAT_STATS`, `STRATEGIC_RANGE_TABLE`, `ATTACK_ONE_PER_UNIT`, `WEGO_PHASE_ORDER`, `TEMPO_RANGED_SHOT`, `CASUALTY_PRIORITY`, `ORIGIN_BONUS`, `TECH_BONUS`, `TERRAIN_COVER`, `MOVE_BUDGET`, `LEGAL_DEST_OCCUPANCY`, `NAVAL_MOVEMENT_DOMAIN`.
- **Include:** always. Clause 16 is roster-gated. Clauses 15 and 18 are included when the seat owns that arm, and on a strategic prompt also when it can build that arm. A battle keeps the ownership gate. Clause 4 is gated by the origin bonus flag, clause 5 by the tech bonus flag, clause 6 by the weather bonus flag, and clause 19 by production or a fortified hex. **Empty-state:** not possible.
- **Model use:** every firing and movement decision in the turn.

Assessment-tool and combat-estimate hints must **not** appear when a precomputed briefing is attached, because those tools are not callable in that configuration.

### 1.6 `# Commander's Briefing`

- **Include:** when a briefing body is supplied. When it is absent, the memory, standing-order, and production sections are emitted standalone and this heading does not appear.
- **Model use:** the single place to read the current situation.

#### Narrative paragraph

- **Shape:** at most five sentences. Sentence one is always the turn number, own unit count, and observed enemy count. When the own count is greater than zero and the observed count is zero, sentence one also states that enemy forces may be out of view and that contact must be regained. When the own count is zero, sentence one stops after the counts, and the next sentence says the side has no units in play, is still in the match, and should set production on the cities it still holds.

  Optional middle sentences report units in or near contact, units lacking a standing order when those tools are enabled, and units under critical threat. Units held by an operation are left out of the no-order count and the critical-threat count. When standing orders are active, that critical count calls `needsAction` without the Best Options air-strike set, so an air strike does not by itself add a unit to the sentence. The closing sentence directs the model to the unit table, attention flags, and map, and names the order kinds available this turn.
- **Items:** `TURN_CLOCK`, `ENEMY_ROSTER_OBSERVED`, `FOG_MODE`, `ACTION_NEEDED_FLAG`.
- **Include:** always inside the briefing. **Empty-state:** the first and last sentences are unconditional. The still-in-match sentence appears only when the own count is zero. The scout clause appears only when the own count is greater than zero and the observed count is zero.
- **Model use:** a five-second orientation before the tables.

#### `## Unit Status and Threats`

- **Include:** always inside the briefing.
- **Distance-basis caveat:** not in this table. `briefingDistanceCaveatLines` supplies `## Distances and Intel Age` under `# Reading the Briefing` when a briefing is attached. With fog off on the strategic map, one line states that nearest-enemy distances and threat estimates are straight hop counts rather than march or sail paths, and that option-table targets are already this-turn legal destinations. With fog on, the intel-staleness sentence comes first, then one line stating that nearest-enemy distances are march or sail path lengths when a path exists (otherwise a hop count), and that the length can be longer than one movement budget. Best Options Target Hexes are the one-step destinations already inside this turn's budget, including weather. Copy a Target Hex into explicit_move. Do not copy a farther hex from the printed path. What an over-budget explicit_move becomes is clause 12, not this line. Omit both caveat lines in battle. [`variants.md`](variants.md) fixes the gates.
- **Rows:** one per own unit. **No cap.** The table lists every unit the snapshot includes, at every game size.
- **Bonus column:** a `Bonus` column follows `Hex` when the origin bonus is on or the tech bonus is on. Origin reads `+2 origin` (`+4 origin` at High) for a unit that qualifies where it stands. Tech appends `tech +2 attack` at Low, or `tech +2 attack and defense` at High, for an Advanced unit. A row with neither reads `—`. With both flags off the table is unchanged. Carries `ORIGIN_BONUS` and `TECH_BONUS`.
- **Weather column:** follows `Bonus` when the weather bonus is on, including a mild month. The cell names the weather where the unit stands, with birth tags in parentheses.
- **Items:** `OWN_UNIT_TABLE`, `UNIT_IDENTITY`, `NEAREST_ENEMY_DISTANCE`, `CONTACT_FLAGS`, `THREAT_SEVERITY`, `ACTION_NEEDED_FLAG`, `INTEL_FRESHNESS`, `INTEL_STALENESS_WINDOW`, `HOP_VS_PATH_CAVEAT`.
- **Empty-state:** header row plus the line `(No AI units)`.
- **Model use:** the roster to work through; the action-needed column is the worklist.

#### `## Attention Flags`

- **Shape:** a bullet list, not a table.
- **Sort and cap:** ranked with critical threats first (including this-turn closers that already have a healthy standing order), then moderate, then standing-order warnings, then receding marches, then the aggregate armed-units bullet, then one orderless-mission bullet; capped at five bullets. The armed-units bullet and the mission bullet each reserve a slot when they exist, so a critical threat is not dropped to make room for either. When both extra bullets exist, the lowest-ranked threat is the one that drops.

  The armed bullet names every non-infantry unit with an in-range attack, including same-hex contact, and leaves infantry off. A Best Options air-strike row counts, including a strike whose target is infrastructure and including an air unit that already has a standing defend order. Same-hex armor and naval are told not to order a ranged_attack, that they are already in contact, and that melee resolves if they stay. Other listed units are told to copy a Best Options ranged row for each and not invent a target. When an air shooter is on that list, the clause names a ranged or air-strike row. A unit on the armed-units bullet is left off the per-unit closer bullets, so closers without shots are not crowded out by shooters.

  The mission bullet states how many orderless units have a suggestion, a legal shot, or a Best Options approach or move/melee row. It tells the model to assign a Suggested Destination when that cell names one, and to copy a Best Options move or strike when the table lists that unit. It does not list ids, and it does not claim every counted unit has a suggested hex. Orderless units are not added to the armed-units bullet merely because they need a mission.

  A unit held by an operation gets no threat, warning, receding, or mission bullet, and may still appear in the legal-attack bullet.
- **Overflow contract:** units past the cap are **not** dropped from the model's view; they remain in the unit table with their action-needed value. The armed-units bullet names at most twelve unit ids and then states how many further units are marked as needing action. Any future cap change must keep both halves of this contract.
- **Items:** `ATTENTION_FLAGS`, `ACTION_NEEDED_FLAG`.
- **Posture bullet:** on a consult with a campaign plan, a first bullet from `postureAttentionBullet` when the posture does not fit the side that holds the campaign target: `Posture: your campaign target is held by <home>, and <fits> fits it. You are on <posture> ...`. It ends `by default. Set "posture" in your reply to change it.` when none is declared, and `until turn <n>.` while a stored posture holds. It sits before the missile bullet and is not counted among the five unit bullets.
- **Include:** always inside the briefing. **Empty-state:** `None.` On a blind turn with no threats and no shots, the mission bullet replaces `None.` when any orderless unit has a mission.

  After the five unit bullets, one production bullet may follow. It does not count against the five-bullet cap. It replaces `None.` when it is the only bullet. `findIdleProductionHexes` supplies it. `formatProductionAttentionBullet` groups the hexes by queue state and buildable types, as in `empty queue, can build fortification, credits: CH, DH`, and joins the groups with semicolons. It names up to `PRODUCTION_ATTENTION_LISTED_HEXES` (60) hexes. Past that, it counts the rest and asks for a `set_build_queue` row only for the listed hexes.

  A one-line pointer may follow it: `Paused queues: see Paused Queues under Production Status.` `formatPausedProductionPointer` writes it. It does not name hexes. Like the production bullet, it does not count against the five-bullet cap.

  A campaign bullet may follow that pointer. `formatCampaignAttentionBullet` writes it from the Campaign Orders row count. One unit reads `Campaign: 1 unit needs a new standing order. Copy each Campaign Orders row into an assign_order entry.` More than one reads `units need`. Zero rows omit it. It does not count against the five-bullet cap.

  After that campaign bullet, `additionalAttention` may add a missile bullet and then a mercenary bullet. Neither counts against the five-bullet cap. `formatMissileLaunchAttention` writes the missile bullet when the seat has a missile and a target row: `Missiles: {ids} can launch. Best target: {hex}, a {owner} city with {n} city cells. Add a missileLaunches entry.` One city cell uses the singular. A row with no city cells reads `a {owner} airport or seaport` instead of the city clause. `ids` is that row's In Range Of cell.

  `formatMercenaryRaiseAttention` writes the mercenary bullet when production is on and at least one cell is affordable. `planMercenaryRaises` walks the rows the Raise Options table shows and names up to `MERCENARY_RAISE_ATTENTION_MAX_CELLS` (6) cells: cells that restart a paused queue first, then other cells outside `homeRegionHexesBySeat` for that seat, then home cells. Each cell takes its cheapest affordable option and the largest count that the unused capacity, `HIRE_COUNT_MAX`, and the treasury allow. The treasury left after all the raises must still cover `MERCENARY_UPKEEP_RESERVE_TURNS` (20) turns of total upkeep, counting the mercenaries the seat already has and the new ones. A seat that already covers fewer turns gets no line. It reads `Mercenaries: your treasury of {credits} credits can raise {total} mercenaries this turn for {fees} credits and still keep 20 turns of upkeep: {count} {type} at {hex}; {count} {type} at {hex} (restarts its paused queue). Add one raise_mercenaries row per cell, with that count.` (`mercenary` for a total of one).

  `treasuryAttention` in `src/main/openRouter/treasuryForecast.ts` adds at most one treasury bullet when production is on, built from one `buildTreasuryForecast`. The forecast steps through the seat's credits queues (`projectCreditsQueues`).

  The run-out bullet shows when `coverTurns` is not null and at most `TREASURY_RUN_OUT_WARNING_TURNS` (5). While it shows, the mercenary bullet is left out. It reads `Treasury: your {credits} credits and the {queued} credits still queued pay your {upkeep} credits of mercenary upkeep for only {n} more turns. Queue more credits, with a larger count or in more cities, raise no more mercenaries, or fire the ones you can spare. Otherwise random mercenaries desert to Neutral.` (`1 more turn` for one; when `coverTurns` is 0 the head reads `Treasury: your {credits} credits and this turn's credits cannot pay this turn's {upkeep} credits of mercenary upkeep.`).

  The hoard bullet shows whenever `isTreasuryDeep` holds: credits reach the larger of `TREASURY_HOARD_UPKEEP_TURNS` (40, twice `MERCENARY_UPKEEP_RESERVE_TURNS`) times upkeep and `TREASURY_HOARD_FLOOR_PER_SIZE` (500) times `GAME_SIZE_MULTIPLIER`. The side's infantry, armor, naval, and air units (`TREASURY_HOARD_UNIT_TYPES`, mercenaries left out) under `TREASURY_HOARD_BUILT_CAP_SHARE` (0.5) of their combined caps choose the wording.

  Under that share it reads `Treasury: {credits} credits, {k} turns of mercenary upkeep, while you field {built} infantry, armor, naval, and air units against a combined cap of {capTotal}. Raise mercenaries where Raise Options under Mercenaries lists a cell, and queue units instead of credits where a city can still build them.` At or above it, the last sentence reads `Mercenaries do not count toward those caps: raise them where Raise Options under Mercenaries lists a cell.` With no upkeep, the middle reads `{credits} credits and no mercenary upkeep`. The two never show together, and neither counts against the five-bullet cap.
- **Model use:** the shortlist to act on first when the roster is too large to read row by row.

#### `## Operational Map`

- **Example:** one rendered grid from a single consultation is in [`example-strategic-prompt.md`](example-strategic-prompt.md).
- **Shape:** the Shown line when the window is cropped, then one fenced ASCII block per connected area, then a displaced-features footnote when needed, then the options subsection. The legend is `## Map Legend` under `# Reading the Briefing`.
- **Extent:** cells within two grid steps (`STRATEGIC_MAP_WINDOW_RADIUS`) of own units and visible enemy units, plus Best Options targets, plus controlled hexes that have urban cells, an airport, or a seaport. Each connected patch is its own block. When that selection is empty, the loaded set is drawn. When that window is smaller than the loaded strategic set, the map section adds `Shown: N of M cells in K areas around your units, visible enemies, your cities, and the listed targets.` The word is `area` when K is 1. When `get_map` is enabled, that line also says to call `get_map(center, radius)` for cells outside the window. A new match replaces the codes, including when the new map uses the same resolution. A code from the previous match is not a cell on this map.
- **Legend contract:** each cell shows its code on the top line and terrain plus overlay on the bottom line; `x` is land and `.` is water; `-` is an empty overlay, so bare land is `x-` and bare water is `.-`; `*` marks own units, `!` enemy units, including neutral garrisons, `#` contested, `?` undiscovered intel; feature letters mark airport, seaport, both, and urban, with uppercase meaning own control; each fenced block is one connected area and odd rows in that block are indented one space; only codes from these blocks or the tables may be used.
- **Displaced-features footnote:** include when a unit overlay hides a feature marker, listing each affected cell and its feature. Omit when empty.
- **Items:** `MAP_GRID`, `TERRAIN_CLASS`, `INFRA_PRESENCE`, `CONTROL_STATE`, `DISPLACED_FEATURES`.
- **Include:** always inside the briefing. **Empty-state:** the heading plus `(No units — map not rendered.)` when neither side has units.
- **Model use:** the source of legal cell codes and the only spatial picture.
- **Must not contain:** a unit-roster subsection. Own and enemy rosters live in the unit table and the observed-enemy line; a third listing is a contradiction risk.

#### `## Campaign Objective`

- **Include:** when a campaign plan exists. **Omit** otherwise. Inside the briefing the heading is shifted to H2. A no-briefing situation message keeps the H1 and places the section immediately before Standing Order Status.
- **Content:** one bullet for the target (briefing code, home name or `an enemy city`, urban count, known fortifications, and who chose it on which turn), one for the staging hex or the sentence that none exists, one for the phase, and one for home defenders when any exist. With exactly one other side active and the match not on a turn limit, a last bullet follows: `- Last enemy: {home name} is the only side left. Only knocking it out wins, by taking its home's cities or every city it holds. A city outside its home helps only as a step toward it. A "campaignTarget" you name may be up to 30 land steps away, or 30 steps by sea.` The two numbers are `CAMPAIGN_REACH_LIMIT_STEPS` and `CAMPAIGN_SEA_REACH_LIMIT_STEPS`. When the target's holder is an active pact partner, `- Agreement: you have an active pact with {owner}, which holds {target}. Marching on {target} breaks that pact.` follows the target bullet. With the talk stage off, or with no agreement kind offered, there are no pact partners, so it never prints.

  For a sea objective (`approach: 'sea'`), one Approach bullet replaces the staging hex and phase bullets: `- Approach: by sea. Fewer than half your ground units can reach <target> by land, so the engine sails the campaign there in campaign lifts. Active Operations shows the lift.`

  The defender bullet names the number of enemy ground units within `CAMPAIGN_HOME_DEFENSE_RADIUS` (3) of the units at home, and adds `At most half your ground units stay home.` when `homeDefenseCapped` is true. An unexplored city names a home only when exactly one active enemy home contains it, and it reports no known fortifications.

  Assemble states how many of the threshold stand within `CAMPAIGN_MASS_RADIUS` (2) of the staging hex. That threshold is `campaignAssaultThreshold`: the smaller of the posture's minimum and the ground-unit count, and at least 1. On `overland` the minimum is `CAMPAIGN_ASSAULT_MIN_UNITS` (6). `blitz` passes half of that, so the minimum is 3. Assault states how many stand within that radius of the staging hex or the target, and the count that falls back to assemble.
- **Model use:** the city and the hex campaign units are gathering on. Campaign Orders names the standing order for each campaign unit that should change, and for each home defender still marching on the target or staging hex. A campaign unit with no standing order gets that order as its Suggested Destination, except embarked infantry or armor, which get none.

#### `## Active Operations`

- **Include:** when standing orders are on, the consult is not a battle, and the seat has a campaign plan, a stored operation, an Operation Options table, or a refusal note from the previous turn. **Omit** when it has none of those. A campaign plan alone is enough. The other bullets are present only when an operation is stored. Inside the briefing the heading is shifted to H2 and the section follows Campaign Objective, or follows the operational map when there is no campaign. A no-briefing situation message keeps the H1 and places the section after Campaign Objective and before Standing Order Status. It does not require `region_vs_region`.
- **Content:** the campaign bullet first when a plan exists, then one bullet per operation, in id order, from `buildOperationsSection`.

  The campaign bullet is `- campaign: by land to` the target. In assemble, with a staging hex, it says how many of the threshold are within `CAMPAIGN_MASS_RADIUS` of that hex, and uses `is` when that count is 1. In assault, or when there is no staging hex, it ends with `Assaulting.` For a sea objective it is `- campaign: by sea to` the target, then either `Campaign lift <id> is carrying the force.` when a campaign lift whose objective is the campaign target is stored (the lowest id when there are several) or `Waiting for a campaign lift: enough ground units at a port and ships to carry them.`

  A campaign lift's bullets use the sea sentences below, with `campaign lift by sea to` in place of `by sea to` and `campaign lift turned back from` in place of `turned back from`.

  A sea muster bullet names the city, its urban cells, the port, how many of the ground units and ships are there, and the ids. A sea transit bullet names the landing, how many ground units are aboard, those units' ids, and the ship ids. A sea assault bullet names the ground units marching on the city, and uses `is` when that count is 1. A return bullet names the port the ships are sailing back to, the ground-unit ids, the ship ids, and the ids of any cargo still aboard.

  An air muster bullet names the infantry marching to the airport to board the air unit. An air transit bullet says the infantry is aboard and whether the air unit drops this turn or ferries to the launch airport. An air assault bullet says the infantry has landed and holds the city. An air return names the infantry and the air unit.

  When a stored operation is present, the section ends the bullets with: "Give the units and ships named in these operations no orders unless you mean to take them out. A standing order takes out a unit that is not aboard, or a ship. A unit aboard one of their ships or air units takes no order." That sentence is omitted when the only bullet is the campaign.

  When the previous turn stored a refusal, the first line is `- Last turn:` and that text. A count of 1 uses the singular noun.
- **Model use:** leave those units and ships alone. A standing order takes out a unit that is not aboard, or a ship. An order on a unit that is aboard is refused, and the next briefing says so. A standing order on a loaded ship takes the ship and the units aboard it out together, and the operation does not unload them. An air unit in an operation does not strike; cancel the operation to get it back. `{"action":"cancel","id":"<operation id>"}` in `operations` calls the whole operation off.

#### `## Posture`

- **Include:** when standing orders are on and the consult is not a battle. **Omit** when orders are off or the consult is a battle. The section is prepended to the Active Operations string, so inside the briefing both headings shift to H2 and Posture comes first. When that operations string is empty, Posture is the whole string.
- **Content:** from `buildPostureSection`. A seat with no stored row says `- Posture: overland, the default. You have not declared one. Name one with "posture" in your reply.` A stored row names the posture, the turn it was set, and either the turn it may change or that it may change now. The next line is `- Effect:` and the sentence for that row of `POSTURE_SETTINGS`. Without a campaign, that sentence omits the campaign and land clauses.

  In a `region_vs_region` match, `buildPostureFitReport` then adds a Ships line, `- Ships: <n> of your naval cap of <cap>. On maritime a campaign lift could carry up to <n> ground units.` (`1 ground unit` for one, as in a Fit line's count), and one `- Fit, <home region>:` line per active enemy, with `(active pact)` after the name for a pact partner.

  A Fit line says how far a force is from the enemy's home (`<n> of your ground units are <steps> land steps from its home`, where the force is half the ground units not aboard, rounded up, from `campaignLandForce`, and a home is near by land at `CAMPAIGN_MAX_LAND_STEPS` (12) steps or fewer), too far to march, with or without a sea route, reachable only by sea (the seat holds an embark-legal port and the home has a city hex with a landing; no route is measured), or not reachable. Every line counts the enemy ground units on the home, from the units the seat sees.

  The postures that fit are `overland` for a home near by land, plus `blitz` while at most `POSTURE_FIT_LIGHT_GARRISON_MAX` (3) hold it; `maritime` for a home beyond the march that a sea landing can take; `overland` again for a long march with no sea route; `strangle, then maritime` when the force a landing needs (`campaignLiftRequiredUnits` for that garrison) is more than the Ships line's maritime figure, and that line names the landing needed and the maritime figure (`so a landing needs <n>, more than the <n> maritime could land`), or, when the needed force is only the minimum `OPERATION_MIN_GROUND_UNITS` (2), says `but maritime could land only <n>, fewer than the 2 any landing needs`; or `strangle` for a home out of every reach.

  The maritime figure is the smaller of twice the naval cap and the maritime lift share of the seat's ground units, rounded down. These lines are advice. The engine never sets a posture.
- **Model use:** `"posture": "<name>"` is required in every strategic reply. Send the current name to keep it; the same name as a stored posture changes nothing. A reply that leaves it out keeps the posture. With no row stored, any valid name is stored, `overland` included, and starts the hold. A different name before the stated turn is dropped and is not printed as `- Last turn:`.

#### `## Operation Options`

- **Include:** when standing orders are on, the consult is not a battle, and `operationCandidatesForSeat` returns at least one row. **Omit** when there are none. A full sea slot still leaves an air row when an air slot is free. The heading is H2 under Active Operations, which is present for the table even when no operation is stored. It does not require `region_vs_region`.
- **Content:** a table from `buildOperationOptionsSection`. Columns are Option, Objective, Method, Plan, Impact, Cost, and Risk. Letters come from `OPERATION_OPTION_LETTERS`, in the candidate order, at most `OPERATION_MENU_SIZE` (5).

  The budget cut keeps land rows first, at most `OPERATION_MENU_LAND_ROWS` (2), then sea rows, and the last `OPERATION_MENU_AIR_ROWS` (2) places stay free for air rows that exist. The printed order is the posture's `menuMethodOrder`. On `overland` and `strangle` that is land, sea, air. `maritime` is sea, air, land. `blitz` is air, land, sea.

  A match with no campaign has no land row. A land row is an enemy city within `CAMPAIGN_MAX_LAND_STEPS` (12) of half the seat's ground units (`campaignForceLandStepsByCity`), or of the nearest unit when no city is that near and the stored target is not a sea target, other than the current target. The engine's own list omits land and keeps that order, so `overland` and `maritime` are sea, then air, and `blitz` is air, then sea. A land row does not open the offer window.

  Method is the candidate's method. A land plan says the campaign turns to the city, gathers at the staging hex or marches directly when that hex is the city, and the cost is the campaign units and the march. A sea plan names the muster, the sail, and the assault. An air plan names how many infantry units muster (up to 2), whether the air unit carries or ferries them, and the drop. A count of 1 uses the singular noun. Cost is `1 ground unit` when both the force and the seat's total are 1, and `1 of 12 ground units` when the force is one and the total is not. An air row counts one air unit the same way.
- **Model use:** `{"action":"launch","option":"<letter>"}` launches that row, including a defended sea row. A city that is not listed uses `{"action":"launch","objective":"<hex code>","method":"land"}`, `"sea"`, or `"air"`. A land launch gives the campaign that target, the same as `campaignTarget`, including a named city within `CAMPAIGN_REACH_LIMIT_STEPS` (30) that the menu did not list. The id `campaign` cannot be cancelled. At most one launch per turn. An air row counts as clear. On `overland` the engine launches the first clear sea or air row on the turn after that row was offered, a clear sea city before an air row, and it launches only a row it counts as clear, which is an undefended one, or a lightly held one under a posture that allows it. Under `blitz` a sea city with one defender, counted with a unit the seat has not seen, starts that clock, and air comes before sea. It never launches a land row. A full sea slot does not clear the offer while an air row remains.

#### `### Best Options This Turn`

- **Include:** when at least one option row exists. **Omit** heading and table otherwise.
- **Items:** `BEST_OPTIONS_ROWS`, `LEGAL_DEST_OCCUPANCY`, `RANGED_LEGAL_TARGETS`, `AIR_STRIKE_ENVELOPE`.
- **Model use:** the primary source of destinations and targets; copying a row is always preferred to routing. A unit listed on an `air strike` row this turn must not also appear on a `ferry` row; strike-or-ferry exclusivity is already decided by the table, not left as a join. An `air drop` row may sit beside a strike or a ferry row. The prompt tells the model to pick one of the three. An `advance` row is a one-step move toward the campaign hex. Copy it into `explicit_move` the same way as an approach row.
- **Empty-state consequence:** when the table is absent, destinations must come from the routing tool. The prompt must say this rather than leaving the copy instruction pointing at nothing. See [`variants.md`](variants.md).

#### `## Supplemental Hex Intelligence`

- **Shape:** one bullet per assessed cell: code, terrain, which unit kinds may pass, and any notes.
- **Items:** `TERRAIN_KIND_NOTES`.
- **Include:** when at least one hex assessment exists. **Omit** otherwise.
- **Model use:** deciding whether a cell an enemy holds is approachable by the unit kind being sent.

#### `## Recent Turn Notes`

- **Shape:** up to ten prior turns (`RECENT_TURN_NOTES_LIMIT`) in ascending order. Each block is `Turn N:`, then `- Strategy: …`, then the loss lines from `buildRecentTurnLossLines`. A stored `message_text` from an older save is not printed. The record has no fog filter. Every side's losses are listed, including a fight between two other sides.

- **Sections:** `- Your Losses:` for the commander reading the notes, then `- Losses of {code}:` for each other seat, `- Losses of Neutral:`, and `- Losses of other sides:` when a stored row has no owner. A seat missing from the roster sorts after the listed seats and before Neutral. A section with nothing listed is omitted. Inside a line the reading seat is `you`. Other seats are their codes, in that same order, and Neutral is `Neutral`.

- **Lines:** units share a line when they share the owner, the responsible sides, the cause, and the hex code. The line is `  - {who}, {cause} at {code}: {units}`, plus ` (by {type counts})` when killer types are known. `{who}` is `by h1 (North America)`, `by a2 (Northern France & Belgium) and a3 (Southern France)`, `by you`, `by Neutral`, `no side responsible`, or `by unknown side`.

  A side other than the reading seat is its code followed by its home region in parentheses (`responsibleSideName`), with a trailing abbreviation such as ` (SEGAS)` dropped (`sideHomeNameKey`). A `Return fire` or `Melee attack` cause prints its note in parentheses after the label (`LOSS_CAUSE_PROMPT_NOTES`): `Return fire (the destroyed units attacked first)`, `Melee attack (units of both sides were in the same hex or cell)`. The home regions come from `homeRegionBySeatId`, built from the seat roster in `buildRecentTurnNotesSection`. When any name carries a region, every name is joined with ` and `, because regions contain commas. The `Losses of {side}:` header keeps the bare code.

  The hex is left off when none was stored, the index is not an H3 cell, or the map has no code for it. Units are snapshot ids, never display names, at most `LOSS_ENTRY_LIST_MAX` (5) ids before the line switches to type counts. For example: `by h1 (North America), Ranged attack at QX: a1-i3, a1-a2 (by 2 Armored)`.

- **Legend:** when any block has a loss line, `RECENT_TURN_LOSS_LEGEND` is printed once between the heading and the first block. The text is: Loss lines are game records, not claims by any side. "by" names the side whose units or actions destroyed the units listed, and the closing "(by ...)" counts the units that fought them. "you" is your own side, "Neutral" is the Neutral side, and every other side is named by its code, which is the Code column of the Sides table and the prefix of its unit ids, followed by its home region in parentheses. "no side responsible" means no other side caused the loss. "by unknown side" means the game could not tell, or the loss was recorded before the game kept that detail. A "Return fire" line means the destroyed units attacked first and were hit by the answering fire, so it is not an attack by the side named. In a battle, that includes an air drop that anti-air shoots down. A "Melee attack" line means units of both sides were in the same hex or cell, where they fight every turn or beat whichever side moved there.

  When a printed block's turn had battle losses, `BATTLE_LOSS_LEGEND_SENTENCE` follows it: A "Battle" line lists units destroyed in a tactical battle fought that turn, credited to the other side in that battle. It has no closing count. A battle starts on its own when units of two sides are in the same hex, and the line does not say which side fired first.

  The codes match the Code column of the talk prompt's Sides table, the Code (unit id prefix) column of the Sides table, and the `({code})` after a side's name in thread headings and stance lines. A battle orders prompt has the same Sides table, so there the codes appear in the table, the loss lines, the message threads, and the stance lines.

- **Cap:** the newest block lists every group. Each older block lists at most `RECENT_TURN_LOSS_GROUP_LINES_MAX` (12). Groups in which this commander lost units, or was one of the responsible sides, are kept first. A block that drops one group ends with `- 1 more loss group on this turn is not listed.` More than one ends with `- {n} more loss groups on this turn are not listed.`

- **Battle losses:** a unit a tactical battle destroys is listed in the block of the turn the battle was fought, under the cause `Battle` (`BATTLE_LOSS_CAUSE_LABEL`), after the six standard causes of the same side. It is credited to the other party in that battle (`battleLossResponsibleOwnerIds`) and has no killer counts. `writeBattleParentLossNotes` stores it when `recordDestroyedBattleParents` records the unit, as a strategic row keyed by the battle id. That keeps it apart from the turn's own row, which the turn's loss capture rewrites later, and keeps it through a save made in the middle of the battle. `readStrategicBattleLossesByTurn` reads those rows into the window, and a unit already in the turn's own row prints once. A turn with only battle losses still prints its block. A tactical scope shows none of this.

- **Credit:** the responsible side is the owner stored on the unit at the fight, not the prefix of its id. Cargo lost with its carrier gets that carrier's credit and hex. A missile loss names the side that launched, with one missile in the counts. A shot-down air-drop carrier is return fire, and the infantry lost with it gets the same credit and is placed at the drop hex. An air unit lost because its base became invalid names the side that took the hex, or the side that destroyed the airport, and otherwise `no side responsible`. A row with no `attribution` prints `by unknown side` and no hex.

- **Limits:** a strategic air-strike loss names every other side that struck that hex, because no striker is stored per victim, and a striker shot down before it hit is still counted. Ranged and melee counts list every unit of the side that fought, not the one that landed the hit. A strategic striker or drop carrier lost to anti-air names the other sides' units on the target hex, or that hex's controller when none stood there, and the line has no counts. When that controller is the striker's own side, or none is known, the line says `by unknown side`.

  Some removals never reach the notes: cargo aboard air destroyed when a missile or an air strike ruins the airport, an air unit and its cargo deleted because a strategic ferry's airport is already gone, and a stranded Neutral transport and its cargo. A battle fought before the battle rows existed has no Battle lines in an older save. A Battle line carries no killer counts. Melee and Battle losses do not say which side started the fight, so the combat record counts them as close combat or battle rather than as one side's attack.

- **Items:** `RECENT_TURN_NOTES`.
- **Include:** when at least one of those turns has a strategy, a loss, or units a tactical battle destroyed. **Omit** otherwise.
- **Model use:** continuity, so a plan begun two turns ago is not silently abandoned.

#### `## Production Status`

- **Include:** when production tools are enabled. **Omit** otherwise, and omit every production clause elsewhere in the prompt.
- **Content order:** the heading, own current counts against the caps, then a blank line and the maxed-type list when any type is at cap. Cost, caps, income, buildability, and spawn timing are `## Production` under `# Rules`. The naval cost clause adds `NAVAL_SEA_ACCESS_RULE_PART` (`water or coast in or next to the hex`) from `buildProductionCostRulesLine`. The blocked-queue rule is the production coaching bullet. Then `Paused Queues` when any queue is paused for occupation or a full city; then `Production Priorities` when `buildProductionPriorityLines` returns a line; then the queue table.

  `Production Priorities` (`SECTION_TITLE_PRODUCTION_PRIORITIES`) names at most one city for a missile, one for a naval unit, and one for credits, in that order. A paused queue does not count.

  On `overland`, a missile line needs a count below the missile cap, no missile already queued, and an explored enemy city inside `missileReachSet` of a builder; it names the enemy city with the most urban cells. `strangle` still names one city and skips only a builder whose own queue already includes a missile. It stops when built and queued missiles reach the missile cap.

  A naval line needs a count below `Math.ceil(caps.naval * navalPriorityCapShare)` (`NAVAL_PRIORITY_CAP_SHARE` is 0.5, and `maritime` uses 1), no naval unit already queued, and at least one explored enemy city with adjacent water.

  On `overland`, a credits line needs an economy, no queue whose next entry is `CREDITS_QUEUE_ITEM`, a treasury below `CREDITS_CITY_MIN_URBAN_PER_SIZE` (12) times `GAME_SIZE_MULTIPLIER` times `CREDITS_TREASURY_CEILING_TURNS` (10), and a builder with at least that many urban cells whose every buildable unit type, missile included, is in `getMaxedUnitTypesForPlayer`. A city that lists no buildable unit type qualifies. `strangle` doubles that urban floor, and the treasury ceiling uses the doubled floor. It names the smallest such city, and the line reads `- Credits: no city is producing credits. Queue credits in {city}, where every unit type it can build is at its cap.`

  The builder emits that subsection with `subHeading(SECTION_TITLE_PAUSED_QUEUES)`, so the situation message shows `### Paused Queues` and a standalone production section shows `## Paused Queues`. One blank line before the heading and one after. The body is one paragraph per grouped sentence, then `PAUSED_POINTS_LOST` (`A paused queue loses its production points at the end of each turn.`), then one paragraph per remedy. Occupation's paragraph (`PAUSED_OCCUPATION_REMEDY`) is `To clear "occupying units or fortifications required", end a turn with one of your units in the cell, or raise a mercenary there (Raise Options shows yes under Resumes building).` A full city's paragraph (`PAUSED_FORTIFICATION_REMEDY`) is `To clear "every city cell fortified", replace that cell's queue with set_build_queue.` A cap has no remedy paragraph. Omit the heading when nothing qualifies. A cap-only pause stays in the idle flag.

  The table's columns include `Exposed` (`EXPOSED_COLUMN_HEADER`) after `Fortified`. A city is `yes` when an active enemy unit the seat can see, or an `enemyIntel` row for an active enemy or with no owner, is within `PRODUCTION_EXPOSED_RADIUS` (4) hops. A knocked-out side and a neutral unit do not count. Any other controlled hex is `no`. The table's last column is `Building` (`BUILD_STATUS_COLUMN_HEADER`): `paused` when `buildPaused` is true or the row has any pause reason, otherwise `yes`.
- **Items:** `PRODUCTION_RULES_COSTS`, `PRODUCTION_CAPS`, `PRODUCTION_INCOME`, `PRODUCTION_CAP_QUEUE_RULE`, `PRODUCTION_TIMING`, `PRODUCTION_QUEUES`.
- **Empty-state:** when no controlled cell has an editable queue, replace the table with a single sentence saying so. When the production subsystem is unavailable, state the engine's reason rather than inventing one.
- **Model use:** decides which cells queue which type this turn.

#### `## Your Strategic Memory`

- **Include:** when memory tools are enabled. **Omit** otherwise.
- **Content:** the persistent table, the triggered-reminder table, slot usage against both limits, a blank line, then a count of stored notes not shown. The replacement sentence and the read path are `## Memory Slots` under `# Reading the Briefing`.
- **Items:** `MEMORY_PERSISTENT`, `MEMORY_TRIGGERED`, `MEMORY_LIMITS`, `MEMORY_WRITE_PATH`, `MEMORY_WRITE_LIMITS`.
- **Empty-state:** each table shows one row of `—`; the slot-usage line and the replacement sentence still appear.
- **Model use:** recovers intent from previous turns and decides what to persist now.

#### `## Standing Order Status`

- **Include:** when standing-order tools are enabled. **Omit** otherwise, along with `## Units Without Standing Orders` and every standing-order clause.
- **Items:** `STANDING_ORDER_STATE`, `ORDER_TYPE_LEGALITY`.
- **Empty-state:** one row of `—`.
- **Model use:** decides which existing missions to leave alone and which to override.

#### `### Campaign Orders`

- **Include:** when a campaign plan exists, inside Standing Order Status. **Omit** when there is no plan.
- **Content:** `Unit ID`, `Unit Type`, `Current Order`, `Campaign Order`. A row appears only when the stored standing order differs from the campaign order, or when a home defender's stored order is a march to the target or staging hex; that row's Campaign Order is `defend` on the defender's own hex. A campaign unit with no standing order stays in Units Without Standing Orders; its Suggested Destination is the campaign order, except embarked infantry or armor, which get an em dash. An orderless home defender keeps the non-campaign Suggested Destination.
- **Model use:** copy each row into an `assign_order` entry.

#### `### Units Without Standing Orders`

- **Include:** whenever the standing-order block is present, even when every unit has an order.
- **Items:** `ORDERLESS_UNITS`, `SUGGESTED_DESTINATION`.
- **Empty-state:** one row of `—`.
- **Model use:** the exact worklist for new standing orders. Units held by an operation are not listed. A bare hex is a march and may be enemy-occupied; when no enemy is observed it may lie beyond this turn's budget. A cell that starts with `defend` is defend on that hex, including when no enemy is observed. An em dash is not a march and not a defend.

#### `## Active Callbacks`

- **Include:** always inside the briefing.
- **Items:** `CALLBACK_ACTIVE_LIST`.
- **Empty-state:** one row whose event cell is `—` and whose detail cell is `None.` The callbacks coaching bullet states that omitting callbacks or sending `[]` leaves no self-chosen triggers.
- **Detail-cell contract:** the detail cell must describe the subscription in terms the model can act on — the event and its parameters, such as the unit id or the cell code it watches. Repeating the event name in both cells carries no information and does not satisfy this contract. An unfiltered `infrastructure_destroyed` watch (no `targetType`, no hex) must say that it is unfiltered and that re-subscribing uses the event with no params — not `infrastructure_destroyed(any)`. A stored H3 index that is not in the active registry is written `specified territory`. A value that is already a two-character code is left as written.
- **Model use:** decides which subscriptions to keep, since the response replaces the whole list. Omitting `callbacks` or sending `[]` clears every subscription.

### 1.6a `## Sides`

- **Include:** every orders prompt, a battle included. The table is built from the roster, so it is the same in both theaters, and a side's status changes only when it leaves the match.
- **Shape:** a Markdown table placed in the system message, immediately after the home hex lists in `# Scenario Objective (Required)`. The heading stays H2. Columns are `Side`, `Code (unit id prefix)`, `Home region`, `Status`. The commander's row is first and the Side cell ends with ` (you)`. Other seats follow in seat order. A knocked-out seat's status is `Out since turn {N}; its units are now neutral`. A Neutral row is present only when a neutral unit exists. Its prefix cell is `(keeps the prefix of the side it came from)`, its home cell is `none`, and its status states that garrisons hold their hexes and fire on any unit in range, and that a loaded ship sails to a landing, unloads, and then holds.
- **Items:** `HOME_REGION_NAMES`.
- **Model use:** tells the commander which sides are still playing.

### 1.7 `# Scenario Objective (Required)`

- **Include:** in the system message, when the scenario is the region-versus-region scenario. **Omit** for a missing or unrecognised scenario, and do not substitute region wording.
- **Content:** `buildScenarioObjectiveRulesBlock`: the scenario id; own home region name when present; `Enemy home regions:` listing every active enemy's full home name in seat order; the three knockout paths (`- Knock an enemy out at the end of a turn by any of these:`, ending with `REGION_VS_REGION_SCENARIO_NO_CITY_SNIPPET`); and the statement that every home-region outline is always visible. The home hex lists, the shared-hex line, and the territory sentence follow in the same section.

  The first path is other sides and Neutral together holding enemy-home hexes with at least the map's share of that home's original urban cells (80% on the global map, `GLOBAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE`; 90% on a regional map, `REGIONAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE`), or every hex of the home when no share applies.

  Urban-share progress is not in this section. It is `# Scenario Progress` in the situation message (`## Scenario Progress` when a briefing is attached): explored and controlled counts, home-control counts, then `buildScenarioProgressLines`, fed by `knockoutStatusForSeat` (`src/main/gameActions/knockoutStatus.ts`) in place of the earlier per-enemy progress lines.

  One `- Your side:` line gives the commander's city hex count and how many of its home's original urban cells (or hexes, under the every-hex fallback) other sides and Neutral hold. One `- {name}:` line per active enemy gives the same, plus how many of those cells the commander holds. A side with 1 to `NEAR_KNOCKOUT_MAX_CITY_HEXES` (5) city hexes gets a second line listing its city hexes with codes. For an enemy the list follows the hexes the commander has explored: `Its city hexes:`, `Its known city hexes:`, or `Its city hexes are unexplored.`

  The counts use true control, even under fog of war. Another win path is elimination of all enemy home urban production. This block is empty unless `scenarioId` is `region_vs_region`. The early reminder, `buildWinConditionReminderClause`, states the last-side, mutual-wipe, and turn-limit sentences, and it stays inside `# Your Command`.
- **Items:** `SCENARIO_ID`, `HOME_REGION_NAMES`, `WIN_CONDITIONS`, `HOME_REGION_VISIBILITY`.
- **Model use:** identifies which cells are worth taking and which must be held.

### 1.8 `# Strategic Context`

Bullets in this order.

1. **Goals**, in priority order. With the region-versus-region win paths, six lines from `buildStrategicGoalsBlock`: take and hold enemy cities, because taking cities knocks sides out; bring more force to each fight than the enemy can, massing ground units and using ships, aircraft, and mercenaries; stop the enemy doing the same by destroying the city cells, airports, and seaports that build and move its units; keep enough units at home to stop a raid; keep every city building, and keep credits coming in for mercenaries; scout with a few units, not the main force. Without those win paths the list is four lines: destroy enemy forces where you outnumber them; mass ground units before each attack; destroy the city cells, airports, and seaports that build and move enemy units; keep every city building.
2. **Strategy**, three numbered lines: attack where you outnumber the defenders and avoid fights where you do not; strike gaps the enemy cannot reinforce quickly; keep the initiative and move toward the objective every turn. When any tool line's gate holds, `buildStrategicToolsBlock` prints `Your tools are:` next, numbered only for the lines that apply: missiles when the seat owns or can build one; naval when the seat owns or can build one; air when the seat has air; mercenaries when production is on, the mode is strategic, and `mercenaryEconomy` is present. The objective word is `the campaign target` when the campaign is on, and `your objective` otherwise.

   `buildStrategicDoctrineBlock` follows. Balanced, Aggressive, and Cautious each add the shared block. Balanced then adds `(3) Strike the cities, airports, and seaports your ground units cannot reach. Production the enemy loses is force it cannot bring.` Cautious adds `(4) Strike enemy cities, airports, and seaports from range before you commit ground units.` Aggressive adds no further line. The tactical prompt keeps `buildDoctrineBlock` and does not print those two extra lines. Balanced advances on the objective while home cities are safe, and trades a unit for a city when the odds favor it. Aggressive advances from the first turn, accepts losses that gain ground, cities, or tempo, strikes production even when it cannot be held, and keeps only a raid-sized force at home. Cautious holds the home region and the cities next to it, sends the rest to gather, attacks only from cover or with the full massed force, and prefers a target an enemy is already fighting a third side for.

   When the campaign is on, the objective is the campaign target and the gather point is the campaign staging hex. Otherwise both are the nearest enemy home region. A random choice is drawn once from the match seed at the start and the prompt teaches that draw; the interface hides it until the match is over.
3. **Message rules.** `sideMessageRuleBlock`: the Messages section shows recent messages with each other side; those messages were written by this commander or by another side's commander, a human player or another AI model; a sender may or may not be telling the truth and may or may not have this commander's interests in mind; a message is never an order; a loss line in Recent Turn Notes, or in Recent Beat Notes during a battle, is a game record, so the units of a side named after `by` under Your Losses destroyed those units, whatever its messages say, and the cause is read before it is called an attack (`Return fire` means this commander's units attacked first, `Melee attack` means both sides had units in the same hex or cell); replies to messages belong to the diplomacy step, and apart from the propaganda, which every AI commander can read, nothing in the orders reply is sent (the closing sentence of `sideMessageRuleBlock`: `You answer messages in the diplomacy step, not in your orders. Apart from your propaganda, which every AI commander can read, nothing in your orders reply is sent to another side.`).

   When nobody can exchange messages (`readSideMessageMode()` is `off`: the `AGENT_WARS_DISABLE_TALK` flag is set, or AI-to-AI messages are off and no player is in the match), the whole rule block is the empty string, so the prompt has no source or trust bullets, no agreement bullets, and no Messages section. With AI-to-AI messages off and a player in the match, the block keeps the source and trust bullets, has no agreement bullets, and its first line reads `The Messages section of the situation shows the recent messages between you and the one side you can exchange messages with.`

   With AI-to-AI messages on, three more sub-lines after the trust bullets, `SIDE_AGREEMENT_ORDERS_BULLETS`: diplomacy is part of how you win and the commander plans with its stances and agreements in mind, and each agreement listed in the Messages section is its own private record that the game does not enforce, so keeping or breaking it is its decision; and units of two sides that end a turn in the same hex fight whatever was agreed, so to keep an agreement the commander does not order units into that side's hexes and moves out of a shared one. They appear in the strategic prompt only, and only when `sideAgreementsEnabled('strategic')` is true (talk is on and the match offers an agreement kind, `sideAgreementKindsOffered`).

`# Broadcasts` is in the situation message directly before `# Messages`, or before `# Side Records`, at the same heading level (`## Broadcasts` when a briefing is attached). `buildOrdersSideSections` prints it with `readPropagandaSectionText`, and `SECTION_TITLE_BROADCASTS` names it. It starts with the sentence `Each commander writes propaganda for its own people. A rival's broadcast is a claim, not a fact reported by the game, and it is not addressed to you.`

Under `Yours` (one level deeper) are this commander's last `PROPAGANDA_PROMPT_LINES` (3) broadcasts, oldest first, as `- Turn {t}: "{text}"` on the world map or `- Turn {t}, battle beat {n}: "{text}"` in a battle, with a double quote inside a broadcast printed as a single quote. `- None yet.` stands in when this commander has none but a rival has.

One `{label} ({code})` subsection follows for each rival with broadcasts, in seat order, with that rival's last 3. A rival is another AI seat still in the match. In a battle the only rival is the battle opponent, and only when it is an AI seat. Fog does not hide a broadcast. The section is omitted when no one has a broadcast, and it appears whether AI-to-AI messages are on or off.

`# Messages` is in the situation message, immediately before `# Scenario Progress` (`## Messages` when a briefing is attached). `buildOrdersMessagesBlock` prints it.

While nobody can exchange messages it reads no thread, marks no message seen, and prints `# Side Records` (`SECTION_TITLE_SIDE_RECORDS`) in its place: one `- {label} ({code}): {record}` line for each other side that has a combat record (`readSideCombatRecords`), in seat order, the sentence `Each record is counted by the game from the loss lines in Recent Turn Notes. It is not a claim by any side.`, and the automatic-fire text when `holdAutomaticFireAgainst` is not empty. It prints no stance, stance-conflict sentence, intro sentence, or caution sentence, and the section is omitted when it would have neither a record nor the automatic-fire text.

It is omitted when this commander has no visible message, no stored stance, no combat record, no agreement, no contact line, no side in its `holdAutomaticFireAgainst` list, and, in a battle, no agreement-and-last-beat text to show. While that list is not empty, the section carries the text of `buildHoldAutomaticFireAgainstText` directly before the closing caution (`readHoldAutomaticFireAgainstText`): the listed sides, that return fire and ordered attacks still happen, and one line for each listed side whose ranged, air, or missile attacks the combat record shows destroying this commander's units since it was listed.

Each thread is `## With {label} ({code})` (one level deeper after the shift) and the newest `SIDE_MESSAGE_THREAD_PROMPT_LINES` lines, oldest first. A line this commander has not been shown ends with `(new)`. A successful consult marks those shown lines seen. An older unread message stays unseen. `sideMessageVisibleTo` keeps out messages between other sides.

`Your stances:` lists each stored stance as `- {label} ({code}): {stance}, trust {t}, threat {h}. {reason}` with `not reported` for a score the commander never reported (the commander's own report, never another commander's), and is omitted when none are stored and no side has a record.

When any other active side has a combat record (`readSideCombatRecords`, item `SIDE_COMBAT_RECORD`), the list is headed `Your stances and records:` instead. It names every other active side, and a side that has left when a stance toward it is stored, with the same stance line for a stored stance, `no stance set.` for a side with no stance, and prints each record on the next line, indented two spaces. After the list comes the sentence `Each record is counted by the game from the loss lines in Recent Turn Notes. It is not a claim by any side.`

A record covers the same `RECENT_TURN_NOTES_LIMIT` window as Recent Turn Notes, so it includes units not listed in an older block that dropped groups. It is worded by `formatSideCombatRecord`: `Record, turns {first} to {last}:` (`Record, turn {n}:` for one turn), then `no losses either way.`, or `{code} destroyed {n} of your units (latest turn {t}): {parts}.` (`{code} destroyed none of your units.` when zero) followed by `You destroyed {m} of theirs: {parts}.` (`You destroyed none of theirs.` when zero).

The parts, in order and with zero parts left out, are `{n} when {code} attacked`, `{n} when you attacked`, `{n} in close combat or battle`, and `{n} in other ways`; for your own count the first two swap. `COMBAT_RECORD_CATEGORY_BY_CAUSE` sorts the causes: ranged, air-strike, and missile losses were started by the responsible side, return-fire losses by the victim's side, melee and Battle losses have no starter, and the rest are other. A unit credited to two sides counts for each. A unit with an unknown side, no side responsible, or no attribution counts for no one. Neutral has no row.

When the stance toward a side is cordial or friendly and that side destroyed one of this commander's units by its own attack, in close combat, or in a battle within `STANCE_CONFLICT_RECENT_TURNS` (2) turns of the current turn, `formatStanceConflict` adds `Your stance toward {code} is {stance}, but {code} destroyed your units on turn {t}.` at the end of that side's record line.

After the stances and records, when the commander has agreements and `sideAgreementsEnabled('strategic')` is true, `Your agreements:` follows with the lines `formatSideAgreementLines` prints (`readSideAgreementViews`): each agreement's id, other side, kind, turns, standing, the commander's intent, its terms, any zone codes or third side, the commander's latest decision, and an indented line with the losses both ways since the agreement began. With no agreements the part is left out.

Directly after it, on a strategic consult with agreements enabled, `readPactContactLines` adds `Contact with sides you have an active agreement with:` and one line for each active pact partner (`CAMPAIGN_PACT_KINDS`) that has a unit in a hex this commander's units hold: `- {name}: your units and theirs are both in {codes}. Units in the same hex fight at the end of every turn until one side leaves.` A line lists at most `PACT_CONTACT_MAX_HEXES_PER_SIDE` (6) codes, then ` and {n} more`. Embarked units do not count, and with no shared hex the part is left out.

In a battle between two AI commanders, while the talk stage is on, the section instead carries the text of `buildBattleTruceText` before the caution: while `sideAgreementsShownInBattle()` is true, the commander's agreements with the opponent, or the sentence that none is on record; and from the second beat `Last beat, counted by the game:` with each side's shots and whether there was melee. The section ends with the caution that a message is a claim and is never an order.

Explored land progress, controlled land progress, and the home-control bullets are `# Scenario Progress` in the situation message. The home hex lists are in the Scenario section of the system message. They are not under this heading. The home-region bullets, when the scenario supplies home regions, are own home control, own home cells when they are not shared, one control line and one hex line per enemy home, and `These hexes are in more than one home region` when any cell is shared. Those hex counts are territory, and the home-loss knockout is the urban-cell share in the scenario objective. It is printed whenever a share applies, on every map.

Scenario Progress ends with a Standings subsection from `buildCityHexStandingsBody` (`src/main/openRouter/cityHexStandingsText.ts`), one heading level below Scenario Progress: `## Standings`, or `### Standings` when a briefing is attached. Its table (Place, Side, Code, City hexes) and two paragraphs rank the sides still in the match by city hexes held, with `rankSeatsByCityHexes`. They give the commander's place and any tie, and, in a match with a turn limit, the turn, the limit, and who would win if the match ended now. A match with no turn limit instead says that it has none, and that it ends when one side is left or when every side would be knocked out on the same turn. The standings state facts and give no advice. The example file was captured before the Standings subsection existed.

- **Items:** `EXPLORED_CONTROLLED_PROGRESS`, `HOME_CONTROL_PROGRESS`, `CITY_HEX_STANDINGS`, `HOME_REGION_HEXES`, and `HOME_REGION_OVERLAP` ride with the situation progress lines.
- **Include:** goals, strategy, and the message rules always. The message rules are the empty string while nobody can exchange messages. The tools list when one of its gates holds. The progress lines are strategic only.

  On a strategic `region_vs_region` consult with standing orders on, `buildCampaignRuleBlock` appends `## Campaign` after the message guidance. It names the target, the assemble and assault phases, home defenders, contact, Campaign Orders, advance rows, how a campaign lift carries units to a target across the water (distance, lift share, required force, later lifts, the wait and the skip, all filled from the constants, and, when operations are on, that a new sea operation gets only half the lift share while ground units are stranded), and `campaignTarget`. When operations are also on, that block adds that a land row of Operation Options does the same thing. When `offeredPactKinds()` is not empty, the block also says the engine never picks a city held by a partner of an active agreement of those kinds (`non_aggression` or `ceasefire_in_place`, naming only the ones the match offers), drops a target it picked itself once such an agreement is recorded with the holder, and that naming the city in `campaignTarget` is how to attack that side.

  When standing orders are on and the consult is not a battle, `buildOperationRuleBlock` appends `## Operations` after that campaign block, or after the message guidance when the campaign block is absent. It names sea and air, that a standing order takes out a unit that is not aboard or a ship, that an order on a unit aboard an operation's ship or air unit is refused, that a standing order on a loaded ship releases the cargo with the ship and does not unload it, that an air unit in an operation does not strike, and that outside an operation a standing order does not move a unit while it is aboard a ship. When the campaign is also on, the paragraph after the Active Operations sentence says the land campaign is listed as `campaign` and that a land row gives it a new target.

  The same gate adds the command paragraph: Operation Options lists up to `OPERATION_MENU_SIZE` rows, a launch uses `operations` by letter or by a named city and method, the engine launches the first clear sea or air row on the turn after it was offered, never launches a land row, and launches only a row it counts as clear, which is an undefended one, or a lightly held one under a posture that allows it, and a cancel frees a muster or turns a force at sea back. When `offeredPactKinds()` is not empty, it adds that the engine never launches a row against a city held by an active partner of the offered pact kinds, and that the commander can launch that row itself.

  When the campaign is also on, the block ends with a paragraph saying a campaign lift is the campaign's own sea operation: it is listed and can be cancelled like one, uses a slot of its own, does not count against sea operations, its units and ships should get no orders unless the commander means to take them out, and after a cancel the engine launches no new campaign lift for `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS` (10) turns. A battle never includes it.

  The same gate appends `## Postures` from `buildPostureRuleBlock` after that Operations block. It asks for `"posture"` in every reply, says a seat is on `overland` by default until it names one, and names the four postures, the hold of `POSTURE_MIN_HOLD_TURNS` (6), and that the historical names are illustrations. With a campaign, a paragraph between the four postures and that note says which posture fits an enemy by how its home can be reached (overland for half your ground units within `CAMPAIGN_MAX_LAND_STEPS` (12) land steps, or for a longer march), points to the Posture section's Fit lines, and says Attention Flags marks a posture that does not fit the side holding the campaign target. Without a campaign, that block omits the campaign and land clauses and that paragraph. A battle never includes it.
- **Must not contain:** the standing assertion that enemy units remain in play and are actively hunting the model. It is unverifiable, and it directly contradicts the scouting directive whenever the observed roster is empty. Situational awareness of that kind belongs in the narrative paragraph, which is computed from the roster.

### 1.9 `# Air Operations Status`

- **Include:** when the opponent has at least one air unit. **Omit** the whole section otherwise, along with the air JSON fields and every air clause.
- **Content:** own and enemy air counts, the per-unit table, then the strike-envelope summary of enemy infrastructure currently reachable. The air-rules sentence and the callback-support sentence are `## Air Operations Table`. `Aboard` lists every infantry id on that air unit, up to `AIRLIFT_INFANTRY_CAPACITY` (2), sorted and joined with commas (`infantryAboardLabel`), or `none`.
- **Items:** `AIR_STRIKE_ENVELOPE`, `FERRY_DESTINATIONS`, `AIR_ORDER_RESTRICTIONS`.
- **Model use:** for each air unit, pick one of strike, drop, and ferry. When `Aboard` lists fewer than 2 infantry, the same orders list can embark infantry units from that hex, one embark row each; strategic embark runs before the drop.

### 1.9a `# Missile Forces`

- **Include:** in a strategic consultation when the opponent has at least one missile. **Omit** in a battle, and omit when the roster has no missile (`buildMissileForcesBriefingBlock`).
- **Content:** `missileForcesRulesLine`, a `| Unit ID | Hex |` table of own missiles sorted by id, then either a target table capped at `MISSILE_BRIEFING_TARGET_LIMIT` (8) or `NO_MISSILE_TARGETS_LINE`. `MISSILE_TARGETS_TABLE_INTRO` is `## Missile Targets`.
- **Model use:** copy a launch into `missileLaunches`. Best Options does not list a missile.

### 1.9b `# Mercenaries`

`buildMercenariesBriefingBlock` builds this section, and `buildConsultPromptParts` places it in the situation message after `# Missile Forces` and before `# Naval Transport Status`. When a briefing is attached, the heading is shifted one level down to `## Mercenaries`, as the air, missile, and sealift sections are.

- **Include:** on a strategic prompt when the snapshot has `mercenaryEconomy`, and either production tools are on or the seat has a mercenary. **Omit** in a battle, when the economy is absent, and when production is off and the seat has no mercenary.
- **Content:** When production is on, credits are 0, the seat owns no mercenary, nobody can be rehired, and `raiseOptionRowsForSeat` is empty, the section is the heading plus `Treasury: 0 credits. No one to rehire.`

  Otherwise the situation section starts with `formatMercenaryFundsLine`, then separate paragraphs, each omitted when it does not apply: a forecast sentence from `formatTreasuryForecastSentence`, then the funds warning.

  The forecast steps through the seat's credits queues (`creditsQueueRowsForSeat`: cities the seat controls whose next queue item is credits, skipping paused queues, occupation-paused cities, and rows with no remaining count; a queue that earns no points, as on a neutral border, counts only the items its banked points already pay for) for up to `TREASURY_FORECAST_HORIZON_TURNS` (100) turns. Each turn every queue adds its urban cells to its banked points, buys whole items up to its remaining count at `creditsItemCost()` points for `CREDITS_PER_ITEM` credits each, and then upkeep is paid. `projectCreditsQueues` returns the turns of cover and the credits still queued. Cover is null when upkeep is 0 or a queue still pays at the horizon.

  The sentence is absent when upkeep and queued credits are both 0. With `q` queued credits and `n` cover turns it reads `Your credits queues hold {q} more credits.` (no upkeep), `Your credits queues hold {q} more credits. With them, the treasury covers upkeep for at least 100 more turns.` (null), `... for {n} more turns.` (`1 more turn` for one), or `Your credits queues hold {q} more credits, but the treasury cannot cover this turn's upkeep.` (0). With nothing queued it reads `No credits are queued, so the treasury covers upkeep for {n} more turns.` or `No credits are queued, and the treasury cannot cover this turn's upkeep.`

  The estimate ignores hire orders that have not filled and Keep building on an empty queue. With production on and `isTreasuryDeep` true, the paragraph ends with `Your {credits} credits are more than you need: spend them on mercenaries before you queue more credits, and queue units instead of credits where a city can still build them.` (alone when the sentence above is empty). With production off the section can still show, and the sentence is left out.

  `MERCENARY_FUNDS_WARNING` shows exactly when cover turns are 0: `Warning: unless more credits come in this turn, random mercenaries desert to Neutral at the end of it.` With production on, `MERCENARY_FUNDS_WARNING_ACTION` follows: `Queue more credits, and do not raise or rehire mercenaries this turn. Firing a mercenary you can spare also stops its upkeep.`

  `buildMercenaryRule`, when production is on, and `buildMercenaryUpkeepRule`, when production is off and the seat has a mercenary, are `## Mercenaries` under `# Rules`. An owned mercenary keeps the situation section at 0 credits. `formatMercenaryFundsLine` names the hire amount already taken from the balance, and `MERCENARY_FUNDS_WARNING` follows when credits are below upkeep. `buildMercenaryRule` takes the fee when the order is placed, returns it when the order is removed, and returns it for any count the end of the turn does not fill.

  The seat's mercenaries follow. When production is on and the match is region versus region, a `### Firing Risk` subsection (`buildMercenaryFiringRiskBlock`, `fireWouldKnockOut`) follows when a non-embarked mercenary stands in a controlled, unfortified home hex. It is a heading, one opening paragraph, a blank line, and a table, with a `…and {n} more.` line past `MERCENARY_BRIEFING_MAX_ROWS`. The paragraph says how much of the home Neutral and other sides already hold, counting home hexes Neutral units stand in, under the share rule or the every-hex rule. The columns are `Home Hex`, `Original Urban Cells`, `Your Mercenaries` (at most 4 ids, then `, +{n} more`), and `If Fired`: `refused: knocks you out`, `fights your units there; Neutral takes it if it wins` (a regular unit or a second mercenary of the seat stays in the hex), or `Neutral takes it at the end of the turn`. Refused rows sort first, then larger hexes. Only when production is on, rehire candidates and raise options follow those.

  The Raise Options table's columns are `Hex`, `To Campaign Target`, `Enemy Units Within 2`, `Chokepoint`, `Capacity`, `Resumes building`, and `Options`. `Options` lists the types `evaluateHexHire` still allows, so a seaport with no sea access does not list naval. Distance is `computeGridDistanceWithPathFallbackPure` to the campaign target, or an em dash when there is no campaign or the distance is null. Enemy units are other seats within `RAISE_OPTIONS_ENEMY_RADIUS` (2); a neutral is not an enemy. Chokepoint is `yes` when land-passable neighbors are at most `CHOKEPOINT_MAX_PASSABLE_NEIGHBORS` (3). The attention line walks every row, including rows past the tenth displayed row. `Resumes building` is `yes` for a cell where the seat has city cells but cannot build for lack of occupying units or fortifications (`listOccupationPausedHexes`). Those rows sort first, then cells nearest the campaign target, then cells nearest the seat's units.

  `buildProductionSubmitClause` appends `MERCENARY_ENVELOPE_ROWS_SENTENCE` when production tools are on; it names the `dismiss_mercenary` row. The Mercenaries section does not repeat it. `buildMercenaryRule` ends with two paragraphs on firing: a `dismiss_mercenary` row turns the unit Neutral at once with a defend order, drops its orders, and is refused for a mercenary aboard a ship, a ship with units aboard, or a fire that would knock the side out; and a fired unit left alone in an unfortified cell takes the cell for Neutral. Upkeep in that rule is `infantry 5 (Advanced 10), armor 10 (20), naval 25 (50), air 15 (30)`.
- **Model use:** decides whether to queue credits and which hire rows to add. The Sides block adds `MERCENARY_ID_PREFIX_NOTE` when any unit in the match is a mercenary.

### 1.10 `# Naval Transport Status`

- **Include:** when the opponent has at least one naval unit. **Omit** the whole section otherwise, along with the sealift actions, the routing-tool land-target clause, and the naval combat clause.
- **Content:** the per-unit table and the nearest embark cell per unit. The embark sentence and the airlift sentence are `## Transport`. An air-only roster omits this heading.
- **Items:** `EMBARK_STATE`, `EMBARK_HEX`, `EMBARK_LEGALITY`, `NAVAL_MOVEMENT_DOMAIN`.
- **Model use:** decides whether land force crosses water this turn and from where.

### 1.11 `# Available Tools`

- **Content order:** intro paragraph, numbered lines for exactly the enabled tools, then the tool-mechanic bullets under `## How to Use These Tools Effectively` (briefing-already-contains, tool-call batching, memory tiers, production query/set; see [source-inventory.md](source-inventory.md) section 2.4). The guidance bullets from section 4 are `# Orders Guidance`, after the tools section. The intro says the briefing is in the situation message.
- **Intro when a briefing is present, planning or assessment tools are on, and standing-order tools are on:** The intro says the standing-order status is already in the briefing, and that `query_orders` is only for a rare detail. When memory tools or production tools are on, the next sentence names those calls as the selective ones.
- **Batching bullet:** always present when any tool is listed. Independent calls to the same tool go together in one reply as parallel tool calls; the model waits for a result only when the next call's arguments depend on it.
- **Items:** `TOOL_CATALOG`.
- **Include:** always. **Empty-state:** the heading plus `No tools available.`
- **Tool line contract:** each line names the tool, its parameters, and what it returns. When planning tools are enabled, `get_map` is offered and its disk is clipped to the loaded strategic cells. The routing tool's line states that it should be skipped when the destination already appears as an option row for that unit. The routing tool's naval land-target clause is included only when the opponent has naval units. When the roster has air and the consult is strategic, `AIR_PLAN_ROUTE_PROMPT_SUFFIX` adds that an air result is the airport chain and its hop count, and that `orderToHexCode` is copied into `ferryOrders.destination`, not `explicit_move`. That sentence is omitted in a battle and when the roster has no air.

### 1.12 Observed enemy roster line

- **Shape:** one line, `Enemy units (currently observed):`, with each side's summaries introduced by that side's home name and a colon, in seat order, then Neutral. The empty phrasing is `Enemy units (currently observed): none. Enemy units may be out of view; actively scout to reacquire contact.`
- **Items:** `ENEMY_ROSTER_OBSERVED`.
- **Include:** always.
- **Model use:** a compact target list that does not require re-reading the unit table.

### 1.13 Response envelope contract and example

Contract text in section 3; the example immediately follows it and must be consistent with it. Both are always included. The example unit ids must use an `example-` prefix so they cannot collide with live snapshot ids. The parse-repair schema uses the same prefix. The production example must not queue a type that is commonly at cap (prefer air over infantry). The example is compact JSON with no markdown fence. When the request attaches the JSON schema, the skeleton line and the strict-schema line are omitted; the field meanings, the action list, and the example stay.

## 2. Table column contracts

Columns are exact and ordered. A later contract test should assert header cells verbatim.

| Table | Columns |
| --- | --- |
| Unit status | `Unit ID`, `Type`, `Hex`, `Nearest enemy + distance`, `Threat severity`, `Action needed` |
| Best Options | `Unit IDs`, `Action`, `Target Hexes`, `Target Units`, `Target Infrastructure`, `Odds` |
| Controlled hex queues | `Hex`, `Urban Hexes`, `Fortified`, `Exposed`, `Airports`, `Seaports`, `Available Unit Types`, `Current Queue`, `Building` |
| Memory persistent | `Key`, `Updated Turn`, `Content` |
| Memory reminders | `Key`, `Tier`, `Recurring`, `Content` |
| Standing order status | `Unit ID`, `Unit Type`, `Order Type`, `Destination / Target`, `Status`, `Next Move`, `Turns Remaining`, `Attention` |
| Units without standing orders | `Unit ID`, `Unit Type`, `Suggested Destination` |
| Air operations | `Unit ID`, `Base Hex`, `Aboard`, `Base Intact`, `Base Controlled`, `Enemy Unit Targets`, `Strikeable Urban`, `Strikeable Airports`, `Strikeable Seaports`, `Ferry Destinations` |
| Naval transport | `Unit ID`, `Hex`, `Your control`, `Seaport Here`, `Aboard`, `Capacity Used`, `Nearest Embark Hex` |
| Active callbacks | `Event`, `Details` |

An approach row's Target Units cell lists at most three nearest enemy ids (`APPROACH_TARGET_UNITS_LISTED`). When more enemies share that distance, the cell ends with ` +N more`.

Cell contracts that carry meaning beyond the column name:

1. **Unit status `Hex`** is a briefing code, or an em dash when the unit has no mapped position.
2. **Unit status `Nearest enemy + distance`** names the enemy unit id and the distance, followed by intel quality and, under fog, the turn it was last seen. Under fog off the distance is a hop count; under fog on it is a march or sail path length when a path exists (otherwise a hop count). When no enemy is observed the cell is an em dash, and the scouting directive is what tells the model to act on that.
3. **Unit status `Threat severity`** is one of critical, moderate, low, or an em dash.
4. **Unit status `Action needed`** is yes or no. It is yes when the unit has a legal shot this turn, or can close to the nearest enemy this turn (hop count at most the unit's movement budget, or `estimatedTurnsToReach` at most one when hops are unavailable) under a moderate or critical threat, or is on a standing march or defend walk-back whose next step recedes from that enemy — even if the standing-order status is otherwise healthy.

   When standing orders are active, a strategic unit that has no standing order is also yes when it has a Suggested Destination, a legal shot, or a Best Options approach or move/melee row. Units an operation holds are left out of those sets, so a missing standing order does not mark them yes. That extra does not apply in a tactical briefing, and it does not mark a unit that already has a healthy standing order. It is not driven by every neighbor `getValidDestinations` would return.

   An air unit is yes, and is not quiet, when Best Options lists an air strike for it, including a strike on infrastructure and including a unit holding on defend. An air unit holding on defend with no legal shot and no air-strike row is not marked yes solely because coaching tells it to ferry. A quiet rear-area unit may be annotated as quiet; the annotation never replaces the yes or no value.
5. **Best Options `Unit IDs`** may list several unit ids. Every id on the row may use that row's targets. This must be stated in the guidance bullets, not left to inference.
6. **Best Options `Action`** takes exactly one of: `air strike`, `air drop`, `ranged`, `advance`, `approach`, `ferry`, `move/melee`. Each maps to one envelope destination, per section 3.3. `advance` is a one-step move toward the campaign hex and maps like `approach`.
7. **Best Options `Target Hexes`** are already legal this turn for every unit on the row. Approach targets omit stay-put friendlies; a cell a friendly is leaving this period is listed. move/melee targets may be enemy-occupied (that is contact). Per-unit target hexes are capped at five. Each distinct action on a surviving hex is its own row, in the order air strike, air drop, ranged, approach, ferry, then move/melee, and identical rows are merged afterward. The cap is a presentation limit and the routing tool remains available for anything not listed.

   An air unit with an `air strike` row is not also listed on a `ferry` row this turn. An `air drop` row is added beside the strike or ferry row when that air unit has infantry aboard, or when an unembarked friendly infantry unit shares its hex. The air unit must be on an intact airport that is not a neutral-border hex. The drop hex is other land within strike range: an enemy unit is on it, or it has urban cells and the controller is not the air unit's owner. An air unit picks only one of air strike, air drop, and ferry. When its Aboard column lists fewer than 2 infantry, the same orders list embarks infantry units from its hex, one embark row each.

   A unit may use the same hex as its move and its ranged target; the shot resolves first (`buildAttackConstraintsClause`). An air drop ranks with an air strike for the five-row cap (`tempoActionRankForRowPriority`).
8. **Best Options `Target Infrastructure`** is the feature text for that hex. `|` in the source text is written as a space. On an `air strike` row, text from `; strike:` onward is then omitted, so a cell that listed both infrastructure and strike kinds keeps the infrastructure text. A cell with no `; strike:` suffix is otherwise unchanged. When nothing remains, the cell is an em dash.
9. **Controlled hex queues `Available Unit Types`** lists only types that can still be built, except when every available type is at cap, in which case the full list is shown with the at-cap marker. The marker string in this column and the marker quoted in the cap rule must be the same string; they come from one constant.
10. **Controlled hex queues `Current Queue`** marks a queued type that cannot currently spawn as blocked at cap. The queue table shows the ten cells with the most urban capacity, plus every further cell that has something queued, so no active queue is hidden.
11. **Units without standing orders `Suggested Destination`** has exactly three shapes.

    A bare two-character hex is an `assign_order` march. When any enemy is visible, that hex is still a one-step dest from `getValidDestinations` that strictly closes on the nearest enemy, never the unit's current hex. An enemy-occupied dest is preferred when one strictly closes, including a contested hex, and that hex is the Best Options move/melee contact. Otherwise the cell is one of that unit's approach hexes. A missing close is an em dash; an enemy-home hex is not substituted while an enemy is visible. When no enemy is visible, a ground unit outside `enemyHomeHexes` (the other active seats' lists in `homeRegionHexesBySeat`) is offered the nearest passable hex in that list, and a unit already inside it is offered the nearest passable hex there that is not in `exploredHexes` and is not its current hex. That march may lie beyond this turn's movement budget.

    A land or armor hex must be on the snapshot, pass `landUnitCanOccupyHex`, share a continent id or an island id with the unit's current hex, and stay below `STRATEGIC_LAND_MAX_WATER_PCT`. A wetter cell fails the last step of a land route, and `assignOrder` drops that march. A naval hex must be `water` or `coastal` on the snapshot, so fog-masked `unknown` is not a destination. Distance is `gridHopDistanceBetween`, and ties break by ascending H3.

    `defend` plus one space plus a hex is defend on that hex for every orderless air unit; the hex is the unit's current hex.

    An em dash means no mission was chosen: embarked infantry or armor, empty or exhausted home list, a home hex missing from the snapshot, no shared landmass, a land hex at or above the water cap, inland or fog-masked naval, or a missile. Copy the cell into `explicit_move` only when that same hex is also a Best Options Target Hex for that unit. A farther explicit move is dropped, not shortened.
12. **Air operations `Base Intact` and `Base Controlled`** are yes or no. A unit whose base is not intact or not controlled cannot ferry from it, and the prompt's air coaching must not tell it to.
13. **Naval transport `Nearest Embark Hex`** is the nearest cell where that unit may legally load, evaluated with the embark rule including the control condition.
14. **Active callbacks `Details`** describes the subscription's parameters, per section 1.6. Unfiltered infrastructure watches use the unfiltered wording in that section, never `infrastructure_destroyed(any)`.
15. **Standing order status `Attention`** is yes or no. It is yes when the order is in a warning status (`STANDING_ORDER_WARNING_STATUSES`), or when a march, pursue, or off-post defend next step recedes from the nearest observed enemy. A defend order is `holding` on its post, `en_route` while `refreshDefendPostProgress` walks it back, and, when no route back exists, `holding` on the unit's own hex, because `refreshDefendPostProgress` moves the post to the unit. A defend post the unit has no route to is refused when the order is given. Air defenders stay `holding` and do not walk. The stored next step is the move Best Options treats as this turn's departure. The walk-back is flagged only when status is `en_route` and `computed_route.nextMoveHex` is the receding step.
16. **Standing order status `Next Move`** is the briefing code of the step the order will enter next, or an em dash when no step remains. When the stored route still has a later step and turns remain, a step the unit has already entered is replaced by that later step before the briefing is built. A step the unit has not entered yet stays that step. March, pursue, defend, and patrol store that route when they queue a step, so the replacement applies to all four. A defend refresh stores the full route while the unit is off its post. On the post, and when the walk-back has no route, it stores `{"turnsRemaining":0}` with no next step, so Next Move and Turns Remaining are em dashes.

## 3. Strategic response envelope

### 3.1 Field contract

Fields, order, and presence follow [`assembly-contract.md`](assembly-contract.md) section 5.1. Strategic prompts offer the standing-order actions, memory updates when memory tools are enabled, and production orders when production tools are enabled.

Every reply requires `propaganda` directly after `strategy`: one broadcast of at most `PROPAGANDA_MAX_CHARS` (280) characters to the commander's own people, taught by `buildPropagandaFieldParagraph('turn')` as the paragraph after the `strategy` paragraph. It asks for one persona that fits the commander's nation and stays the same from turn to turn with a voice of its own, points to the Broadcasts section for its recent broadcasts, asks for something new each turn without repeating, rewording, or opening the same way as a recent one, and says every other AI commander can read it, so plans and unit positions stay out. The schema lists `strategy`, `propaganda`, and `orders` in `required`. A missing or non-string value reads as an empty broadcast, which stores nothing and does not fail the consult.

A `region_vs_region` consult with standing orders on also offers optional `campaignTarget`. Omit it to keep the target. Sending the current target does not restart its phase. Sending an engine-picked target held by an active pact partner records it as the commander's own choice. The engine keeps the target until it is taken, it stops being an enemy city, or no ground unit can reach it by land or by a campaign lift. An unknown or unreachable city is dropped.

A strategic consult with standing orders on also offers optional `operations` after it. One launch names a letter from Operation Options, or a hex code and `land`, `sea`, or `air` for a city that is not listed. A land launch gives the ground campaign a new target, the same as `campaignTarget`. One cancel names an id from Active Operations. At most one launch per turn. Omit the array to change nothing. A bad command is a drop reason and does not reject the reply. The next briefing prints those operation reasons once.

The same consult requires `posture` after `operations`. The value is one of `overland`, `maritime`, `strangle`, `blitz`. Send the current posture to keep it. A new posture holds for `POSTURE_MIN_HOLD_TURNS` (6) turns. The schema makes `posture` a required enum, and a reply that omits it keeps the posture. The item schema leaves `action`, `option`, `id`, `objective`, and `method` as optional strings.

When `sideAgreementsEnabled('strategic')` is true (a strategic consult with AI-to-AI messages on, in a match that offers an agreement kind, `sideAgreementKindsOffered`), the consult also offers optional `agreementDecisions` after `posture`, taught by `SIDE_AGREEMENT_DECISIONS_PARAGRAPH`. Each entry is `{"id":<agreement id>,"decision":"keep" or "break","reason":"<one sentence>"}` for an agreement the Messages section lists as active. The schema requires `id` (an integer) and `decision` (`keep` or `break`) in each entry and does not require the field. A battle consult never offers it. The contract text and the schema use the same switch, so they agree. The repair example shows `"agreementDecisions":[]`, so a copied example decides nothing.

Every consult also offers optional `holdAutomaticFireAgainst`, last in field order, taught by `buildHoldAutomaticFireAgainstParagraph('turn')` after the paragraphs above. No gate turns it off. `holdAutomaticFireAgainstWording()` (`sideAgreementGate.ts`) reads the match once per contract. The paragraph says a unit with a legal shot and no attack order fires at the nearest enemy, that a listed side is spared that automatic fire and nothing else (a world-map hex that also holds an unlisted side can still be picked), that a side should be listed only to keep an agreement or a promise to hold fire, because a listed side can still fire on its own, and taken off when that agreement ends or the side attacks, and how to replace, clear, or keep the stored list.

Promises to hold fire are allowed only while AI-to-AI messages are on and the match offers `non_aggression` or `ceasefire_in_place` (`holdFirePromisesAllowed`). Otherwise the two sentences become `List a side only when you choose to leave its units alone.` and `Take a side off the list when the side attacks you.`, so the paragraph names no agreement or promise. The sentence about where the stored list shows names the Messages section unless nobody can exchange messages, and the Side Records section then (`messagesSectionShown`). The example and the repair schema do not show the field.

One captured reply is in [`example-strategic-response.md`](example-strategic-response.md).

### 3.2 Legal actions and their required fields

| Action | Required fields | Legality rules the prompt must state |
| --- | --- | --- |
| `assign_order` | `unitId`, `order.type` plus that type's fields | `march` needs one destination code; `defend` needs one defend cell code; `patrol` needs two or more waypoint codes visited in order then looped, and a single destination is not a valid patrol; `pursue` needs an enemy unit id; a fire-withholding order needs no further fields. Air units reject march, patrol, and pursue. A march to the unit's own cell is discarded as already arrived, leaving the unit idle. Order destinations may be multi-turn goals, unlike option-table targets. |
| `cancel_order` | `unitId` | Clears the unit's standing order. |
| `explicit_move` | `unitId` or `unitIds`, `destination` | One cell for this turn only, already inside this turn's budget, including weather. The destination must be an option-table target for those units or a routing-tool result. When the option row lists several ids, emit one entry with `unitIds`. It must not be the unit's current cell; that order is ignored as already arrived and the unit holds. A farther hex becomes a standing march when standing orders are on, and is dropped, not shortened, when they are off. Friendly stacking is legal. An enemy-occupied cell is legal when it is a move/melee Target Hex. Embarked cargo debarks automatically before marching. A move that takes a unit off its defend post moves the post there. |
| `ranged_attack` | `unitId` or `unitIds`, exactly one of a target cell code or a target unit id | Only for units with a strategic reach of at least one, so never infantry. Not "ranged-only": a unit that can fire may also move in the same turn. One per unit per turn, measured from turn-start positions. A unit may fire at a cell and move into that same cell in the same turn; the shot resolves first (`buildAttackConstraintsClause`). |
| `embark` | `unitId`, `navalUnitId` | The land unit must be at a cell where loading is legal. |
| `transport_move` | `unitId` or `unitIds`, `navalUnitId`, `destination` | Moves the transport and its cargo together. |
| `disembark` | `unitId`, `destination` | Clears the cargo assignment and marches in one action. |
| `airStrikes` entry | `unitId` or `unitIds`, exactly one of a target cell code or a target unit id, `targetType` of units, urban, airport, or seaport | Within the strike radius of an intact, controlled base. One air action per unit per turn. |
| `airDrops` entry | `unitId` or `unitIds`, `destination` | A land hex within strike range of the current intact airport, including an enemy hex. Present when the opponent has air units. One air action per unit: strike, drop, or ferry. |
| `ferryOrders` entry | `unitId` or `unitIds`, `destination` | An airport reached by a chain of controlled intact airports. Each hop is at most the ferry range, or 2 into snow when the unit lacks the snow tag. Copy an air unit's `plan_route` orderToHexCode here, not into `explicit_move`. A unit that strikes this turn must not also ferry; a ferry order for a striking unit is discarded. A drop and a ferry cannot both be ordered. |
| `missileLaunches` entry | `unitId` or `unitIds`, `targetHexCode` | Present only when the opponent has a missile and the consult is strategic. One launch per missile. The target is an explored hex within `missileRangeHexes()`. A missile cannot be given march, patrol, pursue, defend, or ranged orders. |
| `memoryUpdates` entry | write or delete with a key, and content plus tier for a write | Keys are short and restricted to letters, digits, hyphen, and underscore; content is length-limited. There is no memory write tool. |
| `productionOrders` entry | one of four closed rows | `set_build_queue` has `hex`, `unitType` (`ALL_BUILD_QUEUE_ITEM_TYPES`, including `fortification` and `credits`), and `count`. `raise_mercenaries` has `hex`, a hireable `unitType`, and `count`. `rehire_mercenary` has `unitId`. `dismiss_mercenary` has `unitId`; a commander's fire runs `executeCommanderDismissMercenary` when the row is applied, and a refusal becomes a drop reason. An entry missing `action` or a required field is dropped. At least one `set_build_queue` is required this turn when any controlled hex has `availableUnitTypes` and an empty queue, or a queue blocked at cap while another type can still be built (`PRODUCTION_REQUIREMENT_BASE`). `findIdleProductionHexes` selects a hex when an uncapped unit type, fortification, or credits can still be queued and the queue is empty or its next entry is a capped unit type. `formatProductionAttentionBullet` names those hexes in the Production attention flag, grouped by queue state and buildable types, up to `PRODUCTION_ATTENTION_LISTED_HEXES` (60). A hex whose unit types are all capped and which lists neither fortification nor credits is not named. The available-types marker is `all unit types at cap`. Fortification and credits are not unit types and are not deployment-cap alternatives. The submit clause appends `MERCENARY_ENVELOPE_ROWS_SENTENCE`. |

### 3.3 Option row to envelope field mapping

| Option row action | Envelope destination |
| --- | --- |
| `approach` | `explicit_move.destination`, or a march destination on a new standing order |
| `move/melee` | `explicit_move.destination` |
| `ranged` | a `ranged_attack` entry's target |
| `air strike` | an `airStrikes` entry's target |
| `air drop` | an `airDrops` entry's `destination` |
| `ferry` | a `ferryOrders` entry's destination |

### 3.4 Invalid output rules the prompt must state

1. The top level is an object; a top-level array is invalid.
2. Legacy top-level movement and ranged-attack arrays are invalid.
3. An entry missing a required field is dropped without comment.
4. A march or explicit_move to the unit's current cell is ignored as already arrived; the unit holds.
5. Air units cannot be given march, patrol, or pursue orders. Omit when the opponent has no air units.
5a. Missiles cannot be given march, patrol, pursue, defend, or ranged orders; use `missileLaunches`. Omit when the opponent has no missile, and omit in a battle.
6. Infantry cannot be given a strategic ranged attack.
7. Friendly stacking is legal; a cell holding an enemy is legal as move/melee contact.
8. More than one ranged action for the same unit in the same turn is not honoured. When air is present, the same one-action limit applies to air strike, air drop, and ferry.
9. Raw H3 strings and coordinate pairs are never valid field values.

## 4. Required strategic coaching

`# Orders Guidance` in the system prompt. `buildOrdersGuidanceSection` prints one `##` per group: Winning, Using the Briefing, Standing Orders, Air and Naval Units, Production Queues, Memory and Callbacks, Messages and Rounds. A group with no bullet is omitted. Each item is a rule the model must be told, with the reason it is needed. Wording is left to the implementer; the content is not.

1. **Win paths.** Last side standing: knock out each enemy by controlling its home region, or by destroying or taking all of its cities. On a turn-limit match, add that if the turn limit arrives first the most city hexes wins. When the match has three or more seats, also state that every other side is an enemy of the others, that a side fighting a third side is exposed, and that neutral garrisons hold and fire, with the loaded-ship exception. Carries `WIN_CONDITIONS`, `HOME_REGION_HEXES`.
2. **Firing still leaves the move.** A unit that fires can still move, and a ferried air unit arrives after ground movement. The full resolution order stays in the combat rules paragraph.
3. **Fire before moving costs nothing.** Copy a listed shot from Best Options unless its Odds show Kill below 50% and Loss at least 50%. An em dash is not that case, so an air-strike row is still copied. A shot resolves from the turn-start position and does not use the move. The model must not invent a target the table does not list. The air-strike half of this sentence is omitted when the opponent has no air units. Carries `TEMPO_RANGED_SHOT`, `ATTACK_ONE_PER_UNIT`.
4. **Copy option rows by action type.** Use the mapping in section 3.3, and route only for a destination the table does not list for that unit. Never copy a Target Hex from a row that does not list that unit; if the unit has no row, call the routing tool or leave it idle. One row may name several units; copy those ids into one `unitIds` array on a single envelope entry. Each unit gets at most one move and one shot: pick one row per action type; do not copy overlapping rows that relist the same unit. An air unit picks only one of air strike, air drop, and ferry, and embarks infantry units from its hex, one row each, when Aboard lists fewer than 2. An air unit's `plan_route` orderToHexCode is a `ferryOrders` destination, not an `explicit_move`. Carries `BEST_OPTIONS_ROWS`.
5. **Give every orderless unit a mission.** A bare hex is a march, and it may be enemy-occupied. When no enemy is observed, that hex may lie beyond this turn's budget and it is still the march destination. A cell that starts with `defend` is defend on that hex, including when no enemy is observed. Do not march an air unit. When the cell is an em dash, do not invent a march and do not invent a defend. Pursue only with an enemy unit id, not in place of that hex. Never march a unit to its own cell; that march, or an explicit_move to the unit's current Hex, is ignored as already arrived and the unit holds.

   Copy a Suggested Destination into `explicit_move` only when Best Options lists that same hex for that unit this turn. Otherwise an `explicit_move` copies a Best Options approach, advance, or move/melee Target Hex that is already inside this turn's budget, including weather, and does not copy a farther hex from the printed nearest-enemy path. Carries `ORDERLESS_UNITS`, `SUGGESTED_DESTINATION`, `MARCH_CURRENT_HEX_RULE`.
6. **Leave working missions alone, except this-turn contact and receding marches.** A unit with a healthy standing order needs no new order unless the model wants to override it; the attention column marks the ones that have stalled, and marches or defend orders whose next move recedes from the nearest enemy. A defend order with status en_route walks the unit back to its defend post; to keep the unit where it is, assign defend on its current hex. An explicit_move that takes a unit off its defend post moves the post to that destination. A this-turn move/melee Target Hex is such an override — copy it even when the unit is already marching. After a unit fires, do not leave it on a standing march that recedes from that enemy: assign defend to hold contact, cancel the march, or remarch toward the enemy. Carries `STANDING_ORDER_STATE`.
7. **Move idle air toward the fight.** An air unit only contributes when something is inside its strike radius, and rebasing costs it nothing else that turn. Any air unit with no strike available should ferry toward the fighting even when it is holding on defend, and no air unit should both strike and ferry. Carries `FERRY_DESTINATIONS`, `AIR_ORDER_RESTRICTIONS`.
8. **Route naval units to reach land targets.** Naval units cannot enter land cells; to engage a land target, move to the nearest water or coastal cell within range. Carries `NAVAL_MOVEMENT_DOMAIN`.
9. **Use sealift deliberately.** When land force must cross water, embark at a legal cell, move the transport, then disembark; loading requires a coastal cell, a land seaport with water or coast next to it, or a controlled seaport on transit water. Carries `EMBARK_LEGALITY`, `EMBARK_HEX`.
9a. **Launch missiles that have a target.** When the seat has a missile, launch every missile that Missile Forces lists a target for. Copy the first target row that names the missile into `missileLaunches`. A missile that is never launched destroys nothing. Omit when `hasMissileUnits` is not true.
10. **Scout when blind.** With no enemy observed, move to regain contact rather than hold. The orderless table's bare hex is that march: the nearest passable enemy-home hex, or the nearest unexplored hex there when the unit is already inside the region. Carries `ENEMY_ROSTER_OBSERVED`.
11. **Keep production queued.** When a controlled cell can build and its queue is empty, queue something. Keep enough credits coming in to pay your mercenaries; the Mercenaries section says how long your treasury lasts. Credits are the only way to raise mercenaries, and mercenaries are the only units you can place away from your own cities. A credits row adds 20 credits for each item and stops when its count runs out, so give it a larger count for steady income, unless the Mercenaries section says your credits are more than you need (`buildCreditsCountGuidance`).

    Production Priorities, under Production Status, names a city for a missile, a naval unit, or credits when one is worth building. Queue what it names before filling the other cities.

    Replace a queue blocked by a cap with an available unit type this turn. When every unit type a hex can build is at cap, queue credits and spend them on mercenaries. Queue fortification only in a city whose Exposed column says yes, and replace a fortification queue in a city that is not exposed with credits. A hex whose available types are all at cap and which lists neither has no alternative, so leave that queue. A city is exposed when an enemy unit the seat can see or remember is within 4 hexes.

    The response must include at least one `set_build_queue` when any controlled hex has an empty queue or a blocked-at-cap queue that still has an alternative unit type. When the Production attention flag is present, it names the hexes to queue and the types they can still build. When an attention bullet names paused queues, apply the fix in Paused Queues under Production Status. That sentence is its own paragraph inside the bullet. Carries `PRODUCTION_QUEUES`, `PRODUCTION_CAP_QUEUE_RULE`.
12. **Shared home cells count for every side that lists them.** When more than one home region lists the same cells, those cells count toward each of those sides, so holding them serves defence and attack at once. Include only when an intersection exists. Carries `HOME_REGION_OVERLAP`.
13. **Persist intent, not data.** Write a short persistent note naming this turn's objectives and the units assigned to them. Include that `memoryUpdates` write every strategic turn. When all 5 persistent slots are full, a new key replaces the oldest persistent note. Do not persist enemy positions or rosters, which the briefing already supplies fresh each turn. When the campaign is on, do not persist the campaign target either; the Campaign Objective section supplies it. Carries `MEMORY_PERSISTENT`, `MEMORY_WRITE_PATH`.
14. **Subscribe to what would change the plan.** Callbacks are chosen from the engine's event vocabulary and the response replaces the entire subscription list. Omitting `callbacks` or sending `[]` clears every subscription. An empty Active Callbacks table means there are no self-chosen triggers; under event-driven policy only engine-forced consultations remain unless the model subscribes now. Carries `CALLBACK_EVENT_VOCABULARY`, `CALLBACK_REPLACE_SEMANTICS`.
15. **Spend the tool budget on unknowns only.** Rounds are limited. After the last round, tools are withdrawn and you get one reply to submit orders; once destinations are chosen, submit. Carries `TOOL_CATALOG`, `TOOL_BUDGET_WARNING`.

Claims the builders **omit** from strategic coaching (tests forbid the substrings):

- That every unfired legal shot is damage given up for free. Item 3 states that a shot is free of movement cost and that the model chooses each target. The engine sweep is described only through the `holdAutomaticFireAgainst` texts; the coaching leaves it out on purpose (`TEMPO_SWEEP_SILENCE`).
- That the engine will fire, move, or otherwise act for any unit the model leaves unordered. The `holdAutomaticFireAgainst` texts are the one exception, and they speak of fire only.
- Any unconditional claim about what an enemy is currently doing or intending.
- The full resolution order, the hold-fire rule, casualty order, and friendly stacking. The combat rules paragraph states them. Hold fire is included there only when standing-order tools are on.
- Any instruction to call a tool that is not in this consultation's tool list.

## 5. Weak-model join rules

1. **No cross-table arithmetic.** Every action the model must take is fully specified on one row of one table. It must never need to combine a distance from the unit table with a cell from the map to compute a destination.
2. **One helper per shared meaning.** When any enemy is visible, suggestions and approach rows both call `pickApproachHexesTowardNearestEnemy`. Suggestions read `getValidDestinations`, not `getValidDestinationsUnoccupied`. They take a closing enemy-occupied dest first, including a contested hex, and only then the unoccupied closing dests that approach rows use. A contact suggestion matches the move/melee row, not the approach row. When no enemy is visible, the suggestion is the enemy-home march in section 2 item 11, or defend on the current hex for every orderless air unit, and it does not call `pickApproachHexesTowardNearestEnemy`. If either contact surface changes its source, both change together or the prompt starts contradicting itself.
3. **Every worklist is enumerated.** The action-needed column, the orderless table, and the option rows are the three worklists. Each lists its members explicitly; none requires the model to derive membership from a rule.
4. **A capped list says what it caps.** Attention flags cap at five bullets and name at most twelve ids in the aggregate bullet, and in both cases the remainder is still reachable in the unit table. The unit table itself is never capped.
5. **Empty is stated, not implied.** Every table has a defined empty form, so an absent row is never ambiguous between "none" and "omitted".
6. **One name per thing.** A unit is its id, a cell is its code, and neither has a second label anywhere in the prompt.
