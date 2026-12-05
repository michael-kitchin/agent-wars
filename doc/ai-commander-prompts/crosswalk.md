# Crosswalk

Traceability between the inventory, the information model, and the emitted assembly. Use it to answer where a fact is carried, where an existing section lives, and which engine-versus-copy rows remain.

## 1. Information items to their contract

Every item defined in [`information-decision-model.md`](information-decision-model.md) section 3, with the file and section that specifies how it is carried. "Both" means the item has a contract in each mode file and the two must not disagree.

| Item | Primary file | Section |
| --- | --- | --- |
| `HEX_IDENTITY` | [`assembly-contract.md`](assembly-contract.md) | Identity and coordinates |
| `UNIT_IDENTITY` | [`assembly-contract.md`](assembly-contract.md) | Identity and coordinates |
| `SUBUNIT_IDENTITY` | [`tactical-prompt.md`](tactical-prompt.md) | Battle framing |
| `TURN_CLOCK` | both mode files | `# Current Situation` |
| `BATTLE_FRAME` | [`tactical-prompt.md`](tactical-prompt.md) | Battle framing |
| `FOG_MODE` | [`variants.md`](variants.md) | Fog of war |
| `MAP_GRID` | both mode files | Operational map |
| `TERRAIN_CLASS` | both mode files | Operational map |
| `TERRAIN_KIND_NOTES` | [`strategic-prompt.md`](strategic-prompt.md) | Supplemental hex intelligence |
| `INFRA_PRESENCE` | [`strategic-prompt.md`](strategic-prompt.md) | Operational map |
| `CONTROL_STATE` | [`strategic-prompt.md`](strategic-prompt.md) | Operational map |
| `DISPLACED_FEATURES` | both mode files | Operational map |
| `EXPLORED_CONTROLLED_PROGRESS` | [`strategic-prompt.md`](strategic-prompt.md) | Situation message, after the scenario objective |
| `ENEMY_ROSTER_OBSERVED` | both mode files | Observed enemy roster line |
| `NEAREST_ENEMY_DISTANCE` | both mode files | Unit status table |
| `CONTACT_FLAGS` | both mode files | Unit status table |
| `THREAT_SEVERITY` | both mode files | Unit status table |
| `INTEL_FRESHNESS` | [`variants.md`](variants.md) | Fog on, strategic |
| `INTEL_STALENESS_WINDOW` | [`variants.md`](variants.md) | Fog on, strategic |
| `HOP_VS_PATH_CAVEAT` | [`variants.md`](variants.md) | Fog on and fog off, strategic |
| `OWN_UNIT_TABLE` | both mode files | Unit status table |
| `ACTION_NEEDED_FLAG` | [`strategic-prompt.md`](strategic-prompt.md) | Table column contracts |
| `ATTENTION_FLAGS` | both mode files | Attention flags |
| `STANDING_ORDER_STATE` | [`strategic-prompt.md`](strategic-prompt.md) | Standing order status |
| `ORDERLESS_UNITS` | [`strategic-prompt.md`](strategic-prompt.md) | Units without standing orders |
| `SUGGESTED_DESTINATION` | [`strategic-prompt.md`](strategic-prompt.md) | Table column contracts; weak-model join rules |
| `EMBARK_STATE` | both mode files | Naval transport status |
| `STANDING_ORDERS_INERT_IN_BATTLE` | [`tactical-prompt.md`](tactical-prompt.md) | Battle framing; required coaching |
| `BEST_OPTIONS_ROWS` | both mode files | Best options subsection |
| `BEST_OPTIONS_ODDS` | both mode files | Best options Odds column |
| `LEGAL_DEST_OCCUPANCY` | [`assembly-contract.md`](assembly-contract.md) | Combat and attack rules |
| `RANGED_LEGAL_TARGETS` | both mode files | Best options subsection |
| `AIR_STRIKE_ENVELOPE` | both mode files | Air operations status |
| `FERRY_DESTINATIONS` | [`strategic-prompt.md`](strategic-prompt.md) | Air operations status |
| `EMBARK_HEX` | [`strategic-prompt.md`](strategic-prompt.md) | Naval transport status |
| `COMBAT_STATS` | both mode files | Combat and attack rules |
| `STRATEGIC_RANGE_TABLE` | [`strategic-prompt.md`](strategic-prompt.md) | Combat and attack rules |
| `TACTICAL_RANGE_TABLE` | [`tactical-prompt.md`](tactical-prompt.md) | Combat and attack rules |
| `ATTACK_ONE_PER_UNIT` | [`assembly-contract.md`](assembly-contract.md) | Shared coaching |
| `WEGO_PHASE_ORDER` | [`assembly-contract.md`](assembly-contract.md) | Shared coaching |
| `TEMPO_RANGED_SHOT` | [`assembly-contract.md`](assembly-contract.md) | Shared coaching |
| `CASUALTY_PRIORITY` | [`assembly-contract.md`](assembly-contract.md) | Combat and attack rules |
| `ORIGIN_BONUS` | both mode files | Combat and attack rules; Unit Status `Bonus` column |
| `TECH_BONUS` | both mode files | Combat and attack rules; Unit Status `Bonus` column |
| `TERRAIN_COVER` | both mode files | Combat and attack rules |
| `HOLD_FIRE_SEMANTICS` | [`strategic-prompt.md`](strategic-prompt.md) | Combat and attack rules, when standing orders are on |
| `MOVE_BUDGET` | [`strategic-prompt.md`](strategic-prompt.md) | Combat and attack rules |
| `TACTICAL_MP_RULES` | [`tactical-prompt.md`](tactical-prompt.md) | Battle framing; combat rules |
| `FIRST_LEG_TRUNCATION` | [`tactical-prompt.md`](tactical-prompt.md) | Combat rules; required coaching |
| `NAVAL_MOVEMENT_DOMAIN` | [`strategic-prompt.md`](strategic-prompt.md) | Combat rules; required coaching |
| `ORDER_TYPE_LEGALITY` | [`strategic-prompt.md`](strategic-prompt.md) | Legal actions table |
| `MARCH_CURRENT_HEX_RULE` | both mode files | Legal actions; invalid-output rules; strategic coaching item 5 |
| `AIR_ORDER_RESTRICTIONS` | both mode files | Air operations status; legal actions |
| `EMBARK_LEGALITY` | both mode files | Naval transport status |
| `POSTURE` | [`strategic-prompt.md`](strategic-prompt.md) | Posture |
| `ACTIVE_OPERATIONS` | [`strategic-prompt.md`](strategic-prompt.md) | Active Operations |
| `OPERATION_OPTIONS` | [`strategic-prompt.md`](strategic-prompt.md) | Operation Options |
| `OPERATION_RULES` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic Context, `## Operations` |
| `POSTURE_RULES` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic Context, `## Postures` |
| `PRODUCTION_QUEUES` | [`strategic-prompt.md`](strategic-prompt.md) | Production status |
| `PRODUCTION_RULES_COSTS` | [`strategic-prompt.md`](strategic-prompt.md) | Production status |
| `PRODUCTION_CAPS` | [`variants.md`](variants.md) | Game size and large rosters |
| `PRODUCTION_CAP_QUEUE_RULE` | [`strategic-prompt.md`](strategic-prompt.md) | Production status; coaching item 11 |
| `PRODUCTION_INCOME` | [`strategic-prompt.md`](strategic-prompt.md) | Production status |
| `PRODUCTION_TIMING` | [`strategic-prompt.md`](strategic-prompt.md) | Production status |
| `MEMORY_PERSISTENT` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic memory |
| `MEMORY_TRIGGERED` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic memory |
| `MEMORY_LIMITS` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic memory |
| `MEMORY_WRITE_PATH` | [`strategic-prompt.md`](strategic-prompt.md) | Strategic memory; legal actions |
| `MEMORY_WRITE_LIMITS` | [`strategic-prompt.md`](strategic-prompt.md) | Legal actions table |
| `CALLBACK_ACTIVE_LIST` | both mode files | Active callbacks |
| `CALLBACK_EVENT_VOCABULARY` | [`assembly-contract.md`](assembly-contract.md) | Response envelope |
| `CALLBACK_REPLACE_SEMANTICS` | [`assembly-contract.md`](assembly-contract.md) | Shared coaching |
| `CALLBACK_TACTICAL_SCOPE` | [`tactical-prompt.md`](tactical-prompt.md) | Active callbacks; required coaching |
| `RECENT_TURN_NOTES` | both mode files | Recent turn notes |
| `SIDE_COMBAT_RECORD` | both mode files | Messages |
| `PACT_CONTACT` | [`strategic-prompt.md`](strategic-prompt.md) | Messages |
| `BATTLE_TRUCE` | [`tactical-prompt.md`](tactical-prompt.md) | Messages |
| `CONSULT_POLICY` | [`variants.md`](variants.md) | Consultation policy |
| `SCENARIO_ID` | [`variants.md`](variants.md) | Scenarios |
| `WIN_CONDITIONS` | [`strategic-prompt.md`](strategic-prompt.md) | Goal statement; scenario objective |
| `HOME_REGION_NAMES` | [`strategic-prompt.md`](strategic-prompt.md) | Scenario objective |
| `HOME_REGION_HEXES` | [`strategic-prompt.md`](strategic-prompt.md) | Situation message, after the scenario objective |
| `HOME_REGION_OVERLAP` | [`variants.md`](variants.md) | Scenarios; combinations |
| `HOME_CONTROL_PROGRESS` | [`strategic-prompt.md`](strategic-prompt.md) | Situation message, after the scenario objective |
| `CITY_HEX_STANDINGS` | [`strategic-prompt.md`](strategic-prompt.md) | Situation message, end of Scenario Progress. The diplomacy copy is in [`talk-prompt.md`](talk-prompt.md) |
| `HOME_REGION_VISIBILITY` | [`strategic-prompt.md`](strategic-prompt.md) | Scenario objective |
| `TOOL_CATALOG` | [`assembly-contract.md`](assembly-contract.md) | Tools versus envelope writes |
| `TOOL_BUDGET_WARNING` | [`variants.md`](variants.md) | Consultation policy |
| `JSON_ENVELOPE` | [`assembly-contract.md`](assembly-contract.md) | Shared response envelope |
| `SUBMIT_INSTRUCTION` | [`consultation-flow.md`](consultation-flow.md) | Opening user message |
| Messages from other sides | [`assembly-contract.md`](assembly-contract.md) | Shared coaching, `sideMessageRuleBlock` |
| `REPAIR_SCHEMA` | [`consultation-flow.md`](consultation-flow.md) | Repair schema contract |

