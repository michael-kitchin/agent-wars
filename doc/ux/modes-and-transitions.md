# Modes and Transitions

The desktop UI is in one primary mode at a time. A few conditions, such as waiting on the commanders, change a control inside a mode without replacing the mode.

## Purpose

Name the modes a player can be in, what starts and ends each one, and what planning state survives the change. Later documents use these names only.

## Mode List

### New game

The player sees the new-game overlay. The message is "Start the global game when ready." or "Start the regional game when ready." when no match is loaded, and "Start a new global game when ready." or "Start a new regional game when ready." when the player opened the overlay from the game menu during a match. The sentence follows the selected tab. Game over does not. The button reads "Start game".

The body has three sections: Map, Sides, and Forces. Map holds the Global and Regional tabs. Global chooses a home region for each side. Regional chooses one region and a different side group for each side. Sides lists two to four sides. Forces holds the Advanced tech line, game size, the starting month, and each unit type's cap and price, then a button labeled "Game Options".

That button opens Victory, Rules, Agreements, and Other. Victory offers Deathmatch, or Most city hexes at turn limit, on either map, and AI-only battles (Default, Unbalanced, Random, or None), with Beat limit beside it. Rules holds a level (Off, Default, or High) for each of the origin bonus, tech bonus, terrain bonus, and weather bonus. Agreements holds a choice (Off, Exclusive, Default, or Unlimited) for each of the five agreement kinds: non-aggression, ceasefire in place, no-entry zone, joint action, and information sharing. Other holds Fog of war, Sight cues, AI-to-AI messages, and Auto-start AI in four equal columns.

The console, the selection panel, and the chat panel are not on screen. The top bar is the new-game bar: the game menu button, the title "New game", Load game…, Settings, and Help, and the game menu works with New game… disabled. Load game… opens a saved game, as in [save-and-load.md](save-and-load.md). The setup panel floats 12 px in from the map's top-left corner, and the map fills the window under the top bar. Drag and the wheel pan and zoom the preview, with the choices showing or hidden, and a click, double-click, or right-click on the map itself does not select, order, or change the selection.

A successful Start game turns opponent planning on when Auto-start AI was checked and at least one AI row had a key and a model, and otherwise leaves planning off. Either way the console collapses (`collapseConsole` in `src/renderer/chrome/consoleFrame.ts`), and the selected tab stays selected. A failed start leaves that button and the console unchanged.

Hiding the choices leaves only the header bar, where Start game takes the place of the message. Ready is disabled. The map shows that tab's preview, as in [new-game-dialog.md](new-game-dialog.md). The minimap panel and the terrain legend are hidden. This mode ends when Start game succeeds and a match is loaded. While it was opened over a live match, Close ends it and returns to the mode the player left, with that match as it was.

### Strategic planning

The player sees the top bar, the strategic world map, and the console. The top bar's date block shows the date and "Turn N · Planning". The player can pan and zoom, select units, draft orders, open build and stack popups, and press Ready when it is enabled. Strategic planning is blocked while the new-game overlay, the game-over overlay, the knocked-out dialog, or the tactical annihilation dialog is open, and it is replaced while a tactical battle is active or the tactical battles list is open. The chat panel is at the map's bottom-right ([chat-panel.md](chat-panel.md)).

While any commander is planning, Ready is disabled and its label becomes "AI: {m:ss} (x{n})". `{m:ss}` is the longest current consult's elapsed time, and `{n}` is how many commanders are still planning. The footer status line reads "Commanders planning · {ready} of {active} ready" for that same wait. See [console.md](console.md). That wait is a consult the screen started, and a deferred consult after playback once the pool reports it. The map stays usable. Pressing Ready in that condition shows a map toast that planning is still running and does not end the turn. Clicking Stop stops the wait, and Ready can end the turn. A failed consult leaves the seat ready, so Ready becomes usable again and that turn uses standing orders. Drafting, changing, or cancelling orders during that wait does not cancel or restart opponent planning.

