# New Game Dialog

The overlay that starts a match and the overlay that reports game over. They are the same surface.

## Purpose

Collect the settings for a match, and later show how the match finished.

## Availability

Opens in New game and in Game over. See [modes-and-transitions.md](modes-and-transitions.md). It opens at startup when no match is loaded, when the player clicks New game in the game menu, and when the match ends. At startup and at game over it cannot be dismissed without starting a match. While a match is waiting under the screen, the header bar's right edge holds a close control (`#new-game-dialog-close`) that hides the screen and returns to that match. The console and the selection panel are not on screen while it is open, including while the choices are hidden. The top bar is the new-game bar ([top-bar.md](top-bar.md)). The setup panel floats over the map, 12 px in from the map's top-left corner, and the map fills the window under the top bar. Drag and the wheel pan and zoom the preview, with the choices showing or hidden. The chat panel is hidden with the selection panel.

## Information Displayed

- A message: "Start the global game when ready." or "Start the regional game when ready." at startup, and "Start a new global game when ready." or "Start a new regional game when ready." after New game. Those sentences follow the selected tab. When the match is over, the message is the standings heading from `buildStandings` in `src/shared/standings.ts`: "You placed {ordinal} of {n}." when a human seat played and one side won, "{Winner} wins." when the match had no human seat, and "No side won." when first place is shared. A tab switch does not change that heading.
- While the match is over, the body's first section is Result (`#game-over-standings`). It shows the turn and date, the result line, one row per seat, and "Model cost this match" with the sum of `costUsd`.

  The result line is "{Winner} is the last side standing. It knocked out {Side} on turn {N}." for last side standing, omitting the second sentence when that winner knocked out nobody. A turn limit says "{Winner} holds the most city hexes at the end of turn {L}." A mutual wipe says "{Winner} holds the most city hexes." Ending the match from the knocked-out dialog says "You ended the match on turn {N}." When several seats share first under a turn limit or a mutual wipe, the line names every one of them in seat order: "{A} and {B} share first place with {n} city hexes each." Three or more use "{A}, {B}, and {C} share first place with {n} city hexes each."

  The names in those lines, and each row's name, are `sideDisplayName` (`src/shared/sideNicknames.ts`). A null nickname shows `Human` for the human seat and the short home name for an AI seat. Each row shows the place, a seat-color dot, that name, with " (you)" on the human seat, and a status: "Winner", "Out, turn {N}", or "{n} city hexes" for a seat that was still active at a turn limit, a mutual wipe, or an early end.

  An AI row adds the commander summary (`formatCommanderSummary`), the consultation count, the think time (`formatThinkTimeLabel` in `src/shared/thinkTimeLabel.ts`), and that seat's cost. Think time is how long that seat's settled consults took, including a timeout or a failure. The consultation count does not include those. Under an hour the label is `m:ss thinking`. From one hour it is `h:mm:ss thinking`. Zero is `0:00 thinking`. A human row has no think-time label. "Knocked out by {Side}" or "Knocked out by you" appears when `outBy` is set.

  Opening New game clears Result, and so does hiding the overlay while a match is in progress (`hideGameOverStandings` in `src/renderer/gameplay/gameOverStandings.ts`), so a later New game does not show the previous match.
- The panel's body has three setup sections, each under a small uppercase title: Map, Sides, and Forces. Result, when it is showing, sits above them. Victory, Rules, Agreements, and Other open from Game Options, under the unit-cost row in Forces.

  Game Options opens with a Nickname field (`#new-game-human-nickname`) above Victory. It starts as Human. The field holds at most 16 characters (`SIDE_NICKNAME_MAX_LENGTH`). `normalizeSideNickname` in `src/shared/sideNicknames.ts` keeps letters, marks, numbers, spaces, `.`, `-`, and `'`, and drops the rest. `you`, `your`, and `neutral` are rejected, and so is a value containing ` lost `, ` took `, or ` and `.

  Each edit is saved immediately through `setHumanNickname` as `HUMAN_NICKNAME_CONFIG_KEY` (`human_nickname`) on this computer, and `getHumanNickname` fills the field the next time it is wired. Leaving the field after it has loaded shows the cleaned name, or Human when the text is blank or rejected, and saves that. Leaving it before `getHumanNickname` has filled it does not save. A blank or rejected value is saved as Human. Opening the overlay, switching tabs, or changing region does not reset it. Start copies the cleaned field onto the human seat of the next match. A match already running keeps the name it started with.