No item is unmatched.

## 2. Existing strategic sections to their contract

Every heading the strategic prompt emits today, from [`source-inventory.md`](source-inventory.md) section 2.

| Existing heading or block | Disposition |
| --- | --- |
| Role line | Kept in the system message — [`strategic-prompt.md`](strategic-prompt.md) 1.1. The clock is `# Current Situation` |
| Win-condition reminder | Kept — 1.2, with an added generic form for a missing scenario |
| Scouting directive | Kept as one situation sentence — 1.3 |
| Tool-limit warning | Kept in the situation message — 1.3 |
| Coordinate preamble | Kept — 1.4 |
| Combat stats paragraph | Kept and extended — 1.5 adds casualty priority, resolution order, movement budgets, and occupancy |
| `# Commander's Briefing` | Kept — 1.6 |
| Narrative paragraph | Kept — 1.6 |
| `## Unit Status and Threats` | Kept — 1.6, uncapped |
| Omniscient hop line | Kept, re-gated on the meaning of the distances — 1.6 and [`variants.md`](variants.md) 1.2 |
| `## Attention Flags` | Kept with an explicit overflow contract — 1.6. A production bullet may follow the five unit bullets, a paused-queue pointer may follow that bullet, and a campaign bullet may follow the pointer. A missile launch bullet and a mercenary raise bullet may follow those. None of them counts against the cap. |
| `## Operational Map` | Kept — 1.6 |
| `### Best Options This Turn` | Kept — 1.6, with a contracted absent case |
| `## Supplemental Hex Intelligence` | Kept — 1.6 |
| `## Recent Turn Notes` | Kept — 1.6 |
| `# Broadcasts` | Added in the situation message, directly before `# Messages` (or `# Side Records` while nobody can exchange messages), at the same heading level. `readPropagandaSectionText` through `buildOrdersSideSections`. The commander's own last 3 broadcasts, then each rival's. Omitted when no one has a broadcast. |
| `# Side Records` | Added in the situation message in place of `# Messages` while nobody can exchange messages. `buildSideRecordsBlock` in `ordersMessagesBlock.ts`. Combat records and the automatic-fire text only. |
| `# Messages` | Added in the situation message, immediately before Scenario Progress. `buildOrdersMessagesBlock`. Stance lines carry this commander's own trust and threat. The commander's agreements and then the pact contact lines follow the records, and the automatic-fire text comes before the caution when the list is not empty. Omitted when this commander has no visible message, stance, combat record, agreement, contact line, or listed side. |
| `## Production Status` | Kept and extended — 1.6 adds the income rule. The cost line now ends with the credits sentence, and the queue table adds a Building column. |
| `### Paused Queues` | Under Production Status when a queue is paused for occupation or a full city. `###` in the situation message, `##` when production stands alone. |
| `### Production Priorities` | Under Production Status, after Paused Queues and before Controlled Hex Queues, when `buildProductionPriorityLines` returns a line. |
| `# Mercenaries` | Added. Treasury, upkeep figures, a forecast paragraph of how many turns the treasury and credits queues cover upkeep (the paragraph also says the credits are more than needed when the treasury is deep and production is on), a separate warning paragraph when they cannot, and, when production tools are on, a Firing Risk table when a mercenary stands in an unfortified home hex, and rehire and raise tables. The hire and upkeep rules are `## Mercenaries` under `# Rules`. Raise Options columns are Hex, To Campaign Target, Enemy Units Within 2, Chokepoint, Capacity, Resumes building, and Options. A production seat with 0 credits, no mercenary, no rehire, and no raise row collapses to `Treasury: 0 credits. No one to rehire.` Production off keeps the treasury and the owned-mercenary table when the seat has mercenaries. |
| `## Controlled Hex Queues` | Kept — 1.6 and 2 |
| `## Your Strategic Memory` | Kept and extended — 1.6 adds write limits |
| `## Persistent (Active Strategic Context)` | Kept — 1.6 |
| `## Reminders Triggered This Turn` | Kept — 1.6 |
| `## Standing Order Status` | Kept — 1.6 |
| `## Posture` | Added. Prepended to the Active Operations string when standing orders are on and the consult is not a battle. A missing row says the seat is on `overland`. In a `region_vs_region` match, a Ships line and one Fit line per active enemy follow the effect line. Omitted when orders are off or the consult is a battle. |
| `## Active Operations` | Added. The land campaign is the first bullet when a plan exists, then one bullet per stored operation, sea or air, after Posture when that section is present, when standing orders are on and the consult is not a battle. A sea campaign's bullet names the campaign lift carrying the force, or says it waits for one, and a campaign lift's bullets say `campaign lift by sea to`. A sea transit names the cargo ids. A sea return names the units, the ships, and any cargo still aboard. An air return names the infantry and the air unit. When a stored operation is present, the bullets are followed by the sentence to leave those units and ships alone unless taking out a unit that is not aboard, or a ship. A refusal from the previous turn is `- Last turn:` before the bullets. The heading also stays when a campaign plan exists, or when Operation Options has a row and no operation is stored. Omitted when the seat has neither a campaign plan, an operation, a row, nor a note. |
| `## Operation Options` | Added. A table of up to five letters. The budget cut is land rows first when the match has a campaign, then sea rows, and air rows in the reserved places. The printed order follows the posture. On `overland` that is land, sea, air. The engine's list omits land and keeps that order, so `overland` is sea, then air, and `blitz` is air, then sea. A land row does not open the offer. An air row counts as clear. It still prints when no operation is stored. A full sea slot does not omit an air row. |
| `## Operations` | Added under `# Strategic Context`, after `## Campaign` when that block is present, when standing orders are on and the consult is not a battle. The command paragraph names the letter launch, the named city and method, the cancel, and the engine's one-turn window. A standing order takes out a unit that is not aboard, or a ship. An order on a unit aboard an operation's ship or air unit is refused. Outside an operation, a standing order does not move a unit while it is aboard a ship. With the campaign on, a last paragraph says a campaign lift has a slot of its own and that a cancel holds off the next one for 10 turns. |
| `## Postures` | Added under `# Strategic Context`, after `## Operations`, on the same gate. It names the four postures, the six-turn hold, and that the historical names are illustrations. With the campaign on, it adds which posture fits which enemy. |
| `## Units Without Standing Orders` | Kept — 1.6 |
| `## Active Callbacks` | Kept, with a detail-cell contract — 1.6 |
| `# Scenario Objective (Required)` | Kept — 1.7 |
| `# Strategic Context` goals bullets | Kept — 1.8 |
| `# Strategic Context` strategy bullets | Kept as doctrine — 1.8 |
| `# Strategic Context` message bullet | Kept — 1.8 |
| `# Strategic Context` opening sentence about the enemy hunting the model | **Not emitted** — removed from `buildStrategicContextCoaching`; matrix tests forbid the substring |
| `Explored:` and `Controlled:` bullets | Kept in the situation message, after the scenario objective |
| Home-region bullets | Kept — 1.8 |
| `# Air Operations Status` | Kept, gated on roster instead of emitting a dash row — 1.9 and [`variants.md`](variants.md) 3.1 |
| `# Naval Transport Status` | Kept, same gating change — 1.10 and [`variants.md`](variants.md) 3.2 |
| `# Available Tools` | Kept — 1.11 |
| Tool guidance bullets | Kept, minus the free-damage claim — 1.11 and 4 |
| Observed enemy roster line | Kept — 1.12 |
| Final JSON contract | Kept — 3 |
| Final JSON example | Kept — 3 |
| Own-unit listing (briefing-absent path) | Kept — [`variants.md`](variants.md) combinations |
| Adjacent-cells fallback block | Kept — [`variants.md`](variants.md) 2.4 |
| Assessment and estimate coaching hints | Kept, gated to the no-briefing configuration only — 1.5 |
| Free-damage claim in the tempo bullet | **Not emitted** — tempo bullets say the model chooses each target; matrix tests forbid `damage given up for free` |
| `### Unit Roster` | Absent from code and dump; explicitly forbidden — 1.6 |

