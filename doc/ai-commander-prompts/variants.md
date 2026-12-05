# Runtime variants

What changes, surface by surface, for every gate the engine can present. Rows describe **emitted** behaviour. A surface that does not change says `unchanged`.

Surfaces in every table: **system** (the stable system message), **user** (the opening at the end of the situation message), **tools** (the enabled tool list), **envelope** (the response object), **coaching** (rules and heuristics inside the system message), and **empty-state**. The situation message also holds the clock, the briefing, and the live counts. A system row that names one of those says so.

## 1. Fog of war

Gate: `state.fogOfWarEnabled` on the snapshot, resolved by `isFogOfWarEnabled` (default on). The snapshot handed to prompt assembly is already filtered by `getGameStateForPlayer`, so the prompt never applies fog itself.

### 1.1 Fog on, strategic

| Surface | Contract |
| --- | --- |
| system | Enemy rows in every table are limited to what the snapshot lists. Nearest-enemy cells carry intel quality and a last-seen turn. Unexplored terrain renders as unknown on the map, using the undiscovered marker. Own home region cells and the shared cells are force-visible, so home-region bullets are legitimate even for unscouted ground. After the Unit Status heading, emit the intel-staleness sentence and the path-versus-Best-Options line: printed nearest-enemy distances are march or sail path lengths when a path exists (otherwise a hop count), and Best Options Target Hexes are already this-turn legal destinations even when that printed path is longer than one movement budget. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Include the staleness rule: a last-known position is a report with an age, and a report older than the retention window is dropped rather than shown as old. Include the scouting rule when the observed roster is empty. Include the path-versus-Best-Options caution so the model copies listed dests instead of treating a printed path of two-plus turns as unreachable this turn. |
| empty-state | With no observed enemy, nearest-enemy cells are em dashes and the scouting directive is present. |

### 1.2 Fog off, strategic

| Surface | Contract |
| --- | --- |
| system | Every cell is visible and explored, and every enemy unit appears. The distance-basis caveat line is **required**: printed distances are straight grid hops, not march or sail paths. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Drop the staleness rule; every report is current. Keep the hop-versus-path caution, because an enemy two hops away across water may be many turns away by sea. |
| empty-state | An empty observed roster with fog off means the enemy has no units; the scouting directive is still emitted by the roster gate and does no harm, but the goal statement is what tells the model the game is nearly over. |

The caveat lines' gates are **the meaning of the numbers**. Neither honesty line appears in a battle prompt, because both gates require the strategic resolution. If fog-off distances ever become path-based, the hop-count line would be removed rather than reworded; if fog-on distances ever become hop counts, the path-versus-Best-Options line would be removed rather than reworded.

### 1.3 Tactical, either fog setting

| Surface | Contract |
| --- | --- |
| system | Every sub-unit in the footprint is visible to both sides and the narrative says so. The distance-basis caveat is **never** emitted. Fog-off does not make the battle prompt omniscient in the strategic sense; it changes nothing inside the footprint. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | No staleness rule, no scouting rule. |
| empty-state | Not reachable while the battle is live; a battle with no enemy sub-units ends rather than consults. |

## 2. Tool groups disabled

Gate: the enabled tool-name set, reduced to flags by `getToolFlags`. Each group is independent. Compound cases follow from applying each row.

### 2.1 Memory group off

| Surface | Contract |
| --- | --- |
| system | Omit the memory section entirely, including its tables, slot lines, and read and write guidance. |
| user | Do not name the memory tail. |
| tools | The memory read tool is absent from the numbered list. |
| envelope | Omit the memory tail from the contract, the example, and the repair schema. State once that memory entries are ignored when memory tools are not listed, so a model with the habit does not assume silent acceptance. |
| coaching | Drop the persist-intent rule. |
| empty-state | n/a — omission, not emptiness. |

### 2.2 Standing-order group off

| Surface | Contract |
| --- | --- |
| system | Omit the standing-order status section, the orderless table, Posture, Active Operations, Operation Options, and `## Operations` and `## Postures` under Strategic Context. |
| user | Do not name standing-order actions among the legal ones. |
| tools | The order-query tool is absent. |
| envelope | Omit the standing-order assignment and cancellation actions from the legal-action list, the example, and the repair schema. Omit `operations`. |
| coaching | Drop the orderless-unit rule, the leave-working-missions rule, and the march-to-own-cell rule. Keep the fire-withholding rule **only if** the withholding order remains issuable; when standing orders are off it is not, so drop it too and rely on the model simply not ordering an attack. |
| empty-state | n/a. |