- Map: Global and Regional tabs. Opening the overlay selects Global when no match is loaded or the loaded match is global, and Regional when the loaded match is a region. The Global tab has no rows of its own. The Regional tab has one row: Region, the region selector, and a randomize control labeled "Randomize region". Opening the overlay draws a region. Changing the region, or clicking its randomize control, draws a new home for each side. The region draw includes the region already shown. A long name is cut off in the closed dropdown; the open list shows it in full. Game size and the starting month stay in Forces. The four bonuses stay in Rules. Fog of war, Sight cues, and Auto-start AI stay in Other.
- Sides: a caption, "{n} of {max} sides in play", or "{n} of {max} sides, all AI" when Observe is on. `max` is 4, or the number of homes on the map when that is smaller (`sidesCaption` in `src/shared/newGameSides.ts`). Then the checkbox "Observe only: an AI commander plays every side". Then one row per side.

  With a human, the first row is "You": a home select and a randomize button. Each later row is "Opponent 1", "Opponent 2", and so on: a home select, a randomize button, a remove button, and a commander button. Observe names the rows "Side 1", "Side 2", and so on, and every row has the remove button and the commander button. Remove is disabled while only two sides remain. A home another row already holds is disabled in the list and labeled "{name} · {row name}".

  Opening the overlay starts with two sides and draws a free home for each. Changing the tab or the regional region keeps the side count when the new map has enough homes, draws homes again, and rebuilds the rows from the app-wide model and the remembered first key.

  Add another opponent, or Add another side while Observe is on, copies the key, model, reasoning effort, provider choice, and doctrine from the AI row just above. The home is still the next free home, and the nickname is that home's short name. The button is disabled when four sides are already listed ("Up to 4 sides") or every home is taken ("No free side on this map").

  The commander button shows one line (`formatCommanderButtonLabel` in `src/shared/commanderSummary.ts`): "Select Model" when no model is set, otherwise the model name, the reasoning effort when one is set, and the doctrine. The label is centered. Random stays "Random" until a finished match reveals the draw, which reads "Random, drew {doctrine}". Clicking the button opens a popover titled "{row name} commander".
- Victory, inside Game Options: Rule and Turn limit share one row. Rule offers Deathmatch and Most city hexes at turn limit on both maps. Deathmatch is selected when the overlay opens. Under Deathmatch, Turn limit is disabled and shows Unlimited. Under Most city hexes it lists 20, 30, 40, 50, and 100 turns, with 50 selected until the player picks another (`DEFAULT_TURN_LIMIT`). The closed Rule list may cut off "Most city hexes at turn limit". The open list shows it in full.

  Under that row, AI-only battles (`#new-game-ai-only-battles-select`) sits in the left half and Beat limit (`#new-game-beat-limit-select`) in the right half. Rule, Turn limit, AI-only battles, and Beat limit are the same width. The dropdowns share whatever the row leaves after the labels. It offers Default, Unbalanced, Random, and None (`AI_ONLY_BATTLE_LABELS`; Default is stored as `balanced`). Default is selected when the overlay opens. Changing it does not rewrite a match that is already running. Start stores the choice as `ai_only_battles`. A match with no row reads as None.

  Beat limit lists 20, 30, 40, 50, and 100 beats and Unlimited, with 30 selected until the player picks another (`DEFAULT_AI_ONLY_BEAT_LIMIT`). Under None it is disabled and shows Unlimited, and choosing another mode restores the player's choice. Start stores it as `ai_only_beat_limit` (`aiOnlyBeatLimitToStored`). A match with no row reads as Unlimited. Changing it does not rewrite a match that is already running.

  Adding or removing a side leaves the rule, the limit, and that choice. Switching maps does not change them. Opening the overlay does, and it resets Beat limit to 30. The popover stays 400 px wide and can be closed; the selects stay in the document.