## 3. Existing tactical sections to their contract

From [`source-inventory.md`](source-inventory.md) section 3, derived from code only.

| Existing heading or block | Disposition |
| --- | --- |
| Role line | Kept in the system message — [`tactical-prompt.md`](tactical-prompt.md) 2.1. The beat clock is `# Current Situation` |
| Battle goal clause | Kept — 2.2 |
| Tactical coordinate preamble | Kept — 2.4 |
| Combat paragraph with res4 ranges | Kept and extended — 2.5 adds casualty priority and the resolution order |
| Infantry res4 clause | Kept — 1.7 and 2.5 |
| Air strike-anywhere clause | Kept — 1.8 and 2.9 |
| `# Commander's Briefing` | Kept — 2.6 |
| Tactical narrative | Kept — 2.6 |
| `## Unit Status and Threats` | Kept without a standing-order column — 2.6 |
| `## Attention Flags` | Kept without standing-order bullets — 2.6 |
| `## Operational Map` with the tactical legend | Kept — 2.6 |
| `### Best Options This Turn` | Kept, including airport ferry dests — 2.6 |
| `## Recent Beat Notes` | Kept, battle-scoped, renamed from Recent Turn Notes — 2.6 |
| `# Broadcasts` | Added, same block as strategic, directly before `# Messages`. Only the battle opponent counts as a rival, and only when it is an AI seat |
| `# Messages` | Added, same block as strategic, before the status sections. A battle between two AI commanders adds the truce text of `buildBattleTruceText`, and any battle adds the automatic-fire text when the list is not empty — 2.8 |
| `## Active Callbacks` | Kept with sub-unit ids — 2.6 |
| `# Battle Context` | Kept — 2.8 |
| `# Air Operations Status`, tactical form | Kept, roster-gated — 2.9 |
| `# Naval Transport Status`, tactical form | Kept, roster-gated — 2.10 |
| `# Available Tools`, tactical form | Kept — 2.11 |
| Tactical tool guidance bullets | Kept — 2.11 |
| Tactical orders clause | Kept — 3.2 |
| Movement truncation clause | Kept — 2.5 and coaching item 4 |
| Tactical callbacks clause | Kept — 4 item 10 |
| Forbidden strategic markers | Kept as a must-not-appear list — 2.7 |
| Free-damage claim in the beat tempo bullet | **Not emitted** — same as strategic |
| Everything in the always-omitted table | Kept as omissions with stated reasons — 2.7 |