Later event-driven turns do not start a new strategic consult at Ready. The next turn's orders come from the deferred consultation after resolution, or from standing orders when that consultation does not call the model. Ready stays disabled while a deferred consultation is still outstanding. Its label is "Ready" during playback, then "AI: {m:ss} (x{n})" while a commander is planning and the button still reads Stop. `{n}` is how many commanders are still planning. Before the pool reports that planning, the label can use a local clock. The footer status line stays "Commanders ready" during playback and reads "Commanders planning · {ready} of {active} ready" while a commander is planning. Clicking Stop stops that consultation, returns the label to "Ready", and the footer status line reads "Commanders off". See [Resolution playback](#resolution-playback).

While a Ready request is in flight, Ready stays disabled and keeps the label "Ready". A failed Ready request shows the reason on the map toast and returns the player to strategic planning.

### Tactical battles list

The player sees a dialog titled "Tactical Battles (N)", where N is the number of candidate hexes. Each row offers a choice, the hex information, a human unit summary, and an AI unit summary. Fight stays disabled until a row is chosen. Ignore is always available. A dimmed backdrop covers the window, and the dialog is centered on the visible map area rather than on the map plus the console. The map, the top bar, the console, and the selection panel stay as they were when Ready paused, and they do not receive pointer input. This dialog opens after Ready when the match reports melee candidates and Offer tactical battles is checked in the game menu. When it is unchecked, the dialog does not open and the turn continues as if the player chose Ignore.

Choosing Fight or Ignore closes the dialog. Escape and a click on the dimmed backdrop choose Ignore. Fight starts a tactical battle on the chosen hex. On a watch, the battle opens after the world-map sight cues, movement, combat, and dice have finished. That wait is the same when the player presses Ready and when the auto-advance checkbox does. The window is created with background throttling off (`backgroundThrottling: false` in `src/main/main.ts`), so the checkbox keeps advancing at full speed while the window is minimized or hidden. While a human seat is still playing, the battle opens as the turn finishes resolving, and a strategic playback that is still running is cancelled. Ignore resolves melee without entering a tactical battle.

### Resolution playback

The player sees units and combat results animate on the current map, with dice chips showing the dice rolled in each combat phase. A map toast may summarize losses the player can see, and the hex changes from that turn. Combat the player cannot see is the last line of that toast's Updates section. The sentence names those continents in alphabetical order, separated by commas, or says the continent was unidentified when no name is known. Playback runs after Ready, or after a tactical Ready commit, when the resolved turn has movement, combat, or dice to show. It ends when the animation finishes.

Playback does not replace the underlying match. On the world map, the top bar's date block can already show the next planning turn while the animation is still running. In a battle, that date block stays hidden and the battle header's status line reads "Tactical resolution" and already names the next beat, until the animation ends. Until the animation ends, map gestures that change orders or the selection are ignored. Pan, zoom, hex tooltips, and right-click still work, the selection panel's close control still clears the selection, the chat panel is hidden until playback and the turn-update toast are both gone, and it stays hidden while automatic turns are on, and the console keeps its own rules. Details are in [resolution-playback.md](resolution-playback.md). On a watch, the battle Ready is about to open waits until that world-map animation, including dice, has finished. Starting a tactical battle while a human seat is still playing cancels a strategic playback that is still running. Leaving a tactical battle also cancels playback.

Ready stays disabled while a deferred opponent consultation is still outstanding after playback was scheduled. The label stays "Ready" until the animation ends, and the footer status line stays "Commanders ready". Ready then shows "AI: {m:ss} (x{n})" while a commander is planning, and `{n}` is how many commanders are still planning. The status line reads "Commanders planning · {ready} of {active} ready". Log lines, including error lines, do not stop that timer.

### Tactical planning

The player sees the battle map for one contested hex, the top bar as the battle header with Exit Battle, and the same console. The battle header names the battle and shows the beat. The player drafts tactical orders and presses Ready to commit a beat. Exit Battle is enabled while the player drafts. It is disabled from the tactical Ready commit until that beat's playback ends, and hidden while the annihilation dialog is open. The header's status line reads "Beat N · Tactical planning" while drafting. While a beat resolves it reads "Beat N · Tactical resolution", and N is already the next beat. On an AI-only battle with a beat limit, the beat number is followed by " (M left)", crimson when M is 5 or less. See [top-bar.md](top-bar.md). The chat panel is at the map's bottom-right ([chat-panel.md](chat-panel.md)).