Consequence for the narrative paragraph: the sentence counting units without a standing order is suppressed, and the attention flags emit no standing-order warning bullets.

### 2.3 Production group off

| Surface | Contract |
| --- | --- |
| system | Omit the production section, the cap lines, the queue table, the Production attention bullet, and every production clause elsewhere. |
| user | Do not name the production tail, the Production attention clause, or production doctrine. |
| tools | All four production and hire tools are absent. The situation Mercenaries section stays, as the treasury line, its forecast paragraph, and the owned-mercenary table, when the seat has mercenaries. The upkeep rule is `## Mercenaries` under `# Rules`. |
| envelope | Omit the production tail from the contract, the example, and the repair schema. |
| coaching | Drop the keep-production-queued rule and the cap rule. |
| empty-state | n/a. |

### 2.4 Planning and assessment groups off

| Surface | Contract |
| --- | --- |
| system | With planning off and standing orders also off, the situation message includes the fallback adjacent-cell listing under the unit roster: one line per own unit that names its legal empty neighbours and tells the model to omit explicit_move to stay. Naval cargo that cannot debark is listed as hold-only. Air cargo is unchanged. The response format, which stays in the system message, adds that a destination on the unit's current cell is ignored as already arrived and the unit holds. With assessment or estimation off, drop their guidance bullets. In a strategic consultation those bullets are also dropped whenever a briefing is attached, since the tools are unavailable in that configuration regardless of flags. A battle keeps its own `assess_unit` and `estimate_combat` bullets with the briefing attached, each gated on its group. |
| user | Point at the fallback listing as the only source of move destinations when it is present; otherwise point at the tools. |
| tools | The routing and distance tools disappear with the planning group; the assessment and estimate tools disappear with theirs. |
| envelope | unchanged in shape. Movement remains legal, but the destination rule changes to the fallback listing. |
| coaching | Replace the copy-options rule with the fallback-listing rule: destinations come only from that list, and the unit's own cell means hold. Drop the routing-tool clauses. |
| empty-state | A unit with no legal empty neighbour is listed as hold-only, so the model is never left inferring that an absent unit has no options. |

### 2.5 Tactical mode and tool flags

In battle the memory, standing-order, and production groups are **always** off regardless of what the flags would enable strategically, and `assess_hex` is always stripped. A tactical prompt therefore always follows rows 2.1 through 2.3, even when the same game's strategic consultations include all of them. This is not a configuration; it is a mode invariant. The planning, assessment, and estimation groups follow their flags in battle as they do strategically: `assess_unit` and `estimate_combat` are offered with battle rules when their groups are on, and row 2.4 applies when they are off.

### 2.6 Model without tool support

When the selected model's OpenRouter listing reports `supported_parameters` without `tools`, the enabled tool-name set is emptied before any surface is built, whatever the Commanders tab's tool groups say. The prompt therefore follows rows 2.1 through 2.4 together, the tool list is empty, and the requests carry neither `tools` nor `tool_choice`. The strategic Commander briefing is still attached, as it is for every strategic consultation, and the consultation policy in section 6 is unchanged. A model missing from the cached list, or listed without `supported_parameters`, is treated as supporting tools.

## 3. Roster composition

Gates: presence of each arm among the opponent's own units, presence of observed enemy units, presence of option rows, and presence of orderless units.

### 3.1 Opponent has no air units

| Surface | Contract |
| --- | --- |
| system | Omit the air operations section. Omit the air clause from the combat paragraph, so the tempo sentence names ranged attacks only. |
| user | Do not name the air or ferry tails. |
| tools | unchanged |
| envelope | Omit the air, ferry, and airDrops tails from the contract, the example, and the repair schema. |
| coaching | Drop the idle-air rule and the strike-or-ferry exclusivity rule. |
| empty-state | The section is omitted, not emitted as a row of dashes. A dash table costs context and invites the model to hunt for air options that do not exist. |

### 3.2 Opponent has no naval units