## 4. Consultation messages to their contract

| Message | Contract |
| --- | --- |
| Fixed lead-in, then the situation message | [`consultation-flow.md`](consultation-flow.md): `The current situation is in the next message.`, then the clock, briefing, and opening |
| Opening user message, every branch | [`consultation-flow.md`](consultation-flow.md) 2.1 and 2.2 |
| Opening message is submit-only | [`consultation-flow.md`](consultation-flow.md) 2.3 |
| Tool result, success | 3, items 3 and 4 |
| Tool result, failure | 3, item 5 |
| Corrective message after an unusable reply | 4 |
| Repair request after unparseable output | 5 |
| Repair schema | 5.1 |
| Outcomes with no further prompt | 6 |

## 5. Variant gates to their contract

| Gate | Contract |
| --- | --- |
| Fog flag | [`variants.md`](variants.md) 1 |
| Tool flags, each group | 2 |
| Tactical mode overriding tool flags | 2.5 |
| Opponent air presence | 3.1 |
| Opponent naval presence | 3.2 |
| Observed enemy roster empty | 3.3 |
| Option rows empty | 3.4 |
| Orderless units present or absent | 3.5 |
| Scenario id | 4 |
| Game size | 5 |
| Consultation policy | 6.1 and 6.2 |
| Tactical beat consulted or skipped | 6.3 |
| Previous consultation reached the tool-round limit | 6.4 |
| Briefing present or absent | 7, combinations |
| Origin bonus and terrain bonus levels | 8 |
| Weather bonus level | 9 |
| Tech bonus level | 10 |