- Forces: on the title's line, at the right, `Advanced tech: ⚒N+ hexes` (`PRODUCTION_CAPACITY_SYMBOL`). On Global, N is the world map's threshold. On Regional, N is the selected region's threshold, and it changes with the region.
- Forces: Game size lists Small, Default, and Large, and starts on Default when the app starts. It keeps the last choice while the app stays open. Game size and Starting month sit on one line. Both dropdowns share the leftover width equally, so a long month can clip while the list is closed. The open list shows the full month. The randomize control stays to the right of the month.
- Forces: one row of the five unit types, infantry, armor, naval, air, and missile. Each shows the map glyph drawn dark on a small gray disk, the cap for the chosen game size in bold, a dot, and the unit's price, such as `12 · ⚒20` (`formatUnitCostLabel`, `PRODUCTION_CAPACITY_SYMBOL`). The glyph's alternative text names the type. The price follows the selected tab and, on Regional, the selected region. The caps are in [game size and unit caps](../game-size-unit-caps.md). Under that row, an outline button labeled "Game Options" opens the popover. Its label is centered.
- Rules, inside Game Options: the four bonuses in two columns. The first row is Origin bonus, then Tech bonus. The second row is Terrain bonus, then Weather bonus. Each dropdown lists Off, Default, and High. Whenever the overlay opens, every dropdown is set to Default. Each dropdown is independent. The bonus rules for each level are in [combat rules §4.9](../combat-rules-v3.md). Starting month is in Forces, beside Game size. It lists the full English month names. The randomize control, labeled "Randomize starting month", is a square button the same height and color as the region randomize button. Whenever the overlay opens, the month control shows a random month, the same way the home regions are drawn.
- Agreements, inside Game Options: a section under Rules, with the same divider and uppercase title (`#new-game-section-agreements`). Five dropdowns set how many other sides an AI commander may hold each kind of agreement with. The first row is Non-aggression, then Ceasefire in place. The second row is No-entry zone, then Joint action. Information sharing is alone and centered on the third row. Each dropdown lists Off, Exclusive, Default, and Unlimited (`SIDE_AGREEMENT_ALLOWANCES`; Default is stored as `limited`). Whenever the overlay is shown, every dropdown is set to Default (`resetNewGameOptionControls`). Start stores the five choices as `side_agreement_options`. A match with no row, or a row from 3.8.0 that stored `default`, reads as Unlimited for those kinds (`sideAgreementOptionsFromStored`). What each choice allows is in [commander messages](../commander-messages.md).
- Other, inside Game Options: a section under Agreements, with the same divider and uppercase title (`#new-game-section-other`). Fog of war, Sight cues, AI-to-AI messages, and Auto-start AI share one row in that order, in four columns of equal width across the popover (`.new-game-checks` in `static/newGameChrome.css`). A label may wrap onto two lines in its column. Each checkbox is centered vertically on its label, and each checkbox and label pair is centered vertically in the row, so a one-line label sits level with the middle of a wrapped one.

  Sight cues (`#new-game-sight-cues-checkbox`) is checked when the overlay opens. It follows Fog of war (`sightCuesAfterFogChange`): unchecking Fog unchecks and disables it and shows `SIGHT_CUES_FOG_OFF_TOOLTIP`, and checking Fog enables it and restores its earlier value. Opening the overlay resets it to checked (`resetNewGameSightCues`). The in-match dialog shows it unchecked and disabled when the match has Fog off. Start stores it as `sight_cues`. A match with no row reads as off (`sightCuesFromStored`). Changing it does not rewrite a match that is already running. It applies only while observing.

  AI-to-AI messages (`#new-game-ai-messages-checkbox`, label "AI-to-AI messages") is checked when the overlay opens (`DEFAULT_AI_MESSAGES`, reset by `resetNewGameOptionControls`). Its tip is the first of the two AI-to-AI messages tips in [control-tooltips.md](control-tooltips.md). Checked, AI commanders may send messages to each other and to the player and make agreements. Unchecked, they still exchange messages with the player, and the player still has the chat panel, but they send none to each other and no agreement is made, shown, or used (see [../commander-messages.md](../commander-messages.md)). With no human seat in the match and the box unchecked, nobody can message: the match has no diplomacy step, no chat panel, and no message wording in any prompt. Propaganda is always written.

  While it is unchecked the five agreement dropdowns are disabled, keep their values, and show `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP` (`syncAgreementSelectsWithAiMessages`, linked by `registerAiMessagesAgreementLink`). Checking it again enables them. Start stores the choice as `ai_messages`. A match with no row reads as on (`aiMessagesFromStored`). The in-match dialog can change it.

  Fog of war and Auto-start AI are checked by the same reset whenever the overlay is shown, including a refresh that shows it. A refresh that returns before that reset leaves them as the player set them. Auto-start AI is not sent with the match.
- A button labeled "Start game" when no match is loaded or when New game opened the overlay, and "New game" when the match is over.
- The setup panel floats over the map, 12 px in from the map's top-left corner, `--new-game-panel-width` (432 px) wide, in the selection panel's chrome: navy, a 1 px `--chrome-border` border, 6 px corners, and a shadow (`static/newGameChrome.css`). It is as tall as its content, up to the map's height less the 12 px inset at the top and the bottom.

  Its header bar is 50 px tall: the chevron expand control (a 32 px column with a divider) at the left, then the message, and, while a match waits under the screen, a close control (a 32 px column) at the right. Its body holds the choices and scrolls (`#game-over-dialog`).

  Every open scrolls that body to the top (`scrollNewGameDialogToTop` in `src/renderer/gameplay/newGameDialogCollapse.ts`). A match that ends while the screen is already open does the same, so Result is in view. When the choices are hidden, that scroll is applied the next time they are shown. A later refresh of a screen that is already showing the result leaves the scroll where the player left it. Showing or hiding the choices does not move the scroll on its own.

  Its footer holds Start game, or New game, while the choices show. While they are hidden, that same button fills the header between the expand control and the close control, or the bar's right edge, 6 px in from each side and from the top and bottom of the bar. It keeps its label, tip, and enabled state (`placeStartButton` in `src/renderer/gameplay/newGameDialogCollapse.ts`).