| Surface | Contract |
| --- | --- |
| system | Omit the naval transport section. Air without ships does not print that heading. The airlift sentence is `## Transport` when the side has air. Omit the naval clause from `# Rules` unless the prompt is strategic and `canBuildNaval` is true. Omit the routing tool's land-target clause. The strategic tools list still includes the naval line when `canBuildNaval` is true. |
| user | unchanged |
| tools | The routing tool's line is emitted without its naval suffix. |
| envelope | Omit `transport_move`. Omit `embark` and `disembark` only when the roster also has no air. Air without ships keeps those two. |
| coaching | Drop the naval-routing rule and the sealift rule. |
| empty-state | The naval section is omitted rather than emitted with dashes, same reasoning as 3.1, including when the side has air and no ships. |

### 3.3 No observed enemy units

| Surface | Contract |
| --- | --- |
| system | The scouting bullet under `## Using the Briefing` is always present, including when an enemy is observed. The situation message does not add a scouting sentence. When the commander still has units, the narrative's first sentence states the observed count as zero and adds that enemy forces may be out of view. When the commander has no units, that sentence stops after the counts, the scout clause is omitted, and the next sentence says the side is still in the match and should set production on the cities it still holds. Nearest-enemy cells in the unit table are em dashes. Suggested Destination follows section 3.5. The observed-enemy roster line uses its empty phrasing. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Include the scouting rule. Suppress target-selection coaching that presumes a target: the casualty rule and the tempo rule still hold as statements of how combat works, but the worklist framing that tells the model to work through ranged rows must degrade gracefully when there are no such rows. |
| empty-state | Attention flags are `None.` when no unit has a threat, a shot, or an orderless mission. When an orderless unit has a Suggested Destination or a listed one-step move, the mission bullet replaces `None.` The model's work is that mission, movement, production, and orders. |

### 3.4 No option rows

| Surface | Contract |
| --- | --- |
| system | Omit the options subsection. |
| user | Point at the routing tool rather than at the options table. |
| tools | unchanged |
| envelope | unchanged |
| coaching | Replace the copy-options rule with an explicit statement that no options are listed this period and that destinations must come from the routing tool. Do not leave a copy instruction pointing at an absent table; that is the failure mode this row exists to prevent. |
| empty-state | The subsection is absent, not present-and-empty. |

### 3.5 Only orderless units, or none

| Surface | Contract |
| --- | --- |
| system | The orderless table is emitted whenever the standing-order block is present, listing every unit without an order except units an operation holds, including its ships and air units. Embarked infantry and armor that remain in the table are an em dash whether or not an enemy is visible. When an enemy is visible, every other unit gets a bare hex when a closing cell exists, and an em dash when none does, including when the unit is already on the enemy. When no enemy is visible, a bare hex is the enemy-home march when a passable home hex remains: same landmass and below the land-route water cap for land and armor, or `water` or `coastal` on the snapshot for naval (fog-masked `unknown` is not water). `defend` plus the current hex is used for every orderless air unit. An em dash also means no such mission was chosen. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | unchanged. The orderless rule already covers both the full and empty cases. |
| empty-state | When every unit has an order, the table shows one row of dashes rather than being omitted, so the model can tell "none outstanding" from "section missing". |

## 4. Scenarios

Gate: `state.scenarioId`, which is optional on the snapshot and today has exactly one value.

### 4.1 Region-versus-region

| Surface | Contract |
| --- | --- |
| system | Include `# Scenario Objective (Required)` in the system message with the scenario id, both region names when present, the three knockout paths, and the always-visible-outlines statement, then the home hex lists and `## Sides`. `# Scenario Progress` in the situation message carries explored, controlled, and home-control counts, plus the knockout status lines (`buildScenarioProgressLines`), then the Standings subsection (`buildCityHexStandingsBody`). |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Include the win-path rule. Include the shared-home-cell rule only when an intersection exists. On a strategic consult with standing orders on, the doctrine blocks name the campaign target, and Cautious gathers to the campaign staging hex. The Campaign block says a land row of Operation Options does the same thing as `campaignTarget`, and the Operations block names the land campaign. Otherwise they name the nearest enemy home region. Balanced has its own block in every case. |
| empty-state | A region with no cells produces a progress line of zero of zero rather than a missing bullet. When the two regions are the same set, the exclusive hex lists are omitted and only the shared line and the progress lines appear. |