## 6. Facts the builders now carry (formerly listed as gaps)

These were absent or partial in an earlier assembler. The builders in `promptSpec/` emit them.

| Item | Where it appears | Builder |
| --- | --- | --- |
| `WEGO_PHASE_ORDER` | Combat paragraph, both modes | `buildResolutionOrderRule` |
| `CASUALTY_PRIORITY` | Combat paragraph and coaching | `buildCasualtySortRule` |
| `ORIGIN_BONUS` | Combat paragraph when a flag applies in the mode | `buildOriginBonusRule` |
| `TECH_BONUS` | Combat paragraph when the tech bonus is on | `buildTechBonusRule` |
| `TERRAIN_COVER` | Combat paragraph, both modes, after the weather sentence | `buildTerrainCoverRule` |
| `LEGAL_DEST_OCCUPANCY` | Combat paragraph and coaching | `buildDestinationOccupancyRule` |
| `MOVE_BUDGET` | Strategic combat paragraph | `buildMovementBudgetRule` |
| `TACTICAL_MP_RULES` | Tactical combat paragraph | `buildMovementBudgetRule('tactical')` |
| `HOLD_FIRE_SEMANTICS` | Combat paragraph and coaching when standing orders are on | `buildHoldFireRule` |
| `CALLBACK_EVENT_VOCABULARY` | Envelope callback clause | `buildCallbackVocabularyClause` |
| `PRODUCTION_INCOME` | Production status | `buildProductionIncomeRule` |
| `INTEL_STALENESS_WINDOW` | Unit status, fog on | `buildIntelStalenessRule` |
| `MEMORY_WRITE_LIMITS` | Envelope when memory updates are offered | `buildMemoryWriteLimitsClause` |
| `CONSULT_POLICY` | Coaching unconsulted-period bullets | `UNCONSULTED_TURN_BULLET` / `UNCONSULTED_BEAT_BULLET` (override ids not listed) |
| Air and naval sections omitted when that arm is absent | Both modes | `buildAirOperationsBriefingBlock` / `buildSealiftBriefingBlock` return `''` |
| Callback detail cell | Active callbacks | `formatCallbackLine` |
| Generic goal when scenario id is missing | Goal statement | `GENERIC_OBJECTIVE_SENTENCE` |