- The chevron points down while the choices are hidden and up while they show. Collapsing leaves only the header bar, 52 px with the border, at the same spot, and Start game, or New game, takes the message's place. During the 150 ms collapse the message stays and the button stays in the footer; they swap when the panel settles. The panel slides between the two states over 150 ms from its top edge, or changes at once when the system asks for reduced motion (`startPanelHeightSlide`). The tips are "Hide the new game choices to see more of the map." and "Show the new game choices." Every open puts the panel back at the corner, expanded (`placeNewGameDialogAtInset` and `expandNewGameDialog`).
- A grip on the panel's top-right corner moves the panel with a primary-button drag. The panel stays inside the map with the 12 px inset to spare (`floatingPanelOffset` in `src/shared/mapChromePlacement.ts`). The grip is a 14 px square (`.new-game-panel-grip` in `static/newGameChrome.css`) over the top-right corner of the close control, and of Start game or New game when that control is absent. A drag there moves the panel, and that corner of the button does not start the match. The rest of the button still does. Its tip is "Drag to move this screen. It goes back to the corner each time it opens."
- Control tips for these choices and those buttons are in [control-tooltips.md](control-tooltips.md).
- The map under the panel shows the selected tab's preview. The hillshade under it is that preview's map, including while a match waits underneath (`setBasemapGameMap`). Close restores the waiting match's hillshade (`closeNewGameOverlayToMatch`).

  The preview fit centres on the whole map, so the panel covers part of the framed area. Global frames the Mercator world one zoom level closer than that world fit. Regional frames the selected region, including sea and neutral-border hexes.

  Global draws the selected home regions with the same terrain fills a started match uses on those hexes, and leaves the rest of the strategic hex grid undrawn until the player holds T. Holding T draws that grid, with those same fills and strokes. A regional preview always draws its strategic hex grid, with those same fills and strokes.

  Each side's home is outlined in that row's seat color: seat 1 teal, seat 2 rose, seat 3 orange, seat 4 blue (`SEAT_PALETTES`). An exclusive home uses that color for both rings. A home shared by two or more rows uses the gray overlap rings. The colors follow the rows on this screen, not the match waiting underneath.

  Weather icons sit on the same band as in a match, on every strategic hex of the preview, and follow the selected starting month while Weather bonus is Default or High. The Weather tab does not apply to the preview, because the minimap panel is hidden while the overlay is open. Default and High use the same glyph. Off hides the icons.

  While T is held and Tech bonus is Default or High, each strategic hex whose original urban count can produce units shows that map's tech icon, Basic or Advanced, on the same band, beside the weather icon as in a match. Default and High use the same glyph. Off hides the tech icons. Battle-detail zoom of that map's strategic hexes hides the weather icons and the tech icons.

  The preview draws no units, hex codes, production labels, build markers, battle-entry markers, or other match chrome. Fog of war does not hide the preview icons. Basic and Advanced follow that map's Advanced threshold, the same N as the Advanced tech line.

  Opening the overlay frames the main map to that extent. Changing a home does not move the view. Changing the tab or the regional region does. The map fills the window under the top bar, and the frame centres on the whole map. The minimap panel and the terrain legend are hidden until the overlay closes.

  While replay is on over a finished match, the map shows the recorded match instead of the preview (`newGamePreviewOwnsMapNow`), and the preview returns when replay ends.

## Inputs and Responses

### Mouse

- When the player drags or turns the wheel over the map outside the panel, the preview pans and zooms, inside the extent already applied. A click, double-click, or right-click on the map itself does not select, order, or change the selection. Hover does not open a hex tooltip or an order preview, and the pointer does not show a unit cursor.
- When the player clicks the expand control while the choices are showing, the panel slides down to the header bar and the chevron points down. The settled bar shows Start game, or New game, in place of the message. The map keeps its centre and zoom. Clicking it again puts that button back in the footer as the panel grows, slides the choices open, and the chevron points up. A panel dragged low moves up if the expanded height would leave the map.
- When the player drags the grip, the panel follows the pointer and stays inside the map, 12 px in from each edge. Every open puts it back at the corner.
- When the player clicks the close control, the screen hides and the match that was waiting returns, including its camera, its hillshade, its orders, and its selection. The control is absent at startup and at game over.
- When the player changes a side's home, or clicks that row's randomize button, that row's outline moves to a home no other row holds. An AI row whose home actually changes takes the new home's short name as its nickname. Drawing the home the row already has keeps a custom nickname. The map extent stays. A shared outline uses the gray overlap rings.
- When the player checks Observe only, the first row becomes an AI side, keeps its home, and takes that home's short name as its nickname. Unchecking it brings "You" back on that home. The caption reads "all AI" while the box is checked.
- When the player clicks Add another opponent, or Add another side, a row appears on the next free home with the previous AI row's key, model, reasoning effort, provider choice, and doctrine. Its nickname is that new home's short name, not the nickname of the side it copied. The button's tip names the reason when it is disabled.
- When the player clicks a commander button, a popover opens under it (`openCommanderPopover` in `src/renderer/openRouter/commanderPopover.ts`). The popover is 380 px wide. Its fields, the refresh button, and the copy button are 30 px tall, the same height as the panel's controls. It opens under the button, and above it when there is no room below.

  The first field is Nickname (`commander-popover-nickname`). It starts as the short home name from `nicknameForHome` (`src/shared/newGameSides.ts`), including a short name longer than 16 characters, and resets to the new short name when that row's home changes, when the map tab changes, when the region changes, and when the overlay opens.

  The field accepts at most 16 characters (`SIDE_NICKNAME_MAX_LENGTH`). The same `normalizeSideNickname` rules as the human Nickname field apply. A custom name is cut at 16 characters. A value that only repeats the short home name is not stored as a custom name (`storedAiNickname`), so the match keeps the whole short name. Clearing the field puts that short name back. Drawing the home the row already has keeps a custom nickname.

  The next field is that opponent's API key, a password field filled with the key and masked. The model list is the shared one, including "— Select model —", with the refresh button on the select's right.

  The Nickname, API key, Model, Reasoning, Provider, and Doctrine labels are right-aligned and each as wide as "Reasoning", so the nickname field, the API key field, and the model list start at the reasoning list's left edge. Reasoning and Provider share a line, each half of it. Doctrine takes the left half of the next line and its description fills the right half. The top of the doctrine control lines up with the top of that description.

  Provider lists Highest Throughput, Lowest Price, Lowest Latency, and Priority Service (Nitro), with Highest Throughput selected until the player picks another. The labels stay as wide as "Reasoning". When the model has fewer than two levels, the reasoning list stays on the line and is disabled. When it has none, the disabled list reads "Model default". Doctrine lists Aggressive, Balanced, Cautious, and Random. Choosing a model saves it as the app-wide model.

  The first AI row's button reads "Copy from Last Game (Opponent 1)", or "Copy from Last Game (Side 1)" while Observe is on. It copies the key, model, reasoning effort, provider choice, and doctrine from the remembered first AI opponent. The row keeps its own nickname (`copiedCommanderKeepingNickname` in `src/shared/commanderSetupCopy.ts`). Adding a side sets the new row's nickname to that home's short name, not the nickname of the side it copied. Until a match has been snapshotted, that button is disabled and reads "No previous game".

  Each later AI row copies the key, model, reasoning effort, provider choice, and doctrine of the AI row just above it, and keeps its own nickname. A copied nickname that cleans to blank keeps the nickname already on that row. The button reads "Copy from Opponent 2" on Opponent 3, and "Copy from Side 1" on Side 2 while Observe is on. The names come from `rowLabel`.

  A new game fills only the first AI row's key from that remembered opponent, or from the stored legacy key when no match has been snapshotted. Later AI rows start with an empty key. The remembered record is written when the match starts and updated when a commander is saved during that match. Clearing a key during the match and leaving the field is one of those saves, so the next game fills from that save.

  Changing the map tab or the region rebuilds the rows and fills only that first key again. Checking or unchecking Observe fills only the first AI row's key again. Adding or removing a side, editing a commander, and the copy button do not. Clearing the key and closing without starting leaves the remembered record as it was.

  The close button, Escape, and a click outside the popover close it. Clicking the same commander button again closes it.