### 4.2 Scenario id absent or unrecognised

| Surface | Contract |
| --- | --- |
| system | Omit the scenario objective section. Omit every home-region bullet. The goal statement becomes the generic objective: destroy enemy forces where you outnumber them, mass ground units before each attack, destroy the city cells, airports, and seaports that build and move enemy units, and keep every city building. **Do not reuse region-versus-region sentences.** |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Drop the win-path rule and the shared-home-cell rule. `## Operations`, Active Operations, and Operation Options stay when standing orders are on. They do not require a scenario. The menu includes air rows and no land row, and there is no campaign bullet. The Posture effect line and the `## Postures` block omit the campaign and land clauses. A launch may name a city and a method. A refusal from the previous turn is one note line. |
| empty-state | Explored and controlled progress lines remain, since they do not depend on a scenario. |

Adding a scenario is a change to this file and to the goal statement. Silently letting a new scenario inherit region-versus-region wording is the specific regression this row forbids.

### 4.3 Tactical mode

Scenario surfaces are omitted in battle regardless of the scenario id, per [`tactical-prompt.md`](tactical-prompt.md). Posture, Active Operations, Operation Options, `## Operations`, and `## Postures` are omitted in battle too, even when standing orders are on. A battle reply does not include `operations` or `posture`.

## 5. Game size and large rosters

Gate: `state.gameSize`, normalised by `parseGameSize`, with caps from `getMaxUnitsPerType`.

| Surface | Contract |
| --- | --- |
| system | Every printed cap comes from the resolved size. The small-size table is never hardcoded, and an unrecognised or missing size resolves to the smallest size through the normaliser rather than through prompt logic. Current counts are printed against those caps, and the maxed-type list is derived from the same numbers. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | The cap rule is stated in terms of the printed caps, never as literal numbers. |
| empty-state | A size with no units of a type prints zero against that type's cap. |

Roster-volume rules that hold at every size:

1. **The unit table is never capped.** Every own unit the snapshot includes has a row. A large game means a long table; that is the intended cost of not making the model guess which units exist.
2. **Attention flags stay capped at five bullets**, with the aggregate armed-units bullet naming at most twelve ids and then stating how many further units need action. The remainder is always still reachable in the unit table.
3. **Option rows are capped per unit before merging**, and identical rows merge with their unit ids listed together. The cap is a presentation limit and the routing tool remains available for anything unlisted.
4. **The queue table shows the highest-capacity cells plus every cell with something queued**, so no active queue is hidden by the presentation limit.
5. **No other list may be truncated.** Any new cap requires stating the cap, the sort, and where the remainder remains visible, in the mode file and in this file. A summary that replaces rows with a count is only acceptable if the engine already computes that count; inventing an aggregate to save tokens is not.
6. **Grouped envelope actors are the volume valve.** The unit table stays uncapped. The completion budget is protected by accepting `unitIds` on move, ranged, air, ferry, and, when the field is present, missile-launch entries so one row becomes one JSON object, by teaching the model to pick one row per unit per action rather than copying overlapping rows, and by requiring compact JSON with no markdown fence. Both modes must teach that compact form; a prompt that still requires one object per unit at large roster size, or that shows a pretty-printed fenced example, is defective.

The largest size is the regression case for context volume. If volume forces a change, it must be a stated cap with a stated remainder, not a silently shorter table.

## 6. Consultation policy

Gate: which consultation entry point runs — every period, or only when an event fires.

### 6.1 Every period

| Surface | Contract |
| --- | --- |
| system | unchanged |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | The callback rules still apply, because subscriptions are still recorded and replaced; they simply do not gate whether the model is asked. |
| empty-state | An empty callback list is normal and carries no penalty. |

### 6.2 Event-driven

| Surface | Contract |
| --- | --- |
| system | unchanged in structure. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | State that the model is consulted when a subscribed event fires or when the engine forces a consultation, that the response replaces the entire subscription list, and that a period without a consultation is a period the model did not act in. Mandatory override ids (`first_consultation`, `deadman`, and the rest) are not listed by name. In battle, add that nothing moves in an unconsulted beat because standing orders are inert there. |
| empty-state | An empty callback list under event-driven policy means the model has no self-chosen triggers left and will only be consulted when the engine forces it. The coaching must make that consequence explicit rather than leaving an empty list looking free. |