## 7. Remaining engine-versus-copy rows

From [`source-inventory.md`](source-inventory.md) section 8. Mechanics follow the engine. Wording follows the builders.

| Id | Status |
| --- | --- |
| `CAPS_V3_STALE` | Resolved in doc |
| `TACTICAL_STRUCTURE_V3` | Resolved in doc |
| `WEGO_ORDER_UNSTATED` | Resolved in combat paragraph |
| `INFANTRY_RANGE_SPLIT` | Resolved in combat paragraph |
| `TEMPO_SWEEP_SILENCE` | Narrowed: the prompt describes automatic fire only through the `holdAutomaticFireAgainst` texts, chiefly `buildHoldAutomaticFireAgainstParagraph` |
| `TEMPO_FREE_CLAIM` | Resolved: not emitted; tests forbid the substring |
| `STRATEGIC_CONTEXT_OPENING_UNCONDITIONAL` | Resolved: not emitted; tests forbid the substring |
| `HOLD_FIRE_UNGUIDED` | Resolved in combat paragraph and coaching |
| `OCCUPANCY_UNSTATED` | Resolved |
| `CASUALTY_ORDER_ABSENT` | Resolved |
| `CALLBACK_VOCAB_ABSENT` | Resolved for taught events; `territory_changed` remains untaught |
| `CALLBACK_DETAILS_THIN` | Details names parameters |
| `EMBARK_CONTROL_CONDITION` | Resolved in naval block and sealift bullet |
| `OMNISCIENT_GATE_NARROW` | Resolved |
| `FACE_CROSSING` | Resolved |
| `DUP_INJECTION` | Open as code hygiene (two call sites, one emission) |
| `USER_RULE_DUPLICATION` | Resolved: opening message is submit-only |
| `UNREACHABLE_USER_BRANCHES` | Opening remainder is empty-orders; fallback listing is the derived-flag branch |
| `TOOL_ROUND_CAP_LITERAL` | Resolved: named constant |
| `ENVELOPE_FIELD_ORDER_DRIFT` | Resolved: `ENVELOPE_FIELD_ORDER` |
| `AIR_NAVAL_DASH_ROWS` | Resolved: sections omitted |
| `GENERIC_GOAL_ABSENT` | Resolved |
| `CONSULT_POLICY_PARTIAL` | Unconsulted-period bullets exist; mandatory override ids are not listed |
| `TACTICAL_FERRY_ENVELOPE` | Envelope lists `ferryOrders` in battle when air is present; Best Options lists intact airport dests in the footprint |