- When the player clicks Regional, the map frames that region and draws each side's home. Changing the region frames the new region, draws homes again, and updates the Advanced line to that region's threshold. The region randomize control does the same draw, and it may draw the region already shown. Switching to Global frames the world one zoom level closer than that world fit, draws the selected homes, hides the hex grid until the player holds T, sets that line to the world map's threshold, and leaves the Victory rule as the player set it.
- When the rows cannot start, Start is disabled and its tip says "At least 2 sides", "Each side needs a home", or "Two sides share a home". Clicking it while it can still receive the click shows that sentence as a toast.
- When the player clicks the starting-month randomize control, the month becomes a random month from the list, including the month already shown. Opening the overlay draws a month the same way.
- When the player changes game size, the caps in the unit row update to that size.
- When the player changes Fog of war, AI-to-AI messages, Origin bonus, Tech bonus, Terrain bonus, Weather bonus, an agreement dropdown, or the starting month, the next match uses that setting. Auto-start AI does not. A global match starts in that month of Year 1, and each turn is one month. A regional match starts on the 1st of that month, and each turn is one week. Changing the starting month or Weather bonus updates the weather icons on the map under the panel without reloading the grid. Changing Tech bonus updates the tech icons the same way while T is held. Opening the overlay checks Fog of war, AI-to-AI messages, and Auto-start AI again, sets every bonus and agreement dropdown back to Default, and draws a new starting month. A refresh while the overlay stays open keeps the month the player is looking at.
- When the player clicks Start game or New game, in the footer or in the collapsed header, and no AI row has a model, a dialog asks whether to start. The question takes the pointer, and Yes takes focus, so Enter chooses Yes. No, Escape, and a click on the backdrop leave the screen open. Yes starts the match. When some AI row has a model, the click starts it without asking.

  On that start, drafts and the selection clear, the match cost resets to zero in the Commander section and on the footer status line, the AI activity log and the Reports tab clear, and the overlay closes on success.

  That success uses the Auto-start AI choice from the click (`chooseStartMatchAi` in `src/shared/startMatchAiChoice.ts`, applied by `readStartMatchAiInput` and `applyStartMatchAiChoice` in `src/renderer/gameplay/newGameAiStart.ts`): when the box was checked and at least one AI row had a key and a model, the Commanders button reads Stop and turn-1 planning starts; otherwise the Commanders button reads Start and planning stays off. Either way the console collapses, and the selected tab stays selected.

  An opponent with a model and an empty key does not call the model. A failure leaves the Commanders Start button and the console unchanged. The top bar shows the match status again, the console is on screen, and the view then frames the new match in the map beside the console, as in [map-surface.md](map-surface.md). Clicking Start while a match is waiting stops that match before the new one is requested. A failure leaves the overlay open, and Close is gone because there is no match left to return to.

### Keyboard

- When a dropdown or the API key field has focus, map pan keys and T do nothing. The key field is a password field, and [input-map.md](input-map.md) treats it as a text field. Hiding the choices moves focus off a dropdown that had it, so those keys work again. Showing the choices does not move focus onto a dropdown. While this overlay is open, holding T draws the strategic hex grid on the global map and shows that map's tech icons beside the weather icons. A regional preview keeps its hex grid. It does not show hex codes or production labels. Releasing T hides the global grid and the tech icons again and leaves the home regions and the weather icons drawn.
- Escape does not close this overlay.

### Other