### 6.3 Tactical beat consulted versus skipped

| Surface | Contract |
| --- | --- |
| system | A consulted beat gets the full tactical prompt. A skipped beat gets **no prompt at all**. |
| user | Skipped beat: none. |
| tools | Skipped beat: none. |
| envelope | Skipped beat: none. |
| coaching | The consulted prompt must state that an unconsulted beat is one in which its sub-units do not move, so the model does not defer a move to a beat it may never be asked about. The Active Callbacks table starts empty: strategic subscriptions are saved and the live list is cleared at battle start, then restored when the battle ends. |
| empty-state | n/a. |

### 6.4 Previous consultation reached the tool-round limit

| Surface | Contract |
| --- | --- |
| situation | Include the tool-budget warning in the situation message: the round limit, that the limit was reached before orders were submitted, and the instruction to submit promptly once information is gathered. Include it only when planning or standing-order tools are enabled, since without them there is little to over-spend on. |
| user | unchanged |
| tools | unchanged |
| envelope | unchanged |
| coaching | Strategic coaching always includes the spend-budget-on-unknowns rule; the warning is the situational reinforcement of it. Tactical coaching does not include that rule. |
| empty-state | Omit the warning entirely when the flag is not set. |

## 7. Combinations that must not fight

Each row is a pair of gates that would otherwise fight. The resolution column matches the builders.

| Combination | Resolution |
| --- | --- |
| Fog on **and** no observed enemy | Both apply. Nearest-enemy cells are dashes. When the commander still has units, the narrative says forces may be out of view. When the commander has no units, the narrative omits that clause and says the side is still in the match. The scouting directive is present. The staleness rule still appears, because dropped reports are why the roster is empty. |
| Fog off **and** no observed enemy | Both apply, but the scouting rule is redundant and must not contradict the goal statement: with full visibility an empty roster means no enemy units exist. Emit the directive from the roster gate and let the goal statement carry the meaning; do not add a second sentence claiming the enemy is hidden. When the commander has no units, the narrative omits the scout clause and says the side is still in the match. |
| Largest size **and** no air units | Caps for air still print with a count of zero, and the air section is still omitted. Cap printing and section inclusion are separate gates and must not be collapsed. |
| Tactical **and** production flag enabled | Tactical wins. No production section, no production tail, no production coaching, no production tool, and the forbidden-marker guard applies. |
| Event-driven **and** empty callback list | Both apply. The list is legitimately empty and the coaching states the consequence: only engine-forced consultations remain. |
| Briefing absent **and** planning tools on | The memory, standing-order, and production sections are emitted standalone with no briefing heading; the own-unit listing is emitted, since there is no unit table to carry it; the copy-options rule is replaced by the routing rule. Exactly one of the two paths emits these sections. |
| Briefing absent **and** planning tools off | The fallback adjacent-cell listing is the only destination source, and the own-unit listing is still emitted. |
| Fire withheld **and** a legal shot exists | The withholding order wins: the unit does not fire and the engine's fallback does not fire for it. The prompt must not imply that a withheld unit will shoot anyway, and must not imply that omitting an attack is equivalent to withholding. |
| Overlapping home regions | The shared cells appear once, in the shared-cell line, and the exclusive lists exclude them. When the regions are identical as sets, only the shared line and the progress lines appear. The shared cells count toward both win conditions and the coaching says so. |
| Option target already occupied | An enemy-occupied cell is a legal move/melee target. Approach targets omit stay-put friendlies and enemy-occupied cells. A suggested destination may name that enemy cell when moving there strictly closes. The occupancy rule stays in the coaching, because the model can also propose destinations from the routing tool. |
| Air unit given a strike and a drop or a ferry | The strike wins, and the drop and the ferry are discarded. An explicit drop wins over a ferry. The coaching states the exclusivity so the model does not spend a decision on a discarded order. |
| Air unit whose base is not intact or not controlled | It cannot ferry. The air table's base columns carry this, and the coaching must not tell such a unit to reposition. |
| Tactical destination beyond the beat budget | The order is clamped to the first reachable leg, not rejected. Human Ready still clamps. An AI consultation drops that shortened step when the sub-unit can already shoot from its current cell, unless the step enters an enemy cell or every enemy it can shoot belongs to a side in its `holdAutomaticFireAgainst` list. The coaching states both so the model does not read a held shooter as a failed order, and does not read every partial step as applied. |
| Distances are hop counts **and** the mode is tactical | The caveat line is omitted, because its gate requires a strategic cell. Tactical step counts inside one footprint do not carry the same distortion. |
| Terrain bonus on **and** origin bonus off **and** strategic | No surface changes. Terrain matching is battle-only, so the strategic prompt must not mention an origin bonus. |