Clicks outside the battle area show an error toast and do not issue an order. The console stays usable. Strategic drafts are hidden for the duration of the battle and restored when it ends, except drafts whose units no longer exist.

Tactical planning ends when the player exits, when the battle is reconciled away because the strategic turn no longer matches, or when annihilation opens.

While a commander is planning inside a battle, Ready is disabled with the same "AI: {m:ss} (x{n})" label used in strategic planning, and the footer status line reads "Commanders planning · {ready} of {active} ready". Editing the tactical draft during that wait does not cancel or restart opponent planning. Clicking Stop stops that wait. Leaving the battle stops the tactical consult and leaves a strategic one running. Entering from Fight holds the battle consult while the strategic post-resolution consult is still running. The battle consult starts when that consult's result is applied, and when the push is discarded because the turn no longer matches. Ready keeps the AI wait label while that consult is planning.

### Tactical annihilation

The player sees an overlay with "You win!", "You lose.", or "All units destroyed.", and an Exit Battle button. The map, the top bar, the console, and the selection panel do not accept input. The in-battle Exit Battle control is hidden, and Ready is disabled. Any in-flight AI planning request is cancelled. This mode ends when the player presses Exit Battle, which leaves the battle, returns to strategic planning, and then runs Ready.

### Game over

The player sees the same overlay as New game. On a watch, it waits until the world-map sight cues, movement, combat, and dice have finished. The message is the standings heading: "You placed {ordinal} of {n}." when a human seat played and one side won, "{Winner} wins." when the match had no human seat, and "No side won." when first place is shared. The Result section under that heading lists every seat, the result line, and the model cost, as in [new-game-dialog.md](new-game-dialog.md). The choice list scrolls to the top when this screen opens, and when the match ends while New game is already open, so Result is in view once the choices are showing. The button reads "New game".

The console, the selection panel, and the chat panel are not on screen, and the top bar is the same new-game bar. The map follows the same show and hide rules as New game, and Ready is disabled. The map shows the same preview as New game. The setup panel, its expand control, and the hidden minimap panel and legend match New game. The panel can still be collapsed to the header bar, where New game takes the place of the heading. There is no close control.

Starting a new match collapses the console, keeps the selected tab, and leaves this mode for strategic planning, with the same Auto-start AI result as Start game. Save game… is available, so the finished match can be saved with its result and history, and Load game… is available. A finished match loads into this mode, on its result. Replay, from P, sets this screen aside on every step before the last and shows the console and the match's top bar there ([replay-panel.md](replay-panel.md)). See [save-and-load.md](save-and-load.md).

### Knocked out

When Ready knocks out the human seat and the match goes on, the player sees a dialog titled "You're out". On a watch, that dialog waits until the world-map sight cues, movement, combat, and dice have finished. The first sentence is "{OutBy} knocked you out on turn {N}." when a side is credited. That name is `sideDisplayName` (`src/shared/sideNicknames.ts`). A null nickname shows `Human` for the human seat and the short home name for an AI seat.