- Replay over a finished match sets this screen aside on every step before the last, without closing it, and shows it again on the last step as the player left it. See [replay-panel.md](replay-panel.md).

### During a Match

The top bar's Settings button opens the same Game Options popover as a dialog centered over the window, over a dimmed backdrop (`data-mode="match"` on `#new-game-options-popover`, opened by `openMatchOptionsDialog`). It shows the live match's settings, read with `fetchMatchSnapshot`. It does not open while the new-game screen, the charts, or another dialog is open. A press on Settings while the game menu is open closes the menu and opens the dialog.

- **What can change:** Victory rule, Turn limit, AI-only battles, Beat limit, Sight cues, AI-to-AI messages, the four bonuses (Origin, Tech, Terrain, and Weather), and the five agreement dropdowns (Non-aggression, Ceasefire in place, No-entry zone, Joint action, and Information sharing).
- **What stays locked:** Nickname, Fog of war, and Auto-start AI show the match's values, disabled. Nickname shows the human seat's name (`sideDisplayName`). Auto-start AI shows whether commander planning is on now, and its tip says to use the Commanders Start/Stop button.
- **When they can change:** only while the live match is in world-map planning, with no battle open, no Ready being sent, no replay, and the match not over. Otherwise every control is disabled, the note reads "These are the settings in force. They can be changed while you plan a turn on the world map.", Apply is hidden, and Cancel reads Close. When a Ready request finishes with the dialog still open, it re-reads the live match and becomes editable if planning resumed (`refreshMatchOptionsDialogIfOpen` in `src/renderer/gameplay/matchOptionsDialogState.ts`).
- **Turn limit:** only limits not earlier than the current turn are offered (`matchTurnLimitChoice` in `src/shared/matchTurnLimitRules.ts`, over `TURN_LIMIT_OPTIONS` in `src/shared/victoryRules.ts`). A chosen limit that has passed moves to the first one still offered. With no limit chosen, the select shows `DEFAULT_TURN_LIMIT` (50) while it is offered, and otherwise the first one still offered. A limit equal to the current turn ends the match after this turn resolves (`turnLimitReached` in `src/main/gameActions/endOfTurnOutcomeRules.ts`). When none is left, the city-hexes rule is disabled. Deathmatch shows Unlimited, disabled.
- **Apply and Cancel:** Apply sends the editable set through `setMatchOptions` and closes the dialog after the screen re-reads the match. While the request is pending, Apply, Cancel, and the close control are disabled, and Escape and the backdrop do nothing. A stored change always refreshes the screen when the match is unchanged, even if a prompt closed the dialog meanwhile. A refusal shows its reason in the note and keeps the dialog open. Otherwise Cancel, the close control, Escape, and a press and release on the backdrop close it without writing. A new match or a loaded save since the dialog opened closes it without writing.
- **When a change takes effect:** from the next turn's resolution. An AI consult that is already running keeps the old rules, except that a diplomacy reply still on its way is recorded under the new agreement choices (`persistTalkRound`). Turning AI-to-AI messages off takes effect at once for agreements and for messages between AI commanders, and a diplomacy reply still on its way stores only what a commander said to the player (`persistTalkRound`). The chat panel and the player's staged drafts are untouched. Stored messages, stances, and agreements are kept and return when it is checked again. Checking it again marks every unread message between two AI seats read in the same write (`markAiToAiSideMessagesSeen`, called from `writeMatchOptions`), so messages from before do not cause consults on the first turn back. A message from the player that is still unread stays unread. A change to an agreement choice also closes, at once, the stored agreements it no longer allows (`enforceSideAgreementLimits`), and clears what the commanders were told the old limits left out (`clearSideAgreementLimitNotes`).
- **During replay:** the dialog shows the live match's settings, read-only, not the replayed turn's.

While the dialog is open, Tab stays inside it and no key reaches the map. Watching with auto-advance on does not press Ready until it closes. A dialog that needs the player's choice closes it first, without writing: the tactical battles list, the knocked-out dialog, the tactical annihilation or AI-only result, and the start and load confirmations (`closeMatchOptionsDialogIfOpen`). Every close puts the new-game controls back as they were, and the new-game screen closes the dialog before it resets them, so edits made during a match never reach the next match's setup.

## States

- Hidden: a match is in progress and not over.
- Open for a new match: no match, or the player clicked New game. The close control shows only when a match is waiting under the screen.
- Open for game over: the match is over. The button reads "New game".

## Invariants

- The overlay does not close on its own. A successful start closes it. While a match is waiting under the screen, the close control closes it and returns to that match.
- Whenever the overlay opens, the choices are showing and the body is scrolled to the top. A refresh while the overlay stays open leaves hidden choices hidden and leaves the scroll where the player left it. A match that ends while the screen is open scrolls the body to the top. When the choices are hidden, that scroll is applied the next time they are shown.
- Result is shown only while the match is over. Opening New game clears it, and hiding the overlay for a live match clears it too.
- The startup, New game, and game-over messages stay distinct from each other.
- Fog of war and Auto-start AI are checked, and Origin bonus, Tech bonus, Terrain bonus, Weather bonus, and the five agreement dropdowns are all at Default, every time the overlay opens, including game over. A refresh that shows the overlay checks both boxes again. A refresh that returns before that reset leaves them as set. The starting month is a new random month every time the overlay opens, including game over.
- Starting a match clears the previous selection and drafts.