## 8. Origin bonus and terrain bonus

Gate: `state.originBonusEnabled` and `state.terrainBonusEnabled` with their levels (`originBonusLevel`, `terrainBonusLevel`), read through `originBonusSettingsFromSnapshot` into `GameRuleTextGates.originBonusSettings`. On the strategic map only the origin bonus applies; in battle either flag applies. With no applicable flag, every surface is byte-for-byte unchanged. In battle the terrain bonus also turns on terrain-bonus movement ([combat rules §4.9](../combat-rules-v3.md)), which is the same at Low and High. Low and High differ only in the dice amounts: at Low the rule text says `adds 2`, the `Bonus` cell reads `+2 …`, and `originBonus` and `originBonusAmount` report 2; at High the rule text says `adds 4`, the stacking sentence names the larger amount, the `Bonus` cell reads `+4 …`, and `originBonus` and `originBonusAmount` report 4.

| Surface | Contract |
| --- | --- |
| system | The combat paragraph adds `buildOriginBonusRule` after the casualty rule. In battle with the terrain bonus on, its terrain clause ends with `TERRAIN_BONUS_MOVEMENT_PROMPT_SENTENCE` when the consulted side has armor or naval born on wetlands. Unknown birth terrain includes that sentence. The Unit Status table gains a `Bonus` column after `Hex`. With the origin bonus on, Supplemental Hex Intelligence bullets append `; origin` and the place id. |
| user | unchanged |
| tools | Tool names stay the same. `estimate_combat` reports effective values and `originBonus` (2 or 4); `assess_unit` adds `originBonusHere`, `originBonusAmount`, `birthOrigin` (the place label, not the place id), and in battle `birthTerrain`; `assess_hex` adds `origin` (the place id). In battle with the terrain bonus on, `plan_route`, `check_distance`, and the `assess_unit` beat estimates count terrain-bonus stops, and Best Options lists a stop cell as a this-beat destination. |
| envelope | unchanged |
| coaching | unchanged |
| empty-state | A unit that does not qualify reads `—` in the `Bonus` column, `[]` in `originBonusHere`, and 0 in `originBonusAmount`. |

## 9. Weather bonus

Gate: `state.weatherBonusEnabled` with its level (`weatherBonusLevel`, read through `weatherBonusLevelOf`). With the flag off, prompt text is unchanged and assessment results omit weather fields. Low and High differ only in the weather lists and amounts in `buildWeatherRule` (attack 3 lower at Low, 5 lower at High), which come from the tables in `src/shared/weatherBonusRules.ts`; `rangedAttackPenalized` and `airStrikePenalizedAtBase` stay booleans that mean any penalty.

| Surface | Contract |
| --- | --- |
| system | The turn line names the date. The Weather subsection (`buildWeatherRule`) follows Bonuses and precedes Terrain Cover whenever the weather bonus is on. A mild battle, and a map whose every hex is mild, keep that subsection and the Weather column. Tactical weather text omits the strategic movement sentence and the strategic ferry sentence. The air-strike weather sentence is included only when the consulted side has air. The cell names the weather where the unit stands, and birth tags follow in parentheses. The Air Operations `Ferry Destinations` column lists at most 8 nearest reachable airports. A hop into snow is 2 hexes when the unit lacks the snow tag. Best Options ferry rows are chain-reachable owned intact airports, then at most five per unit, so the count can be higher than the number of listed rows. Battle Best Options move targets include the weather open-ground cost for untagged infantry, matching the march planner. |
| tools | `assess_hex` adds `weather` (`null` on an unexplored hex). `assess_unit` adds `weatherTags`, `weatherHere`, `rangedAttackPenalized`, and `airStrikePenalizedAtBase`, including in battle. `plan_route` and `check_distance` estimate turns from the occupied hex's weather. `estimate_combat` uses the same ranged, return-fire, and air-strike thresholds as resolution. |
| empty-state | A unit with no tags has `weatherTags: []`. The Unit Status cell is the weather where it stands, with no parentheses. The unit tooltip omits Weather when the unit has no tags. |

