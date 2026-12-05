# Region vs region

The only persisted scenario id in 2.5.0 is `region_vs_region` (`REGION_VS_REGION_SCENARIO_ID` in `src/main/gameDb/scenarioState.ts`). A new match writes that id and stores each home on a row of the `seats` table (`readSeatRoster` in `src/main/gameDb/seatRosterStore.ts`). Combat resolution is unchanged; this page is win evaluation, visibility, and UI.

The engine under `src/` wins if this file drifts.

## Setup

The player picks two to four sides in the Sides section (`buildSeatsPayload` in `src/shared/newGameSides.ts`). Each side needs a home, and two sides cannot share one (`startBlockedReason`). Observe only leaves every side to an AI commander.

On the Global tab each row stores a home-region name on its `seats` row.

On the Regional tab the player picks one region, and each row stores a different side group's display name.

In the Forces section the player picks:

- Game size (caps only — [game-size-unit-caps.md](game-size-unit-caps.md)). The month is beside Game size, a random month whenever the new-game dialog opens, with a square randomize button beside the list.

In the Rules section the player picks:

- Origin bonus and Terrain bonus dropdowns (Off, Default, or High; both start at Default; rules in [combat-rules-v3.md](combat-rules-v3.md) §4.9, "Origin bonus and terrain bonus")
- Weather bonus dropdown (Off, Default, or High; starts at Default; rules in [combat-rules-v3.md](combat-rules-v3.md) §4.9, "Weather bonus")
- Tech bonus dropdown (Off, Default, or High; starts at Default; rules in [combat-rules-v3.md](combat-rules-v3.md) §4.9, "Tech bonus")

In Agreements, between Rules and Other, the player sets how many other sides an AI commander may hold each kind of agreement with; the dropdowns are in [new-game-dialog.md](ux/new-game-dialog.md).

In Other, inside Game Options, the player picks:

- Fog of war, Sight cues, AI-to-AI messages, and Auto-start AI, in that order, in four equal columns. All four are checked when the dialog opens. Sight cues applies only while observing, and it is unchecked and disabled while Fog of war is unchecked. AI-to-AI messages turns messages between commanders, and agreements, on or off (the player can always message the commanders), and the engine stores it as `ai_messages` (`AI_MESSAGES_CONFIG_KEY`). What Auto-start AI does when the match starts is in [new-game-dialog.md](ux/new-game-dialog.md). The engine does not store Auto-start AI.

A global match stores one home-region name on each `seats` row. A regional match stores that side group's display name on the row. A display name whose short name is a letter form ends with that letter form in parentheses, such as `South & east China, Taiwan (SECT)`. `East` does not. The short-name rule is in [ux/top-bar.md](ux/top-bar.md). Win evaluation, forced visibility, and the home outlines use the hexes of the stored home. The strategic hexes are the loaded map's resolution: 1 on the global map, and 2 or 3 on a regional map.

`getScenarioHomeRegionHexes` in `src/main/regionScenario.ts` resolves a stored home to an installed side group when the trimmed stored string is that group's id, or when `sideHomeNameKey` of the stored string equals `sideHomeNameKey` of that group's display name. `sideHomeNameKey` in `src/shared/shortSideName.ts` trims the string and removes one trailing abbreviation parenthesis, ` (LETTERS)`, whose letters are two or more capitals. A parenthesis that contains a comma, a space, or a lowercase letter stays. `Tasman (Victoria, Tasmania, NZ)` matches `Tasman (Victoria, Tasmania, NZ) (TVTNZ)`. `Tasman` matches neither. After that group lookup misses, the global naming cache is read with the trimmed stored string. Opening a saved regional match fails when a stored home matches neither an installed id nor a display name under that key (`assertStoredSideGroupsExist` in `src/main/gameDb.ts`). The message is "This saved {map} game uses side groups that no longer exist. Start a new game." If that map's urban baseline is not loaded, the regional control win uses every hex.

While the new-game dialog is open, a Global preview frames the world one zoom level closer than the world fit, and a Regional preview frames that region. A Global preview draws every chosen home and leaves the strategic hex grid hidden until the player holds T. A Regional preview always draws its strategic hex grid. Weather icons sit on every strategic hex, and tech icons sit beside them while that hold lasts. See [new-game-dialog.md](ux/new-game-dialog.md).

`scenarioId` on the snapshot is always `region_vs_region` for a new match (`fogState` / seeding). There is no second scenario picker in the live overlay.

Global home regions may overlap. Exclusive sets, the intersection, and contested home hexes are computed for prompting by `computeHomeRegionHexPartitionsForPrompting`.

## How you win