## Strategic and Tactical Differences

New game, in the game menu, opens this overlay during strategic planning, tactical planning, and resolution playback in either theater. It does not open while the tactical annihilation dialog is open, or while the tactical battles list is open, because those dialogs already take the window. Opening it clears any previous Result and leaves the match running: planning that was already running finishes and applies, and playback continues under the screen. A new background plan does not start while the screen is open. New game is unavailable while a Ready is being sent and answered.

Close returns to the match as it was, including its camera (`closeNewGameOverlayToMatch` in `src/renderer/gameplay/newGameReturn.ts`). While a battle waits under the screen, the preview draws in its own map's frame rather than the battle's, and close puts the battle back on the copy of the world where it was drawn (`setBattleDrawReferenceSuspended` in `src/shared/mapExtent.ts`).

Clicking Start is the only step that stops the match. That stop happens before the new match is created, so a failed start leaves the screen open with nothing underneath to return to. The current match is replaced when Start succeeds. If the match ends while the screen is open, the close control goes and the message becomes the result. While the choices are hidden, that message stays hidden and the button reads New game. Starting a match ends any tactical session and returns to Strategic planning.

## Related Documents

- [modes-and-transitions.md](modes-and-transitions.md)
- [map-surface.md](map-surface.md)
- [minimap.md](minimap.md)
- [game size and unit caps](../game-size-unit-caps.md)
- [region versus region](../region-vs-region.md)
- [opponent-tab-commander.md](opponent-tab-commander.md)

## Known Deviations

None.

## Open Questions

None.

## Code Entry Points