## 10. Tech bonus

Gate: `state.techBonusEnabled` with its level (`techBonusLevel`, read through `techBonusLevelOf`). A missing row is off, and a present flag with no level is Low. With the flag off, prompt text is unchanged and assessment results omit `techLevel`. Low adds 2 attack for an Advanced unit and leaves defense unchanged. High adds 2 attack and 2 defense. Basic adds nothing at either level. The tier is the generated urban count of the birth hex, 21 or more for Advanced.

| Surface | Contract |
| --- | --- |
| system | The combat paragraph adds `buildTechBonusRule` after the origin bonus sentence and before the weather sentence. The Unit Status Bonus column appears when any row has an origin reason or a `techLevel`. An Advanced row appends `tech +2 attack` at Low, or `tech +2 attack and defense` at High. A Basic row with no origin bonus reads `—`. |
| tools | Names, descriptions, and schemas unchanged. `assess_unit` adds `techLevel` (`basic` or `advanced`). `estimate_combat` reports effective values and `techBonus` (`{ attack: 2, defense: 0 }` at Low, `{ attack: 2, defense: 2 }` at High). The field is omitted when both points are 0. Assumed units never qualify. |
| empty-state | The unit tooltip omits Tech when the tech bonus is off or the unit has no stamped tier. |

## 11. AI-only battle

Gate: the active battle has `leadPartyId`. A human-versus-AI battle and every strategic consult leave this off.

| Surface | Contract |
| --- | --- |
| system | The contract and the example include `exitBattle` after `orders` and before the air tails. The repair example sets it to false. |
| user | The quoted field list includes `exitBattle` in that same place. |
| tools | unchanged |
| envelope | `exitBattle` is a required boolean. Missing or non-boolean parses as false and does not drop the orders on that beat. |
| coaching | One bullet: set `exitBattle` to true when you and the other commander have agreed to stop fighting, when your side has an overwhelming numerical advantage, or when you have no order you can legally give, and set it to false otherwise. When AI-to-AI messages are off and the player is not in the battle, or nobody can message, the sentence leaves out the agreement reason (`exitBattleBullet`, `isBattleTalkEnabled`). It says the battle ends after a beat in which both commanders set it, or after `QUIET_BEATS_TO_END` (3) quiet beats in a row, that both sides then stay in the same world-map hex, and that orders in this reply still resolve. While the talk stage is on, the message rules also carry `BATTLE_TRUCE_ORDERS_BULLETS`, or `BATTLE_LAST_BEAT_ORDERS_BULLETS` when `sideAgreementsShownInBattle()` is false (section 12), and `# Messages` carries `buildBattleTruceText`. |
| empty-state | unchanged |

## 12. No agreement kind in use

Gate: `sideAgreementKindsOffered()` is false, because the match's agreement choices and the sides still in it leave no kind available. When the choices or the seats cannot be read, it is true. With some kinds available, prompts name only those kinds (`readSideAgreementAvailability`, and `offeredPactKinds` for the pact sentences); the talk side of that is in [talk-prompt.md](talk-prompt.md). When fewer than five kinds are offered, the world-map talk system text also ends its `What you may do in this step:` list with `unavailableDealsBullet`, naming the unavailable deals and telling the commander not to propose, ask for, or bargain for them. When neither `non_aggression` nor `ceasefire_in_place` is offered, `holdFirePromisesAllowed` is false even with other kinds available: the `holdAutomaticFireAgainst` paragraph says a side is listed only by the commander's own choice, and the talk automatic-fire bullet (`holdAutomaticFireAgainstTalkBullet`) says the match allows no deal to stop fighting, so the list is not to be offered or traded as a promise.