Otherwise the reason: "Other sides and Neutral hold {share} of your home's cities." (or "Other sides and Neutral hold all of your home." when the map profile's `controlWinMinUrbanShare` is null), the player holds no city hexes, or the home has no cities left (`reasonLead` in `src/shared/knockoutDialogCopy.ts`). The credited side is the one holding the most of the player's home, for every reason, so a knockout by Neutral-held land with no side holding any of it has no credited side. The next sentence is "You placed {ordinal} of {n}."

Watch the rest closes the dialog and switches to Observe, with View as on "All sides, no fog" and auto-advance on. End game calls `game:endMatch`, which ranks the seats still active and opens Game over. The map, the top bar, the console, and the selection panel do not accept input while the dialog is open. A match that ends on the same turn shows Game over and does not open this dialog.

### Observe

A match with no active human seat. That is a match started as Observe only, and a match after Watch the rest. The world map and the console stay up. The top bar says "Observing" and lists every seat. View as, beside the seats, offers "All sides, no fog" and then each seat's name from `sideDisplayName` (`src/shared/sideNicknames.ts`). A null nickname shows `Human` for the human seat and the short home name for an AI seat. A knocked-out seat's entry is disabled.

All sides shows every hex and every unit, with no stale ghosts. Choosing a seat shows that seat's fog when fog is on. Last-known enemy markers are that seat's (`staleIntelViewer` in `src/shared/observeModeControls.ts`). Switching the view, or choosing All sides, drops the markers from the view before it. All sides sums Production and Forces for every side still playing and hides Your home and Enemy homes. A chosen seat uses that seat's Production, Forces, and home readout. Cities and the turn-report lines follow that same view. The chip row stays "Observing" either way.

While Sight cues is on and fog of war is on, a watched turn's playback opens with lines from each AI commander's units to the units they could see when they planned. All sides shows every seat's lines. A seat shows only that seat's. Changing View as during playback does not change lines already drawn.

The chat panel shows Messages and the expand control. It does not offer a text field. The history, once expanded, lists every side's messages. While "Start the next turn when every commander is ready" is checked, the panel is hidden. Clearing the checkbox shows it again. The Orders tab is disabled. If it was selected, the console moves to Commanders. A collapsed console stays collapsed. Build and Forces stay disabled. A click selects the hex only, and the selection panel shows that hex without its units. A double-click does not queue an order. Magnifiers stay hidden. Ready offers one tactical battle only when AI-only battles is not None.

The footer checkbox reads "Start the next turn when every commander is ready". It starts off. Watch the rest turns it on and hides the chat panel. While it is on, the panel stays hidden, and Ready presses once playback has finished and no commander is planning. While an AI-only battle is in progress, that press starts the next battle beat, and after that battle ends it starts the next strategic turn. A beat limit, a commander exit, or a quiet ending shows its notice for 3 seconds before that start (`aiOnlyEndReasonUsesTimedNotice`). The beat's marches, fire, melee, and dice play before that next press.

If Ready fails, the checkbox turns off and the reason is logged. While it is off, Ready is manual, and the same playback plays before the next press. On either setting, a battle this turn is about to open waits until the world-map animation has finished. The chosen battle is preselected in the tactical battles list. Ok on a result returns to the world map and does not press Ready, except Ok on one of those notices while this checkbox is still on, which starts the next turn. A new match turns the checkbox off and sets View as back to All sides.

### Replay

Replay opens over Strategic planning, over Tactical planning, and over Game over, with a match loaded and does not change the mode. It does not open while a turn resolves or during playback. Over the strategic game it covers the strategic turns and never shows a battle. Over a battle it covers that battle's beats. While it is on, the map shows a recorded turn or beat, Ready and the Orders tab are disabled, Exit Battle is disabled, and map clicks do nothing. Play runs the recorded animations forward. Leaving it, from P, Escape, or the game menu, shows the present. Over Game over, the results screen shows only on the last recorded turn, and the map shows the recorded match. It is described in [replay-panel.md](replay-panel.md).

### Charts overlay

The charts dialog opens over any mode that has a match loaded and does not change the mode. It is described in [charts-dialog.md](charts-dialog.md). While it is open, no map key acts except C, which closes it, and P, which turns replay on or off. Closing it returns to the mode it opened over.

## Transitions

```mermaid
stateDiagram-v2
  [*] --> NewGame
  NewGame --> StrategicPlanning: Start game
  StrategicPlanning --> NewGame: New game
  StrategicPlanning --> TacticalBattlesList: Ready with melee candidates and prompt on
  StrategicPlanning --> ResolutionPlayback: Ready with playback
  StrategicPlanning --> TacticalPlanning: battle entry
  StrategicPlanning --> GameOver: match ends
  TacticalBattlesList --> StrategicPlanning: Ignore without playback
  TacticalBattlesList --> ResolutionPlayback: Fight or Ignore with playback
  TacticalBattlesList --> TacticalPlanning: Fight starts the battle
  ResolutionPlayback --> StrategicPlanning: playback ends
  ResolutionPlayback --> NewGame: New game
  ResolutionPlayback --> TacticalPlanning: battle entry cancels playback
  TacticalPlanning --> NewGame: New game
  NewGame --> StrategicPlanning: close
  NewGame --> ResolutionPlayback: close
  NewGame --> TacticalPlanning: close
  TacticalPlanning --> ResolutionPlayback: Ready commits a beat with playback
  TacticalPlanning --> TacticalAnnihilation: result dialog
  TacticalPlanning --> StrategicPlanning: leave the battle
  TacticalAnnihilation --> StrategicPlanning: close the result
  GameOver --> StrategicPlanning: New game
```

- App start with no loaded match -> New game.
- App start with a loaded match that is not over -> that match, with the console expanded on Opponent. Game over at launch still opens the dialog.
- Second launch, same user-data directory -> the existing window comes forward and the new process exits. A different user-data directory starts its own copy.
- Load game, after the file is accepted -> the window reloads into the mode that file resumes, matching a quit and a relaunch with that file on disk. A match still being played asks first. See [save-and-load.md](save-and-load.md).
- New game -> Strategic planning: Start game succeeds.
- Strategic planning -> New game: New game in the game menu. The match keeps running under the screen. It is replaced when Start succeeds. New game is unavailable while a Ready is resolving.
- New game -> Strategic planning: Close, while the screen was opened from strategic planning. The match, its orders, its selection, and its camera are as the player left them.
- Resolution playback -> New game: New game in the game menu, in either theater. Playback continues under the screen.
- New game -> Resolution playback: Close, while playback was running. Playback has finished or continues.
- Tactical planning -> New game: New game in the game menu. The battle keeps running under the screen. The annihilation dialog and the tactical battles list do not accept New game; the game menu closes and stays closed while either is open.
- New game -> Tactical planning: Close, while the screen was opened from a battle. The battle view, its zoom limits, and its pan limit are back.
- Strategic planning -> Tactical battles list: Ready reports melee candidates and Offer tactical battles is checked, or an observed match chose one AI-only hex and the observe checkbox is off.
- Strategic planning -> Resolution playback: Ready succeeds and the turn has movement, combat, dice, or sight cues to animate. If Offer tactical battles is unchecked and a human is still playing, melee is ignored without the list. An observed match ignores melee when AI-only battles is None or no hex is chosen.
- Strategic planning -> Tactical planning: the player uses a tactical entry marker, or Fight auto-starts the chosen battle.
- Strategic planning -> Game over: the loaded match is over.
- Tactical battles list -> Strategic planning, Resolution playback, or Tactical planning: Ignore or Fight, as above. Fight can both play back the strategic turn and then enter the battle, which cancels leftover playback.
- Resolution playback -> Strategic planning: the animation finishes.
- Resolution playback -> Tactical planning: battle entry cancels playback.
- Tactical planning -> Resolution playback: Ready commits a beat that has movement or combat to animate.
- Tactical planning -> Tactical annihilation: a human beat leaves at least one side with no units. An AI-only beat that ends while the observe checkbox is off opens the same overlay, including a quiet ending, a commander exit, and a beat limit.
- Tactical planning -> Strategic planning: a human Exit Battle succeeds, then Ready runs. On an AI-only battle with the observe checkbox off, that click opens Ok and stays in the battle until Ok. With the checkbox on, the battle ends and the next strategic turn starts. An AI-only beat that has already ended takes that same leave when the checkbox is on, except a beat limit, a commander exit, or a quiet ending, which opens a notice for 3 seconds and then starts the next strategic turn. Ok on that notice skips the wait. A failed exit shows an error toast and stays in tactical planning.
- Tactical annihilation -> Strategic planning: a human Exit Battle, then Ready runs. Ok on an AI-only result returns without Ready, except Ok on a beat-limit, commander-exit, or quiet notice while the observe checkbox is on, which starts the next strategic turn.
- Game over -> Strategic planning: New game succeeds.
- A loaded tactical session that the strategic turn no longer matches -> Strategic planning: the battle view closes without the exit button.

## State Carried Across Transitions

- New game and Game over into Strategic planning: selection, hex selection, draft orders, the strategic-order stash, hover preview, the running AI cost, and the AI activity log are cleared. The cost resets in both the Commander readout and the footer status line. The top bar and the console are on screen, and the map view frames the new match beside the console, as in [map-surface.md](map-surface.md).
- Strategic planning into Tactical planning: strategic draft orders are stashed and the order groups empty. Ranged, Strike, and Launch targeting turn off. The build popup closes. Selection is reconciled to units that exist in the battle, which is usually empty. The map view changes to the battle area. An automatic battle then frames the living units, as in [map-surface.md](map-surface.md). A human battle and a semi-automatic battle frame the battle area.
- Tactical planning or Tactical annihilation into Strategic planning: tactical draft orders are cleared. Stashed strategic drafts return, minus drafts whose units are gone. The map view leaves the battle area. In an automatic match the camera then frames the visible units. Otherwise it returns to the frame saved when the match opened.

  A failed exit does not clear the battle. Leaving the battle stops the battle's opponent planning, including a post-beat consult. A strategic consult still running from the world-map turn keeps running and can still hold Ready.

  A human exit then runs Ready, using the same rules as pressing Ready in Strategic planning. An AI-only Ok returns to the world map and does not press Ready. While the observe checkbox is on, leaving an ended AI-only battle starts the next strategic turn once. A beat limit, a commander exit, or a quiet ending first shows its notice for 3 seconds, and Ok skips that wait. Unticking the checkbox during the wait leaves the notice up, and Ok then does not start a turn. That can submit the restored drafts, open the tactical battles list, or start resolution playback. It does nothing while a deferred consultation is outstanding, and it shows the AI-wait toast while opponent orders are not ready.
- Ready, in either theater: a successful commit clears the drafts that were just submitted. Grouped march and ferry commits also clear the selection. Hover preview is cleared after strategic Ready. Tactical march continuations can reappear as pending movement after a tactical commit.
- Resolution playback: it does not by itself clear the stash or restore drafts. Cancelling playback to enter a battle flushes a deferred consultation notice if one was waiting on the animation.
- Starting a new match from the new-game screen discards the stash instead of restoring it. Closing the screen returns to the match with its stash as it was.
- Load game: the window reloads. Selection and draft orders are what the file holds. In-flight commander work is not in the file and does not resume. The AI activity log and the Reports tab start empty. A battle stored in the file is open again. Its later update lists only strategic units destroyed after the load. A popup still waiting from the match that was replaced is gone.

## Strategic and Tactical Theaters

Strategic means no tactical battle is active: the world map, strategic turns, and strategic orders. Tactical means a battle is active: the battle map, tactical turns, and tactical orders. Game over, New game, and the tactical battles list are strategic-side interruptions. Tactical annihilation is a tactical-side interruption. Resolution playback uses whichever map is current.

On the map, tactical play limits orders to the battle area and shows the battle turn. The top bar and the console stay visible in both theaters. In a battle the top bar shows the battle header, and the console's order groups follow the active theater. Build markers are hidden when a battle starts. Tactical entry markers are a strategic-planning affordance. Exit Battle and the annihilation dialog exist only in a battle. Details live in [map-surface.md](map-surface.md), [console.md](console.md), [tactical-entry-markers.md](tactical-entry-markers.md), and [tactical-battle-controls.md](tactical-battle-controls.md).

## Invariants

- The new-game overlay and the game-over overlay are the same surface. Only the message and the button label change. The three entry texts stay distinct so the player can tell startup, New game, and game over apart.
- AI wait is a condition on Ready inside Strategic planning and Tactical planning, not a mode. It never locks the map or the console.
- Ready never ends the turn while the match is over, while a Ready request is in flight, while the annihilation dialog is open, or while a deferred post-resolution consultation is outstanding.
- Unchecking Offer tactical battles never opens the tactical battles list for a human who is still playing. Melee resolves as Ignore. An observed match uses AI-only battles instead. Ready offers one tactical battle only when that choice is not None.
- Strategic draft orders are not discarded merely by entering a tactical battle. They return when the battle ends, except for units that no longer exist. A human exit then runs Ready. An AI-only Ok does not. While the observe checkbox is on, leaving an ended AI-only battle starts the next strategic turn. A beat-limit, commander-exit, or quiet notice waits 3 seconds first, unless Ok is clicked.
- A click outside the battle area during tactical planning never issues a strategic order.
- Replay never changes the mode, the match, or the draft orders. A new match ends it.
- The charts dialog never changes the mode, the selection, the draft orders, or the match. It closes before the melee intercept list or the knockout dialog opens.
- The in-match Game Options dialog closes without writing before a dialog that needs the player's choice, and before the new-game screen resets its controls. A Ready that finishes with it still open re-reads the match. The list is in [new-game-dialog.md](new-game-dialog.md).
- Observe never selects a unit, never queues an order, and never shows a magnifier. View as changes which fog is drawn. It does not change the match.

## Open Questions

- The knockout notice and the knocked-out dialog take their share wording from the map profile (`controlWinMinUrbanShare` in `src/renderer/gameplay/knockoutNotices.ts` and `knockoutDialog.ts`). A home that started with no original urban cells is judged by the every-hex rule on the engine side, but the text still says "80% of its home's cities". The spec does not say whether the wording should follow the engine's per-home fallback.

## Code Entry Points

- `static/index.html` (`#game-over-overlay`, `#charts-overlay`, `#tactical-annihilation-overlay`, `#tactical-exit-btn`, `#ready-btn`)
- `src/renderer/map/initCore.ts` (`wireInitCore`, which opens the loaded match and, when that match has hexes and is not over, the Commanders tab)
- `src/renderer/gameplay/saveLoadMenu.ts` (`wireSaveLoadMenu`)
- `src/shared/consoleTabState.ts` (`consoleTabIdForLiveMatchLaunch`)
- `src/renderer/core/uiState.ts`
- `src/renderer/gameplay/newGame.ts`
- `src/renderer/gameplay/newGameAiStart.ts` (`applyStartMatchAiChoice`)
- `src/shared/startMatchAiChoice.ts` (`chooseStartMatchAi`)
- `src/renderer/chrome/consoleFrame.ts` (`collapseConsole`)
- `src/renderer/gameplay/newGameReturn.ts`
- `src/renderer/gameplay/newGameBanner.ts`
- `src/renderer/gameplay/readyHandler.ts`
- `src/renderer/gameplay/readyTacticalCommit.ts`
- `src/renderer/gameplay/meleeInterceptModal.ts`
- `src/renderer/gameplay/tacticalBattlePromptPreference.ts`
- `src/renderer/openRouter/aiPlanningState.ts`
- `src/renderer/openRouter/openRouterUiHelpers.ts`
- `src/renderer/openRouter/resolutionPlaybackDeferral.ts`
- `src/renderer/rendering/resolutionPlayback.ts`
- `src/renderer/tactical/tacticalAnnihilationDialog.ts`
- `src/renderer/gameplay/knockoutDialog.ts`
- `src/shared/sideNicknames.ts` (`sideDisplayName`)
- `src/renderer/gameplay/observeIntent.ts`
- `src/shared/observeModeControls.ts` (`observeModeControls`, `resolveMatchView`, `deferTacticalEntryUntilStrategicPlayback`)
- `src/renderer/gameplay/observeChrome.ts` (`syncObserveChrome`, `maybeObserveAutoAdvance`)
- `src/main/ipc/matchViewSnapshot.ts` (`readMatchSnapshot`)
- `static/index.html` (`#topbar-view-as`, `#observe-auto-advance`)
- `src/shared/knockoutDialogCopy.ts` (`formatHumanKnockoutDialog`)
- `src/main/ipc/endMatchIpcHandler.ts` (`game:endMatch`)
- `static/index.html` (`#knockout-dialog`)
- `src/renderer/tactical/tacticalEntryFlow.ts`
- `src/renderer/tactical/tacticalExitFlow.ts`
- `src/renderer/tactical/tacticalIpcHandlers.ts`
- `src/renderer/tactical/tacticalStrategicOrderUiStash.ts`
- `src/renderer/tactical/tacticalUiGuards.ts`
- `src/renderer/tactical/tacticalUiOrchestration.ts`
- `src/renderer/tactical/tacticalExitButtonDom.ts`