Evaluated at end of turn after combat, movement, control, production, and mercenary payroll and hires (`decideEndOfTurnOutcome` in `src/main/gameActions/endOfTurnOutcomeRules.ts`). Payroll does not change the outcome. The outcome does not look at units. The same rules apply to a two-sided match. An active seat is knocked out when any of these hold, and every reason that holds is stored:

1. **Home control.** Other seats and Neutral together hold the share of this seat's home's original urban cells set by the loaded map: `GLOBAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE` (80%) on the global map and `REGIONAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE` (90%) on a regional map (`computeHomeLossProgress` in `src/main/gameActions/homeControlProgress.ts`). A home hex is lost when another seat, active or not, or Neutral holds it. A hex with no controller counts for no one, so a hex shared by two homes that nobody has taken is not lost. Bombing does not lower the target. The seat is out when its lost cells reach `ceil(share × total)`.

   The every-hex fallback applies when the effective share is null (the terrain classification cache is not loaded) or the home has no original urban cells. Then the seat is out only when every home hex is lost. `outBy` is the active seat other than the victim that holds the most of the victim's original home urban cells, for every reason. A tie goes to the lower seat order, and Neutral is never credited. The stored reason id stays `home_control`.
2. **No city hexes.** The seat controls no strategic hex whose current urban count is greater than zero.
3. **Home cities destroyed.** The current urban sum of the seat's own home is zero.

When those knockouts would leave no active seat, none are recorded. The seats are ranked by city hexes and the match ends. Ties share a place. Several seats in first place leave no single winner. A Most city hexes match also ends at its stored turn limit and ranks the seats still active the same way. Deathmatch, on either map, has no turn limit.

The goal sentence (`buildWinConditionReminderClause` in `scenarioGoals.ts`) states last side standing, the three knockout conditions, the mutual-wipe sentence, and, when the stored rule is `most_city_hexes_at_turn_limit`, the turn limit. Deathmatch omits that sentence. The Scenario Objective block lists three paths: other sides and Neutral together holding the enemy home (the loaded map's urban-cell share, 80% on the global map and 90% on a regional map, or every home hex when the every-hex fallback applies), eliminating that home's urban production, and taking every city hex the enemy holds anywhere (`REGION_VS_REGION_SCENARIO_NO_CITY_SNIPPET`).

Under Scenario Progress the briefing prints the knockout status from `knockoutStatusForSeat` (`src/main/gameActions/knockoutStatus.ts`) and `buildScenarioProgressLines`: a "Your side" line and one line per active enemy, each giving the side's city hex count and how many of its home's original urban cells (or hexes) other sides and Neutral hold. An enemy line also says how many of those cells the viewer holds. These counts use true control, even with fog of war on. A side holding at least one and at most `NEAR_KNOCKOUT_MAX_CITY_HEXES` (5) city hexes gets a second line that lists its city hexes. For an enemy the list respects the hexes the viewer has explored: all explored, some explored, or none. The hex-count lines in the coaching block remain territory.

Under Scenario Progress, the knockout status is followed by a Standings subsection from `buildCityHexStandingsBody` (`src/main/openRouter/cityHexStandingsText.ts`). It ranks the active seats by city hexes held, with the places `rankSeatsByCityHexes` would give, and states the viewer's place and how the match ends. The counts use true control too, and no hex is listed. The diplomacy step on the world map shows the same text.

Losing every strategic unit does not by itself end the match. `finalizeReadyTurnAfterMelee` in `src/main/gameActions/meleeInterceptReadyFinalize.ts` records the outcome from `evaluateEndOfTurnOutcome`, so a side with no units left keeps playing and can still build until a knockout or the turn limit. Building outside the home still requires one of that side's units or fortifications on the hex. A home hex keeps spending. A queue elsewhere pauses and loses its points at the end of the turn.

Tactical battles do **not** restate home-region victory. The tactical goal is to engage and defeat forces in the footprint (`buildTacticalBattleGoalClause`).

## Visibility

`getForcedVisibleHomeRegionHexesForPlayer`: that seat's home hexes and every hex in more than one home stay visible even under fog. Every home outline is drawn on the map. Air and unit vision disks still apply outside that forced set ([combat-rules-v3.md](combat-rules-v3.md) §6).

## Related

- Dice and phases: [combat-rules-v3.md](combat-rules-v3.md) §4 (resolution order, and dice in §4.9); win conditions in §14
- AI briefing objective block: [ai-commander-prompts/strategic-prompt.md](ai-commander-prompts/strategic-prompt.md)
- AI campaign target, staging hex, and phase: [hybrid-ai.md](hybrid-ai.md)
- Hybrid loop: [hybrid-ai.md](hybrid-ai.md)