| Surface | Contract |
| --- | --- |
| system | Strategic orders drop the agreement message-rule bullets and the pact sentences of the Campaign and Operations blocks. Battle orders carry `BATTLE_LAST_BEAT_ORDERS_BULLETS`. The `holdAutomaticFireAgainst` paragraph names no agreement or promise: a side is listed only by the commander's own choice. The strategic talk text has a `Holding automatic fire:` block in place of `Agreements:`, whose bullet asks for no hold-fire promise. The battle talk text has a `Last beat:` block. |
| user | No `Your agreements` list or section and no contact lines. A battle shows the last beat's shot counts under `## Last beat` in the talk prompt, and without an agreement part in `# Messages`. |
| tools | unchanged |
| envelope | No `agreementDecisions` field in orders and no `agreements` list in the talk reply, in the contract, the schema, and the parser. |
| empty-state | A battle with no last-beat count has no truce text. |

## 13. AI-to-AI messages off

Two gates, both from `src/main/sideMessages/sideMessageModeGate.ts`:

- **Human only.** The match stores `ai_messages` as off (`areAiMessagesEnabled()` false) and a human seat is still in the match, so `readSideMessageMode()` is `human_only`. Commanders still talk to the player. Propaganda is not gated.
- **Nobody can message.** `AGENT_WARS_DISABLE_TALK` is set, or the option is off and no human seat is in the match (`readSideMessageMode()` is `off`). A missing or unreadable stored row reads as on.

### Human only

| Surface | Contract |
| --- | --- |
| talk system | `buildTalkSystemText` is called with `messagePartner` (`readTalkPromptInput`) when the player is the one addressable seat, so its first bullet under `What you may do in this step:` reads `Send one short message to {label} ({code}). In this match, that is the only side you can exchange messages with.` and so on. It offers no agreement kind (`agreementKinds: []`), so the reply has no `agreements` field and the unavailable-deals bullet stands. In a battle between two AI commanders no seat is addressable, and `requestTalk` makes no model call (`no_recipients`). |
| talk user | Threads and stances show only the player. Another side keeps its record in the Sides table, with no stance, reason, trust, or threat. |
| orders system | `sideMessageRuleBlock` is built with `onePartner`, so its first line says the Messages section shows the recent messages between you and the one side you can exchange messages with. It has no agreement or battle truce bullets, because `sideAgreementsEnabled('strategic')` is false, and a battle between two AI commanders has no exit-battle agreement reason (`isBattleTalkEnabled`, `exitBattleBullet`). The `propaganda` paragraph stays. The `holdAutomaticFireAgainst` paragraph names no agreement or promise (`holdFirePromisesAllowed` is false) and says the Messages section shows the stored list, because the section is written (`messagesSectionShown`). |
| orders user | `# Messages` holds only the player's thread and the commander's stances toward the player. Its intro names the player's side as the only side the commander exchanges messages with. No `Your agreements`, contact lines, or truce text. `# Broadcasts` stays when any commander has a broadcast. |
| tools | unchanged |
| envelope | No `agreementDecisions` field in orders. `propaganda` stays required. |
| empty-state | `# Messages` is omitted when there is no player thread, stance, record, or automatic-fire text. |

### Nobody can message

Gate: `readSideMessageMode()` is `off`. The talk side is in [talk-prompt.md](talk-prompt.md), which is never built in this variant.

| Surface | Contract |
| --- | --- |
| system | `sideMessageRuleBlock` is the empty string, so the orders system text has no `Messages from other sides:` block, no source or trust bullets, no agreement or battle truce bullets, and no closing sentence about the diplomacy step. The `propaganda` paragraph stays. A battle's exit-battle bullet leaves out the agreement reason (`exitBattleBullet`). The `holdAutomaticFireAgainst` paragraph names no agreement or promise, whatever kinds the match offers (`holdFirePromisesAllowed`), and says the Side Records section shows the stored list. |
| user | No `# Messages`. `# Side Records` takes its place when a combat record or an automatic-fire list exists. `# Broadcasts` stays when any commander has a broadcast. No `Your agreements`, contact lines, or truce text. |
| tools | unchanged |
| envelope | No `agreementDecisions` field in orders. `propaganda` stays required. |
| empty-state | `# Side Records` is omitted when there is neither a record nor an automatic-fire list. |