- `static/index.html` (`#game-over-overlay`, `#new-game-dialog-collapse`, `#game-over-dialog`, `#game-over-message`, `#new-game-tab-global`, `#new-game-tab-regional`, `#new-game-region-select`, `#new-game-region-randomize`, `#new-game-sides-caption`, `#new-game-observe-only`, `#new-game-side-rows`, `#new-game-add-side-btn`, `#new-game-options-btn`, `#new-game-options-popover`, `#new-game-human-nickname`, `#new-game-victory-select`, `#new-game-turn-limit-select`, `#new-game-ai-only-battles-select`, `#new-game-beat-limit-select`, `#new-game-section-other`, `#new-game-sight-cues-checkbox`, `#new-game-section-agreements`, `#new-game-agreement-non-aggression-select`, `#new-game-agreement-ceasefire-in-place-select`, `#new-game-agreement-no-entry-zone-select`, `#new-game-agreement-joint-action-select`, `#new-game-agreement-information-sharing-select`, `#new-game-advanced-tech`, `#new-game-cost-infantry`, `#new-game-cost-armor`, `#new-game-cost-naval`, `#new-game-cost-air`, `#new-game-size-select`, `#new-game-size-cap-infantry`, `#new-game-size-cap-armor`, `#new-game-size-cap-naval`, `#new-game-size-cap-air`, `#new-game-fog-checkbox`, `#new-game-auto-start-checkbox`, `#new-game-origin-bonus-select`, `#new-game-terrain-bonus-select`, `#new-game-weather-bonus-select`, `#new-game-tech-bonus-select`, `#new-game-start-month`, `#new-game-start-month-randomize`, `#new-game-panel-footer`, `#new-game-btn`)
- `src/renderer/gameplay/newGameOptionsPopover.ts` (`wireNewGameOptionsPopover`, `toggleNewGameOptionsPopover`, `closeNewGameOptionsPopover`)
- `src/renderer/gameplay/matchOptionsDialog.ts` (`wireMatchOptionsDialog`, `openMatchOptionsDialog`, `closeMatchOptionsDialog`)
- `src/renderer/chrome/modalDialogKit.ts` (`trapTabWithin`, `wireBackdropDismiss`: the Tab trap and the click-the-backdrop rule)
- `src/renderer/gameplay/matchOptionsControls.ts` (`captureOptionControls`, `restoreOptionControls`, `fillOptionControlsFromMatch`, `lockOptionControls`, `readMatchOptionsUpdate`)
- `src/renderer/gameplay/matchOptionsDialogState.ts` (`matchOptionsDialogIsOpen`, `closeMatchOptionsDialogIfOpen`)
- `static/index.html` (`#match-options-backdrop`, `#match-options-note`, `#match-options-footer`, `#match-options-cancel`, `#match-options-apply`)
- `src/main/ipc/matchOptionsIpcHandler.ts` (`handleSetMatchOptions`)
- `src/renderer/chrome/anchoredPopoverLifecycle.ts` (`attachAnchoredPopoverListeners`, `placePopoverBelowAnchor`)
- `src/shared/newGameSides.ts`
- `src/shared/sideNicknames.ts` (`sideDisplayName`, `normalizeSideNickname`, `storedAiNickname`, `SIDE_NICKNAME_MAX_LENGTH`)
- `src/renderer/gameplay/humanNicknameField.ts` (`wireHumanNicknameField`, `readHumanNicknameForStart`)
- `src/main/humanNickname.ts` (`getHumanNickname`, `setHumanNickname`)
- `src/main/ipc/humanNicknameIpcHandler.ts` (`registerHumanNicknameIpcHandler`)
- `src/renderer/gameplay/newGameSidesUi.ts`
- `src/renderer/gameplay/newGameVictoryUi.ts` (`bindNewGameVictory`, `readNewGameVictory`, `readNewGameAiOnlyBattles`)
- `src/renderer/gameplay/newGameBeatLimitUi.ts` (`bindNewGameBeatLimit`, `renderNewGameBeatLimit`, `readNewGameAiOnlyBeatLimit`)
- `src/renderer/gameplay/newGameSightCuesUi.ts` (`syncNewGameSightCuesWithFog`, `resetNewGameSightCues`, `lockSightCuesWhenFogOff`, `registerFogSightCuesLink`)
- `src/shared/sightCuesFogRule.ts` (`sightCuesAfterFogChange`, `SIGHT_CUES_FOG_OFF_TOOLTIP`)
- `src/renderer/gameplay/startConfirmDialog.ts` (`confirmStartWithNoModels`)
- `src/renderer/chrome/confirmDialog.ts` (`createConfirmDialog`)
- `static/index.html` (`#start-confirm-dialog`, `#start-confirm-yes`, `#start-confirm-no`)
- `static/feedbackChrome.css` (the no-models question)
- `src/shared/commanderSetupCopy.ts` (`prefillFirstAiApiKey`, `copyButtonState`)
- `src/shared/commanderSummary.ts`
- `src/renderer/openRouter/commanderPopover.ts`
- `src/renderer/chrome/anchoredPopoverLifecycle.ts` (`attachAnchoredPopoverListeners`, `placePopoverBelowAnchor`)
- `src/renderer/openRouter/commanderPopoverLabels.ts`
- `static/newGameChrome.css`
- `src/renderer/gameplay/newGameDialogCollapse.ts` (`expandNewGameDialog`, `toggleNewGameDialogCollapsed`, `scrollNewGameDialogToTop`)
- `src/renderer/gameplay/newGameDialogMove.ts`
- `src/renderer/gameplay/newGameReturn.ts`
- `src/renderer/map/mainMapCameraReturn.ts`
- `static/index.html` (`#new-game-dialog-close`)
- `src/renderer/chrome/panelSlideHelpers.ts`
- `src/shared/mapChromePlacement.ts` (`floatingPanelOffset`)
- `static/index.html` (`#new-game-panel-grip`, `#new-game-panel-header`)
- `src/renderer/gameplay/newGame.ts`
- `src/renderer/gameplay/newGameBanner.ts`
- `src/shared/newGameBannerText.ts`
- `src/renderer/map/mainMapInteractions.ts`
- `src/renderer/map/drawInteraction.ts`
- `src/renderer/gameplay/newGameMapUi.ts`
- `src/renderer/gameplay/newGameAiMessagesUi.ts` (`AI_MESSAGES_CHECKBOX_ID`, `readNewGameAiMessages`, `syncAgreementSelectsWithAiMessages`, `registerAiMessagesAgreementLink`)
- `src/renderer/gameplay/newGameAgreementSelectIds.ts` (`NEW_GAME_AGREEMENT_SELECT_IDS`)
- `src/shared/aiMessagesSetting.ts` (`AI_MESSAGES_CONFIG_KEY`, `DEFAULT_AI_MESSAGES`, `aiMessagesFromStored`, `agreementSelectsDisabled`, `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`)
- `src/renderer/gameplay/newGameOptionsUi.ts` (`readNewGameOptionChoices`, `readNewGameSideAgreementOptions`, `setNewGameSideAgreementOptions`, `resetNewGameOptionControls`)
- `src/shared/sideAgreementOptions.ts` (`SIDE_AGREEMENT_ALLOWANCES`, `sideAgreementOptionsFromStored`)
- `static/newGameAgreements.css`
- `src/main/sideAgreements/sideAgreementLimitEnforcement.ts` (`enforceSideAgreementLimits`)
- `src/shared/startMatchAiChoice.ts` (`chooseStartMatchAi`)
- `src/renderer/gameplay/newGameAiStart.ts` (`readStartMatchAiInput`, `applyStartMatchAiChoice`)
- `src/renderer/gameplay/newGameRegionUi.ts`
- `src/renderer/gameplay/newGameSizeUi.ts`
- `src/renderer/gameplay/newGameMapPreviewUi.ts`
- `src/renderer/gameplay/newGameReturn.ts` (`closeNewGameOverlayToMatch`)
- `src/renderer/map/basemapLayer.ts` (`setBasemapGameMap`)
- `src/renderer/map/newGameMapPreviewRendering.ts`
- `src/main/gameMap/newGameMapPreview.ts`
- `src/renderer/core/uiState.ts`
- `src/shared/standings.ts` (`buildStandings`)
- `src/renderer/gameplay/gameOverStandings.ts` (`renderGameOverStandings`, `hideGameOverStandings`)
- `static/index.html` (`#game-over-standings`)
- `src/shared/gameSize.ts`
- `src/shared/gameMapList.ts` (`formatUnitCostLabel`, `formatAdvancedTechLine`)
- `src/shared/economySymbols.ts` (`PRODUCTION_CAPACITY_SYMBOL`)
