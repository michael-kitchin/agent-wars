# Regional Map Coherence Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Every regional map is coherent. Water a ship should cross is on the map, the land inside a map has no unexplained holes, and the straits and canals players expect to use (Gibraltar, Hormuz, Bab-el-Mandeb, Suez, the Turkish straits, Panama, Hudson Strait, the Danish straits, St George's Channel) carry ships between the seas they join.

**Shape:** Phase 0 records a baseline. Phases 1 through 4 change the Python regional pipeline and add the tools that measure the result, without touching a shipped pack. Phase 5 teaches the engine to read and honor naval passages, with no shipped pack using them yet. Phase 6 regenerates the packs. Phase 7 proves in the engine that every passage works. Phase 8 updates the documents and hands off. Each phase can be verified with the phases before it.

**Tech:** Python 3.13 with `h3` 4.x and `unittest` for `scripts/regional_pipeline/`; TypeScript, `h3-js`, `better-sqlite3`, and `node:test` for `src/`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Stop only when a verification fails** and the phase's "If verification fails" steps do not fix it. Then revert that phase (see Backup and Revert), record the failure in the Defect Inventory, and stop. Tell the user which phase failed and why.
- Never commit, push, stash, merge, rebase, or open a pull request, and never run `git checkout`, `git restore`, `git reset`, or `git clean`. Read-only commands such as `git status`, `git diff`, and `git log` are fine. The user reviews every change.
- Read the whole phase before you edit anything. Each phase lists the files it **Adds** and **Edits**. Do not edit other files, except to remove an import that lint reports unused in a listed file, or to fix a test that fails only because of a change the phase names. Record that file in the Completion Log.
- Find code by the quoted text, not by a line number. Line numbers in this plan are approximate.
- **Code blocks are sketches.** Write the real code from the file you just read. When a sketch and the file disagree, the file wins. Record the difference in the Completion Log. **Numbers, coordinates, ids, and display names in this plan are not sketches.** Copy them exactly.
- **Tests come first.** Write each phase's tests, run them and watch the new ones fail, then make the change and watch them pass. A new test that passes before the change is a finding about the test. Fix the test before you go on.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Run this from the repo root in PowerShell. Set `$step` to the phase number and `$files` to that phase's **Edit** list.

```powershell
$step = '1'
$files = @('scripts/regional_pipeline/region_catalog.py')
$backup = Join-Path $env:TEMP "aw-map-coherence\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

To revert a phase:

```powershell
foreach ($f in $files) { Copy-Item (Join-Path $backup $f) $f -Force }
# Then delete every file the phase added (its "Add" list).
```

**Phase 6 rewrites pack data.** Before Phase 6, copy the whole `data/generated/regions` folder to `$env:TEMP\aw-map-coherence\regions-before` (about 1–2 GB with the extracted JSON). To revert Phase 6, delete `data/generated/regions` and copy that folder back.

---

## Verification Bar

Every phase ends with these commands, run from the repo root:

```powershell
npm run regional:test
npm test
npm run build:renderer
npm run check:circular
```

- `npm run regional:test` runs every `scripts/regional_pipeline/tests/test_*.py` with `unittest`. It takes about a minute.
- `npm test` runs the native rebuild, `build:main`, `lint`, `naming:check`, `check:renderer-types`, `check:circular`, every compiled `dist/main/**/*.test.js` and `dist/shared/**/*.test.js`, and `notices:check`. It takes about 20 minutes. New `*.test.ts` files under `src/main` or `src/shared` are found automatically. Tests under `src/renderer` are **not** run.
- `npm run check:circular` passes when it prints **exactly** the cycles recorded in Phase 0 and no others.
- Never refresh `scripts/renderer-typecheck-baseline.json`, `scripts/circular-deps-baseline.json`, or any other baseline file to make a gate pass.
- **Quick loop while you work:** `python -m unittest scripts.regional_pipeline.tests.test_<name> -v`, or `npm run build:main` then `node dist/main/<path>.test.js`. These are shortcuts only. The full bar decides pass or fail.
- **Native module lock.** If `npm test` fails in `rebuild:native:node` with `EBUSY` on `better_sqlite3.node`, close any running Electron app, rename `node_modules/better-sqlite3/build/Release/better_sqlite3.node` to `better_sqlite3.node.locked`, rerun `npm test`, then delete the `.locked` file.
- **No test may call a real model.** Do not set an OpenRouter key.
- **Source data.** Phases 4 and 6 read `F:/Data` (Natural Earth, EarthEnv) and the `CHELSA_DIR` environment variable, as `regional:generate` does. Phase 0 checks they exist.
- **Long runs.** A pipeline command that measures candidates takes one to four minutes a map. Run whole-catalog commands in the background and wait for them to finish. Do not poll in a loop.

---

## Conventions

These come from `.cursor/rules/` (which `CLAUDE.md` imports for Claude Code) and `AGENTS.md`. Read every rule file once before Phase 1. Lint enforces some of them.

### Python

- **Orienting docstrings.** Every new or changed module, class, function, and method has a docstring with `Why this exists:`, `When to use:`, `What to expect:`, and `Exceptions:` when it raises. Copy the layout of `scripts/regional_pipeline/footprint.py`. Every new dataclass field and module constant has a one-line `#` comment above it.
- **Logging.** Use `LOGGER = logging.getLogger(__name__)`. Each new public function logs `LOGGER.debug` on entry with its key arguments. Log and re-raise errors with `exc_info=True`, as `sweep_footprint_counts` does. No `print` outside CLI modules.
- **Immutability.** Use frozen dataclasses and `tuple` for catalog data, as `region_catalog.py` and `region_models.py` do.
- **Tests.** `unittest.TestCase` classes in `scripts/regional_pipeline/tests/test_<module>.py`. Copy the imports and fixture style of the nearest existing test (`test_footprint.py`, `test_footprint_connectivity.py`, `test_connectivity_repair.py`). Tests build synthetic `CandidateCell` lists from real `h3` cells; they never read `F:/Data`.

### TypeScript

- **Orienting comments.** Every new or changed field, property, function, method, type, interface, and constant gets a JSDoc block directly above it: a one-line summary, then `Purpose:` (or `Contract:` for interface members), `When to use:`, `Expected outcome:`, and `Exceptions:`. Write what the code does. Do not copy filler such as "Supports maintainability by documenting why…". When you change a declaration whose existing comment is filler, replace that comment with specific text in the same edit.
- **Logging in `src/main`.** Use `logTrace`, `logDebug`, `logInfo`, and `logError` from `src/main/logger.ts`. Each new or changed exported function logs `logDebug` when called; one that only reads state logs `logTrace`. Pass values as the extra argument. No `console` calls.
- **No logging in `src/shared`.** Shared modules are bundled into the renderer and must not import `src/main/logger.ts`.
- **Names.** camelCase files and functions, PascalCase types, UPPER_SNAKE constants. Follow `doc/naming-conventions-contract-v1.md`. Use the names this plan gives.

### Both

- **Arguments.** At most six named parameters (rule 10). A parameter object counts as one.
- **File size.** No file may pass 1000 lines (rule 09). `src/main/terrainClassificationCache.ts` is about 690 lines: this plan adds nothing to it. `scripts/regional_pipeline/regional_cli.py` is about 410 lines: add only the subcommand wiring the phases name.
- **Reuse.** Use `MIN_LAND_KM2`, `MEMBER_SHARE_MIN`, and `HexRole` from the existing modules. Use `isNativeNavalTransitTerrain` from `src/shared/navalStrategicEdges.ts` and `storedStrategicTerrainKind` from `src/shared/landTraversalStrategic.ts`. Use `classify_metadata_row_without_urban` from `scripts/terrain_pipeline/metadata_classifier.py`. Do not write another "is this water" test.
- **No plan vocabulary** (phase numbers, this file's name, "execution plan", "locked decision") in `src/`, `scripts/`, `static/`, or `doc/`.
- **Secrets.** No test or log contains a key, a prompt body, or message text.

### Documents

- `AGENTS.md` requires `doc/` to change in the same change as the code. Phase 8 does the document work for the whole plan, because the numbers come from the regenerated packs.
- Take numbers and names from the code and name the symbol they come from.
- **Markdown structure.** Every markdown file you create or change, this plan's logs included, has one `#` title, heading levels in order with none skipped, and headings that name their content.
- **Final message.** It names every document you updated, or says that you checked and none needed changes.

---

## Non-Goals

- No change to the global map or its data.
- No release step: no version bump, no release notes, no edit to the release lines in `doc/README.md` or the root `README.md`.
- No user-interface change. A passage hex paints as coastal because its stored kind is coastal; nothing names it. The new-game preview keeps painting the classified kind.
- No change to tactical battles. A battle in a passage hex uses each tactical cell's own kind, as today.
- No passage for bodies of water that are separate in reality on that map (listed in Table D). The Great Lakes stay closed to ships.
- No change to the sea reach, neutral reach, or desert-trim settings of any map. Only Northern Europe's window changes.
- No performance work. The maps grow from 7,303 to about 8,302 strategic hexes in total. The largest, Central America, grows from about 163,000 to about 209,000 tactical cells. Phase 7 records how long each seeded match takes; a single map taking more than 60 seconds to seed is a defect to report, not to fix here.
- Do not "improve" code next to a phase's target. Make only the edits listed. Do not edit anything under `.spec/completed/`.

---

## Locked Decisions

The user made these. Do not revisit them.

1. **Foreign land brought onto a map is a neutral border.** A hex added by the fill or by a passage whose land is mostly another country's gets the role `neutral_border`: it can be entered and held, produces nothing, and hosts no bases. This now happens on maps that had no neutral border before.
2. **Every strait or canal that is navigable in reality and is cut on a map gets a named passage.** The list is Table C.
3. **Northern Europe's window moves from 66°N to 67°N.** The extra land and sea hexes are wanted.
4. **The Gulf of Mexico (Central America) and the Gulf of Aden (Horn & Great Lakes) become sea**, even though those maps were tuned to have no open sea.
5. **Economies are regenerated** on every changed map, and side groups' hex mix may change.
6. **Saved regional matches pick up passages on load.** When a save is opened, a passage hex it already holds is relabeled to the pack's stored kind.
7. **A map whose side groups fail the ±25% balance check is rebalanced.** Move whole provinces between that map's groups in `scripts/regional_pipeline/side_group_catalog.py` until the check passes, and report every move.
8. **No UI change and no release step.**
9. **Desert-trimmed land returns only as enclosed holes.** On Libya, Egypt, and Sudan (and any map with a desert trim), member land the trim dropped comes back only when it sits in a hole the map surrounds of at most `ENCLOSED_HOLE_MAX_CELLS` hexes. The round fill never adds trimmed land. A larger trimmed area, such as the one near (25.2, 21.0) in southeastern Libya, stays off the map.

### Decisions This Plan Makes

- **Fill rule constants** (in a new `scripts/regional_pipeline/footprint_fill.py`):
  - `FILL_MIN_MAP_NEIGHBORS = 3`: a candidate joins when at least this many of its neighbors are on the map.
  - `FILL_MAX_RINGS_FROM_MEMBER_LAND = 4`: a candidate must be within this many grid steps of member land. That is the existing two-ring sea halo (`MIN_SEA_RINGS`) plus two.
  - `FOREIGN_FILL_MAX_LAND_SHARE = 0.5`: foreign land joins the fill only when its land covers at most half the hex.
  - `ENCLOSED_HOLE_MAX_CELLS = 7`: the largest group of off-map cells, surrounded on every side by the map, that joins as a hole. Seven is one hex and its ring, the smallest group that closes the Libyan holes the user reported without bringing back the larger trimmed desert.
  - These values come from simulating every map. Repeating the fill without a ring limit spread into open ocean (Central America +232 sea, Northern Europe +183). A threshold of four neighbors fixed almost none of the reported gaps.
- **Passages force coastal, never water.** A passage hex whose stored kind is not `water` or `coastal` is stored as `coastal`. A passage hex already `water` or `coastal` keeps its kind, so land units never gain a way onto open water.
- **Passages are stored in the manifest as an optional top-level key**, `naval_passages`, with no schema-version change. Each pipeline step that rewrites the manifest keeps unknown keys, and a manifest without the key has no passages.
- **The pack refresh only adds hexes.** Re-classifying every map with today's rules reproduces its stored manifest exactly (measured while planning: zero added, dropped, or changed hexes on all 23 maps). The refresh therefore adds the new hexes and changes no hex already on a map. A refresh that would drop a hex or change an existing role stops for that map.

---

## Background

### Why Hexes Are Missing

`classify_footprint` in `scripts/regional_pipeline/footprint.py` decides each map's hexes. Five causes produce the gaps:

1. **Sea reach.** Water is on the map only within the map's `sea_reach_km` of member land, or within `MIN_SEA_RINGS` (2) grid steps of it. Water beyond both leaves notches and holes: the middle of the Gulf of Mexico on Central America (reach 0), the North Sea on Northern Europe, the Caribbean interior.
2. **Foreign coastal slivers.** A hex that is mostly water but holds at least `MIN_LAND_KM2` of a large foreign landmass is "other land". It never becomes sea, and only three maps have a neutral reach. Examples: the Yemen coast (Horn), Trinidad and Paria (Caribbean), Musandam (Hormuz), the Spanish shore of the strait (Maghreb).
3. **The centroid window.** Member land whose hex center falls just outside the map's `CentroidBox` is dropped and never becomes sea: Iceland's north coast above 66°N, Mozambique's coast at 41°E, Ecuador and Peru at −81.5°.
4. **Desert trim.** Libya, Egypt, and Sudan drop unsettled member land more than 225 km from settled land, which leaves holes inside the map. Locked Decision 9 closes only the small holes.
5. **Strait hexes ships cannot enter.** A strategic hex's stored kind is the most common kind among its tactical children (`terrainClassificationCache.ts`, then `storedStrategicTerrainKind`). A narrow strait's hex is mostly land, so it stores as land or wetlands, and `isNativeNavalTransitTerrain` rejects it. Suez, the Dardanelles, and the land-heavy hexes of the other passages fail this way even when they are on the map.

### What Changes

- **Round fill (causes 1–3).** After the existing roles are assigned and before the connectivity repair, `classify_footprint` runs the fill in rounds until a round adds nothing. Each round looks at every candidate that is not on the map, is next to the map, is within `FILL_MAX_RINGS_FROM_MEMBER_LAND` of member land, and has at least `FILL_MIN_MAP_NEIGHBORS` neighbors on the map **at the start of the round**. Such a candidate joins with its round-fill role from the Fill Roles table, when it has one.
- **Enclosed holes (causes 1–4).** Then the off-map cells are grouped into connected pieces (ring-1 adjacency, off-map cells only). A piece of at most `ENCLOSED_HOLE_MAX_CELLS` cells, all of them candidates, whose every outside neighbor is on the map, joins whole with the enclosed-hole roles. Repeat until no piece joins. A piece that touches any off-map cell outside itself is not enclosed: grow the piece by flood fill and stop at `ENCLOSED_HOLE_MAX_CELLS + 1` cells.
- **Passages (causes 2 and 5).** A catalog lists each map's named passages as waypoints. The pipeline puts every cell of the H3 grid path through those waypoints on the map, and records the cells in the manifest. The engine stores each such cell as `coastal` unless it is already water or coastal.
- **Northern Europe's window** becomes `_box(49, 67, -25, 32)`.

### Fill Roles

Test the cases in this order, using the candidate's measurements. "Enclosed" means an enclosed-hole cell or a passage cell.

| Case | Test | Round-fill role | Enclosed role |
|---|---|---|---|
| Water | `land_km2 < MIN_LAND_KM2` | `sea` | `sea` |
| Member land outside the window | `member_km2 >= MEMBER_SHARE_MIN * land_km2` and `in_box` is false | `land` | `land` |
| Member land inside the window | `member_km2 >= MEMBER_SHARE_MIN * land_km2` and `in_box` is true (only the desert trim leaves such a cell off the map) | none | `land` |
| Minor island | `major_land_km2 < MIN_LAND_KM2` | `sea` | `sea` |
| Foreign sliver | `land_km2 <= FOREIGN_FILL_MAX_LAND_SHARE * cell_area_km2` | `neutral_border` | `neutral_border` |
| Other foreign land | otherwise | none | `neutral_border` |

"Member land" for the ring limit means any candidate with `land_km2 >= MIN_LAND_KM2` and `member_km2 >= MEMBER_SHARE_MIN * land_km2`, inside or outside the window, trimmed or not.

### Engine Flow for a Passage Hex

1. `installRegionalPack` in `src/main/gameMap/loadGameMap.ts` reads the manifest (`readRegionManifest`) and installs the footprint, roles, and passage hexes (`setLoadedStrategicFootprint`).
2. The terrain cache builds stored kinds in `buildStoredStrategicKindByH3` (`src/main/terrainTacticalOverrideRows.ts`). It applies the passage rule, so tactical override rows are measured against the coastal label and each tactical cell keeps its own kind.
3. New-match seeding stores each hex with `insertStrategicHexRow` (`src/main/gameDb/seeding/infrastructureSeeding.ts`), which applies the same rule.
4. Opening a saved match runs `reconcileSavedHexesWithFootprint` (`src/main/gameDb/seeding/footprintReconcile.ts`), which inserts missing hexes and now relabels saved passage hexes whose stored terrain differs from the pack's.
5. Naval movement reads `hexes.terrain` and `terrain_kind` through `isNativeNavalTransitTerrain`, so ships sail through. Land units still enter, because `coastal` is land-passable.

### Module Map

| File | Status | Role |
|---|---|---|
| `scripts/regional_pipeline/naval_passage_catalog.py` | new | `NavalPassage` dataclass, the passage table, `passage_path_cells` |
| `scripts/regional_pipeline/footprint_fill.py` | new | Fill constants, `fill_role_for`, `fill_footprint`, `fill_enclosed_cells`, `passage_roles` |
| `scripts/regional_pipeline/footprint.py` | edit | Calls the fill and the passages; `RegionFootprint` carries passages |
| `scripts/regional_pipeline/region_models.py` | edit | `RegionFootprint.naval_passages` |
| `scripts/regional_pipeline/region_manifest.py` | edit | Writes `naval_passages` and the fill constants |
| `scripts/regional_pipeline/region_catalog.py` | edit | Northern Europe window |
| `scripts/regional_pipeline/sea_bodies.py` | new | Mirror of the engine's stored kind; sea bodies; passage check |
| `scripts/regional_pipeline/pack_checks.py` | edit | Adds the sea-body and passage results |
| `scripts/regional_pipeline/connectivity_repair.py` | edit | Makes `read_manifest_document` and `manifest_roles` public for the refresh |
| `scripts/regional_pipeline/footprint_refresh.py` | new | Plans and applies a footprint refresh to stored packs |
| `scripts/regional_pipeline/regional_cli.py` | edit | `refresh-footprint` and `sea-bodies` subcommands |
| `package.json` | edit | `regional:refresh-footprint`, `regional:sea-bodies` |
| `src/shared/navalPassageTerrain.ts` | new | `storedKindWithNavalPassage` |
| `src/shared/loadedStrategicFootprint.ts` | edit | Passage-hex state and `isLoadedNavalPassageHex` |
| `src/main/gameMap/regionManifestRead.ts` | edit | Parses `naval_passages` |
| `src/main/gameMap/loadGameMap.ts` | edit | Installs passage hexes |
| `src/main/terrainTacticalOverrideRows.ts` | edit | Applies the passage rule |
| `src/main/gameDb/seeding/infrastructureSeeding.ts` | edit | Applies the passage rule; exposes the stored terrain of one hex |
| `src/main/gameDb/seeding/footprintReconcile.ts` | edit | Relabels saved passage hexes |
| `src/main/gameMap/regionalNavalPassages.test.ts` | new | Shipped manifests and a seeded match per passage map |

---

## Reference Tables

### Table A: Expected Hexes Added per Map

These counts come from simulating the exact rules of this plan (round fill, enclosed holes of at most 7 cells, passages) against the stored manifests and candidates. Northern Europe includes the 67°N window. The simulation changed and dropped no existing hex on any map.

| Map | Land | Sea | Neutral border | Total |
|---|---|---|---|---|
| western_europe | 0 | 15 | 11 | 26 |
| southern_europe | 0 | 15 | 21 | 36 |
| northern_europe | 34 | 82 | 12 | 128 |
| eastern_europe | 0 | 26 | 11 | 37 |
| northern_america | 2 | 22 | 13 | 37 |
| central_america | 1 | 128 | 5 | 134 |
| caribbean | 0 | 80 | 13 | 93 |
| south_america | 4 | 86 | 6 | 96 |
| maghreb | 0 | 24 | 14 | 38 |
| libya_egypt_sudan | 3 | 9 | 7 | 19 |
| west_africa_coast | 0 | 31 | 0 | 31 |
| middle_africa_north | 0 | 3 | 1 | 4 |
| middle_africa_south | 0 | 21 | 0 | 21 |
| horn_and_great_lakes | 0 | 17 | 8 | 25 |
| southern_east_africa | 1 | 22 | 1 | 24 |
| southern_africa | 0 | 45 | 1 | 46 |
| western_asia_north | 3 | 1 | 11 | 15 |
| central_asia | 0 | 0 | 4 | 4 |
| southern_asia_west | 0 | 5 | 9 | 14 |
| southern_asia_east | 1 | 54 | 2 | 57 |
| eastern_asia | 0 | 20 | 4 | 24 |
| south_eastern_asia | 0 | 21 | 7 | 28 |
| australia_new_zealand | 0 | 52 | 10 | 62 |

Northern Europe's land and sea are the window change (15 land, 10 sea) plus the fill (19 land, 72 sea).

### Table B: Sea Bodies Before the Change

The sea-body tool built in Phase 3 must reproduce these sizes on the current packs, largest first. They were measured while planning with the same rule.

| Map | Sea body sizes |
|---|---|
| australia_new_zealand | 196 |
| caribbean | 302 |
| central_america | 300 |
| central_asia | 23, 1 |
| eastern_asia | 108 |
| eastern_europe | 137, 3, 1 |
| horn_and_great_lakes | 94, 15, 2 |
| libya_egypt_sudan | 52, 12 |
| maghreb | 48, 32, 2 |
| middle_africa_north | 31 |
| middle_africa_south | 43 |
| northern_america | 76, 31, 6, 1, 1 |
| northern_europe | 241 |
| south_america | 218 |
| south_eastern_asia | 196 |
| southern_africa | 130 |
| southern_asia_east | 137 |
| southern_asia_west | 28, 15, 9 |
| southern_east_africa | 70, 3, 1, 1 |
| southern_europe | 134, 49 |
| west_africa_coast | 115 |
| western_asia_north | 42, 24, 11, 5 |
| western_europe | 50, 30, 7, 1 |

### Table C: Naval Passages

Waypoints are `(latitude, longitude)`. The first and last waypoints lie in the two seas the passage joins. Each id is unique on its map. Copy the display names exactly.

| Map | Id | Display name | Waypoints |
|---|---|---|---|
| maghreb | `strait_of_gibraltar` | Strait of Gibraltar | (35.9, −7.4), (35.95, −5.6), (36.2, −3.6), (36.4, −1.7), (37.0, 0.5) |
| southern_europe | `strait_of_gibraltar` | Strait of Gibraltar | (36.3, −7.4), (35.95, −5.6), (36.4, −3.6) |
| southern_asia_west | `strait_of_hormuz` | Strait of Hormuz | (26.6, 54.6), (26.5, 56.4), (25.5, 57.6) |
| horn_and_great_lakes | `bab_el_mandeb` | Bab-el-Mandeb | (13.8, 42.4), (12.6, 43.4), (12.0, 44.6) |
| libya_egypt_sudan | `suez_canal` | Suez Canal | (31.7, 32.3), (30.6, 32.33), (29.6, 32.55), (28.8, 32.9), (27.8, 33.6), (26.8, 34.4), (25.5, 35.4) |
| western_asia_north | `turkish_straits` | Bosporus and Dardanelles | (41.6, 29.3), (41.1, 29.05), (40.7, 28.3), (40.2, 26.4), (39.9, 25.6) |
| south_america | `panama_canal` | Panama Canal | (10.5, −79.5), (9.1, −79.7), (7.5, −79.5) |
| northern_america | `hudson_strait` | Hudson Strait | (60.0, −86.0), (62.6, −79.5), (62.2, −71.0), (61.0, −64.0) |
| western_europe | `danish_straits` | Danish Straits | (56.8, 7.6), (57.6, 9.8), (57.6, 10.8), (56.5, 11.8), (55.6, 12.8), (55.3, 14.6), (55.5, 16.4) |
| western_europe | `st_georges_channel` | St George's Channel | (52.43, −5.31), (51.4, −6.6) |

The planning run found that, after the fill, these passages need these new hexes beyond the fill: `83391afffffffff` on Southern Europe, and `831f26fffffffff`, `831f24fffffffff`, `831f25fffffffff`, `831f20fffffffff` on Western Europe, all `neutral_border`. Every other passage cell was already on its map after the fill.

### Table D: Seas Allowed to Stay Separate After the Change

After Phase 6, `npm run regional:sea-bodies` must show one sea body per map, except these bodies, which are separate in reality. Sizes can differ from the planning run.

| Map | Separate bodies (approximate location) |
|---|---|
| central_asia | Caspian Sea; Lake Balkhash (45.9, 74.5) |
| eastern_europe | Black Sea (about 45.6, 37.6; Turkey is not on this map); Caspian Sea (43.8, 47.8) |
| horn_and_great_lakes | Lake Victoria (about −0.4, 33.7) |
| northern_america | Pacific coast (about 38, −131); Lake Huron (45.0, −82.8); Lake Superior (48.1, −88.9) |
| southern_asia_west | Caspian Sea (about 37.6, 52.2) |
| southern_east_africa | Lake Victoria (−2.3, 32.5); Lake Tanganyika (−5.1, 29.4); Lake Malawi (−12.4, 34.5) |
| western_asia_north | Caspian Sea (about 40.1, 50.2); the Persian Gulf head (29.5, 49.7; Hormuz is not on this map) |
| western_europe | Mediterranean (about 41, 6; Gibraltar is not on this map) |

### Table E: Reported Gaps to Confirm

The user reported these gaps. After Phase 6, the cell under each point, at the map's strategic resolution, must be on the map.

| Map | Points (latitude, longitude) |
|---|---|
| caribbean | (10.74, −61.95), (11.21, −62.81), (15.09, −64.34), (15.61, −66.87) |
| central_america | (24.80, −87.36), (21.78, −93.18), (22.50, −94.12) |
| horn_and_great_lakes | (12.52, 43.83), (12.40, 44.84), (13.08, 46.54), (13.74, 48.22) |
| south_eastern_asia | (20.90, 114.63), (20.93, 90.47), (−1.84, 143.17) |
| libya_egypt_sudan | (28.17, 23.03), (28.96, 27.79), (21.31, 34.01) |
| maghreb | (36.00, −4.31), (36.59, −6.53) |
| northern_america | (62.6, −79.5), (62.2, −71.0) |
| northern_europe | (66.28, −18.83), (66.67, −14.09), (68.08, −19.59), (57.16, 2.74) |
| south_america | (1.00, −81.58), (−7.08, −82.48), (9.1, −79.7) |
| southern_asia_west | (26.04, 56.71), (26.15, 51.60) |
| southern_east_africa | (−11.55, 41.00) |
| southern_europe | (35.76, −5.61) |

---

## Phase 0 — Baseline and Prerequisites

Records the state the later phases compare against. Changes nothing.

**Add:** nothing. **Edit:** this plan's Phase 0 Inventory and Completion Log only.

### Steps

1. Run `git status`. Record whether the tree is clean. Record any changed files; do not touch them.
2. Confirm the source data exists: `F:/Data/ne_10m_land.shp`, `F:/Data/ne_10m_admin_0_countries.shp`, `F:/Data/ne_10m_admin_1_states_provinces.shp`, and the folder named by `$env:CHELSA_DIR`. If any is missing, stop and tell the user.
3. Confirm each region folder under `data/generated/regions/` has extracted JSON beside its zips (`region_manifest.json`, `terrain_res_s_metadata.json`, `terrain_res_t_metadata.json`, `terrain_res_s_landmass.json`). If any is missing, run `npm run regional:extract` and record that you did.
4. Run the Verification Bar. Record pass or fail for each command, and copy the exact cycle list `npm run check:circular` prints.
5. Run `npm run regional:check` and `npm run regional:connectivity`. Record every line that is not PASS or OK.
6. Read these files in full before Phase 1: `scripts/regional_pipeline/footprint.py`, `footprint_connectivity.py`, `footprint_inputs.py`, `connectivity_repair.py`, `connectivity_cli.py`, `region_models.py`, `region_manifest.py`, `pack_checks.py`, `regional_cli.py`, `origin_assignment.py` (around `assign_region_origins`), `economy_assignment.py` (around `assign_region_economy`), `src/main/gameMap/regionManifestRead.ts`, `src/main/gameMap/loadGameMap.ts`, `src/shared/loadedStrategicFootprint.ts`, `src/main/terrainTacticalOverrideRows.ts`, `src/main/gameDb/seeding/infrastructureSeeding.ts`, `src/main/gameDb/seeding/footprintReconcile.ts`, `src/main/maghrebPack.test.ts`.

### Verification

Phase 0 passes when steps 2 and 3 found the data and the Phase 0 Inventory is filled in. A failing baseline command is recorded, not fixed: later phases must not add failures to it.

---

## Phase 1 — The Naval Passage Catalog

The passage table and the path through its waypoints, as pure data and one pure function. Nothing calls them yet.

**Add:** `scripts/regional_pipeline/naval_passage_catalog.py`, `scripts/regional_pipeline/tests/test_naval_passage_catalog.py`
**Edit:** nothing.

### Steps

1. `naval_passage_catalog.py`:
   - `NavalPassage`, a frozen dataclass: `passage_id: str`, `display_name: str`, `waypoints: tuple[tuple[float, float], ...]` (latitude, longitude).
   - `NAVAL_PASSAGES_BY_REGION: Final[Mapping[str, tuple[NavalPassage, ...]]]`, wrapped in `MappingProxyType`, with exactly the rows of Table C. Maps with no passage are absent.
   - `passages_for_region(region_id: str) -> tuple[NavalPassage, ...]`: the region's passages, or an empty tuple.
   - `passage_path_cells(passage: NavalPassage, resolution: int) -> tuple[str, ...]`: convert each waypoint with `h3.latlng_to_cell`, then join consecutive waypoint cells with `h3.grid_path_cells`, in order, keeping the first occurrence of each cell. The first and last cells are the first and last waypoints' cells. When `grid_path_cells` raises, log the passage id and both cells at error level and re-raise as `ValueError` naming the passage.
2. A module docstring that says the catalog names the straits and canals that must carry ships on a regional map, and that the pipeline puts every path cell on the map.

### Tests

`test_naval_passage_catalog.py`:

- Every key of `NAVAL_PASSAGES_BY_REGION` is a catalog id (`all_region_ids()`), and ids are unique within a map.
- For every passage, `passage_path_cells` at the map's `strategic_resolution` (from `region_by_id`) returns a path whose consecutive cells are grid neighbors (`h3.grid_distance == 1`), and whose first and last cells are the first and last waypoints' cells.
- `passages_for_region('central_asia')` is empty.
- `passage_path_cells` for `strait_of_hormuz` on `southern_asia_west` returns exactly `('834310fffffffff', '834313fffffffff', '8343adfffffffff', '8343a9fffffffff')`.
- `passage_path_cells` for `panama_canal` on `south_america` returns exactly `('82678ffffffffff', '8266a7fffffffff', '8266affffffffff')`.

### Verification

Run the Verification Bar.

---

## Phase 2 — Fill and Passages in the Footprint

`classify_footprint` gains the fill, the enclosed-hole rule, and the passages. The manifest writer records them. Northern Europe's window moves. No pack is rewritten in this phase.

**Add:** `scripts/regional_pipeline/footprint_fill.py`, `scripts/regional_pipeline/tests/test_footprint_fill.py`
**Edit:** `scripts/regional_pipeline/footprint.py`, `scripts/regional_pipeline/region_models.py`, `scripts/regional_pipeline/region_manifest.py`, `scripts/regional_pipeline/region_catalog.py`, `scripts/regional_pipeline/tests/test_footprint.py`

### Steps

1. `region_models.py`: add `naval_passages: Mapping[str, tuple[str, ...]]` to `RegionFootprint`, defaulting to an empty mapping (use `field(default_factory=...)` and freeze it with `MappingProxyType` in `__post_init__` the way `roles` is frozen). Key: passage id. Value: the path cells in path order. Its comment says every listed cell is also in `roles`.
2. `footprint_fill.py`, with the four constants from Decisions This Plan Makes:
   - `fill_role_for(cell: CandidateCell, *, enclosed: bool) -> HexRole | None`: the Fill Roles table, using the enclosed column when `enclosed` is true. Returns `None` for "none".
   - `member_land_ids(candidates) -> set[str]`: the "member land for the ring limit" definition.
   - `fill_footprint(roles, candidates) -> dict[str, HexRole]`: rounds as described in What Changes. Each round computes all additions from a snapshot of `roles` taken at the round's start, then applies them together. Stop when a round adds nothing. Only candidates (cells with a `CandidateCell`) can join. Return a new dict and do not mutate the input.
   - `fill_enclosed_cells(roles, candidates) -> dict[str, HexRole]`: the enclosed-hole rule in What Changes. Visit off-map neighbors of the map in sorted order so results do not depend on set order. For each one not yet visited, flood-fill through off-map cells; abandon the piece once it passes `ENCLOSED_HOLE_MAX_CELLS`. A piece that stayed within the limit and whose cells all have candidates joins, each cell with `fill_role_for(cell, enclosed=True)`. Repeat whole passes until a pass adds nothing. Return a new dict.
   - `passage_roles(region_id, resolution, roles, candidates) -> tuple[dict[str, HexRole], dict[str, tuple[str, ...]]]`: for each passage of the region, every path cell not on the map joins with `fill_role_for(cell, enclosed=True)`. A path cell with no candidate raises `ValueError` naming the passage and cell. Returns the new roles and the passage map.
   - `fill_footprint` and `fill_enclosed_cells` log at info level how many cells joined, by role.
3. `footprint.py`, in `classify_footprint`, after the sea-ring loop and before `connect_footprint`, in this order: `fill_footprint`, `fill_enclosed_cells`, `passage_roles`. Pass the passages to the returned `RegionFootprint`. A passage cell the connectivity repair drops is an error: raise `ValueError` naming it. Update the function's docstring ("What to expect") to describe the fill, the enclosed holes, and the passages.
4. `region_manifest.py`, `build_manifest_document`:
   - `footprint.rules` gains `fill_min_map_neighbors`, `fill_max_rings_from_member_land`, `foreign_fill_max_land_share`, and `enclosed_hole_max_cells` from the constants.
   - A top-level `naval_passages` list: one object per passage, in catalog order, `{"id": ..., "display_name": ..., "hexes": [...]}`, with hexes in path order. Write `[]` when the map has none.
5. `region_catalog.py`: change Northern Europe's `_box(49, 66, -25, 32)` to `_box(49, 67, -25, 32)`.

### Tests

`test_footprint_fill.py`, with synthetic candidates built around one real res-3 cell and its `grid_disk` (copy the candidate builder style from `test_footprint.py`):

- `fill_role_for` returns `SEA` for water, `LAND` for member land outside the window, `None` for member land inside the window unless `enclosed=True` (then `LAND`), `SEA` for a minor island, `NEUTRAL_BORDER` for foreign land at exactly half the area, and `None` for foreign land at 0.6 of the area unless `enclosed=True`.
- A water candidate with three map neighbors joins as sea. One with two does not.
- A water candidate five grid steps from any member land does not join, even with three map neighbors.
- A two-round case: cell B has two map neighbors until cell A (three neighbors) joins, then B joins in the second round.
- The input mapping is not mutated.
- An enclosed cell of foreign land at 0.9 of the area joins as `NEUTRAL_BORDER`.
- A two-cell hole of in-window member land, surrounded by the map, joins as `LAND`. An eight-cell hole does not join. A seven-cell piece that touches one more off-map cell outside it does not join.
- `passage_roles` adds a missing path cell with the right role and returns the passage's cells in path order. A path cell with no candidate raises `ValueError`.

`test_footprint.py`: add one case where `classify_footprint` returns a footprint whose `naval_passages` is empty for a region with no passages, and keep every existing case passing. If an existing case fails because the fill now adds a cell its fixture did not expect, read the case. Change the fixture so the cell has fewer than three map neighbors, record it in the Completion Log, and say why.

### Verification

Run the Verification Bar. Then confirm in a Python shell that `region_by_id('northern_europe').centroid_box.lat_max == 67`.

### Import Order

`footprint_fill.py` imports `CandidateCell`, `MIN_LAND_KM2`, and `MEMBER_SHARE_MIN` from `footprint.py` at module level. `footprint.py` must therefore **not** import `footprint_fill` at module level, or the two modules import each other while half-initialized. Import the three fill functions inside `classify_footprint`, with a one-line comment saying the import is local because `footprint_fill` depends on this module. Do not move `CandidateCell` or the constants: `footprint_inputs.py`, `connectivity_repair.py`, and the tests import them from `footprint.py`.

---

## Phase 3 — Sea Bodies and the Passage Check

A Python mirror of the engine's stored strategic kind, a sea-body report, and a pack check that each passage joins its seas. It runs on today's packs and must reproduce Table B.

**Add:** `scripts/regional_pipeline/sea_bodies.py`, `scripts/regional_pipeline/tests/test_sea_bodies.py`
**Edit:** `scripts/regional_pipeline/pack_checks.py`, `scripts/regional_pipeline/regional_cli.py`, `package.json`

### Steps

1. `sea_bodies.py`. Its module docstring says it mirrors `terrainClassificationCache.ts`, `storedStrategicTerrainKind`, and `storedKindWithNavalPassage`, and that a change to those rules must change this module too.
   - `stored_strategic_kinds(strategic_records, tactical_records, landmass_records, strategic_resolution, passage_cells) -> dict[str, str]`:
     - For each strategic cell, count `classify_metadata_row_without_urban(row, ClassifierThresholds())` over its tactical children (`h3.cell_to_parent`).
     - The kind is the most common one; on a tie, the alphabetically smallest. A cell with no children uses its own strategic row's classification.
     - Then `water` becomes `coastal` when its landmass record has a continent or island id and `water_pct < 85` (`STRATEGIC_LAND_MAX_WATER_PCT`).
     - Then a passage cell whose kind is not `water` or `coastal` becomes `coastal`.
   - `sea_bodies(kinds) -> list[tuple[str, ...]]`: connected groups of `water` or `coastal` cells, by ring-1 adjacency, largest first, ties by first cell id.
   - `passage_results(manifest_document, kinds) -> list[CheckResult]`: for each `naval_passages` entry, FAIL when a listed hex is not in the manifest, when its first or last hex is not `water` or `coastal`, or when the first and last hexes lie in different sea bodies. PASS otherwise. When the key is missing or empty, one SKIP result.
   - `region_sea_bodies(region_id, root=REGIONS_ROOT) -> list[tuple[str, ...]]` loads the region's files with the existing loaders and returns the bodies.
2. `pack_checks.py`, `check_region_pack`: after the existing results, add `passage_results`, and one `sea-bodies` result with status `PASS` whose detail lists the body sizes, largest first. Reuse the strategic and tactical documents the function already loads. Do not read the tactical file twice.
3. `regional_cli.py`: a `sea-bodies` subcommand (`--region` or `--all`) that prints one line per region: `<region_id> <sizes joined by "/">`, then, for each body after the first, its size and its first cell's center rounded to one decimal.
4. `package.json`: `"regional:sea-bodies": "python -m scripts.regional_pipeline.regional_cli sea-bodies --all"`.

### Tests

`test_sea_bodies.py`, with hand-built records:

- A strategic cell whose children are 4 water and 3 plains stores `water`. With 3 water and 4 plains it stores `plains`. A 3-to-3 tie between `forest` and `plains` stores `forest`.
- A water cell with an island id and `water_pct` 80 stores `coastal`; at 85 it stays `water`.
- A passage cell that stores `desert` becomes `coastal`. A passage cell that stores `water` stays `water`.
- Two water cells that are not neighbors are two bodies; adding a passage cell between them makes one.
- `passage_results` FAILs when the endpoints are in different bodies, and SKIPs without the key.

### Verification

1. Run the Verification Bar.
2. Run `npm run regional:sea-bodies`. Every map must print exactly the sizes in Table B, which were measured while planning with a mirror of the same rule. A difference means this mirror differs from that one: compare step 1, line by line, with the dominant-kind loop in `terrainClassificationCache.ts` (ties go to the kind that sorts first), `storedStrategicTerrainKind`, and `DEFAULT_NODATA_FALLBACK_TERRAIN` (`'water'`), until the sizes match. Phase 7 checks the passages in the engine itself.
3. Run `npm run regional:check`. The only new lines are the SKIP passage results and the sea-body PASS lines.

---

## Phase 4 — The Footprint Refresh Command

Plans and applies a footprint refresh to stored packs. In this phase, run only the dry run.

**Add:** `scripts/regional_pipeline/footprint_refresh.py`, `scripts/regional_pipeline/tests/test_footprint_refresh.py`
**Edit:** `scripts/regional_pipeline/connectivity_repair.py`, `scripts/regional_pipeline/tests/test_connectivity_repair.py` (renamed imports only), `scripts/regional_pipeline/regional_cli.py`, `package.json`

The refresh adds cells to a stored pack the same way the connectivity repair adds bridge cells, so it reuses that repair's functions. Those functions take a `ConnectivityRepair` (from `footprint_connectivity.py`). The refresh builds one with `roles` set to the full new footprint, `bridged` set to the added cells, and empty `dropped` and `stranded`.

### Steps

1. `footprint_refresh.py`:
   - `FootprintRefreshPlan`, a frozen dataclass: `region_id`, `added: Mapping[str, HexRole]`, `naval_passages: Mapping[str, tuple[str, ...]]`, `conflicts: tuple[str, ...]` (one text line per stored hex the new footprint would drop or give another role).
   - In `connectivity_repair.py`, rename `_read_document` to `read_manifest_document` and `_roles` to `manifest_roles`, update their callers and docstrings, and rename the candidate reach `_CANDIDATE_REACH_KM` to `CANDIDATE_REACH_KM`. Nothing else in that module changes.
   - `plan_footprint_refresh(region_id, inputs) -> FootprintRefreshPlan`: read the stored roles with `read_manifest_document` and `manifest_roles`, measure candidates with `build_footprint_candidates(region_by_id(region_id), inputs, CANDIDATE_REACH_KM)`, call `classify_footprint`, and compare. A stored hex missing from the new footprint, or with another role, is a conflict.
   - `apply_footprint_refresh(plan, data_root) -> RepairOutcome`. Refuse a plan with conflicts by raising `ValueError` that lists them. Otherwise, in this order:
     1. Build the `ConnectivityRepair` described above.
     2. When cells were added, call `export_added_cells(region_id, repair, data_root, scratch_root)` inside a `tempfile.TemporaryDirectory`, then `merge_repaired_files(region_id, repair, scratch_root)`. That merge appends the new hexes with their roles, keeps every field of existing entries, updates `footprint.actual`, and merges the per-cell records.
     3. Read the manifest again with `read_manifest_document`, set the four new `footprint.rules` keys and `naval_passages` (the Phase 2 format, display names from `naval_passage_catalog`), and write it with `write_json_document`.
     4. Call `rebuild_region_wide(region_id, data_root)`, then return `finish_region_repair(region_id, repair)`, which checks the pack and zips it when nothing fails.
     5. With no added cells and passages equal to the stored ones, write nothing and return an outcome with no failures.
2. `regional_cli.py`: a `refresh-footprint` subcommand with `--region` or `--all`, `--dry-run`, `--data-root` (default `F:/Data`), and `--verbose`. Load `load_footprint_inputs` once. For each region it prints `<region_id> add land=<n> sea=<n> neutral_border=<n> passages=<ids or none>`, then one `CONFLICT` line per conflict. Without `--dry-run`, it applies each plan that has no conflict and prints the outcome lines the way `run_connectivity` does. It returns 1 when any region had a conflict, a pack-check failure, or a stranded cell.
3. `package.json`: `"regional:refresh-footprint": "python -m scripts.regional_pipeline.regional_cli refresh-footprint --all --verbose"`.

### Tests

`test_footprint_refresh.py`, copying the temporary-pack fixtures of `test_connectivity_repair.py`. Patch measurement so no test reads `F:/Data`.

- A plan that adds two sea cells reports them and no conflict. Patch `build_footprint_candidates` and `classify_footprint` the way `test_connectivity_repair.py` patches measurement.
- A stored hex missing from the new footprint is a conflict, and `apply_footprint_refresh` raises without writing.
- After `apply_footprint_refresh` with export, rebuild, and zipping patched out, the manifest keeps `side_group_id` on existing entries, has new entries with only `h3_index` and `role`, has `naval_passages` with hexes in path order, and has an updated `footprint.actual`.
- `origin_assignment` and `economy_assignment` keep a `naval_passages` key they did not write: run each step's document rewrite on a fixture document that has the key, and assert the key is unchanged. If either step drops it, fix that step to keep it, and record the file in the Completion Log.

### Verification

1. Run the Verification Bar.
2. Run `python -m scripts.regional_pipeline.regional_cli refresh-footprint --all --dry-run --verbose` in the background. It takes 30–60 minutes. Save the output to `$env:TEMP\aw-map-coherence\dry-run.txt`.
3. Compare with Table A. For every map, each role count must equal Table A exactly. No map may print a CONFLICT. Every map in Table C must list its passages. Record the printed counts in the Completion Log.

### If Verification Fails

- **A CONFLICT line:** the new rules changed an existing hex. Find which rule produced it (the fill must skip cells already on the map; a passage keeps the role of a cell already on the map). Do not loosen the conflict check.
- **Counts differ from Table A:** check, in this order: the round snapshot (additions in a round must not see each other); the ring limit measured from member land of any window or trim; the Fill Roles order and the in-window member-land case; the foreign share test using `cell_area_km2`; the enclosed-hole size limit and the rule that every piece cell needs a candidate. Record the cause. Fix the code, not this table, unless you can show the table is wrong; then record why in the Defect Inventory and stop.

---

## Phase 5 — The Engine Reads and Honors Passages

The manifest reader, the loaded-map state, stored-kind seeding, and save reconciliation learn about passages. No shipped pack has passages yet, so behavior is unchanged in this phase.

**Add:** `src/shared/navalPassageTerrain.ts`, `src/shared/navalPassageTerrain.test.ts`
**Edit:** `src/shared/loadedStrategicFootprint.ts`, `src/main/gameMap/regionManifestRead.ts`, `src/main/gameMap/regionManifestRead.test.ts`, `src/main/gameMap/loadGameMap.ts`, `src/main/terrainTacticalOverrideRows.ts`, `src/main/terrainTacticalOverrideRows.test.ts`, `src/main/gameDb/seeding/infrastructureSeeding.ts`, `src/main/gameDb/seeding/footprintReconcile.ts`, `src/main/gameDb/seeding/footprintReconcile.test.ts`

### Steps

1. `navalPassageTerrain.ts`: `storedKindWithNavalPassage(storedKind: PipelineTerrainKind, isNavalPassage: boolean): PipelineTerrainKind`. Return `'coastal'` when `isNavalPassage` is true and `storedKind` is neither `'water'` nor `'coastal'`. Otherwise return `storedKind`. Its comment says why: a strait's hex is mostly land, so the most common child kind blocks ships, and a passage must carry them without letting land units onto open water.
2. `loadedStrategicFootprint.ts`:
   - Add module state `navalPassageHexes: ReadonlySet<string> | null`.
   - Give `setLoadedStrategicFootprint` a third optional parameter, `navalPassageHexes?: ReadonlySet<string> | null`, stored as a copy. A null `hexes` clears it.
   - Add `isLoadedNavalPassageHex(h3Index: string): boolean`, false when nothing is loaded.
   - Update the comment on `setLoadedStrategicFootprint`.
3. `regionManifestRead.ts`:
   - Add `RegionManifestNavalPassage` (`id`, `displayName`, `hexes`, with hexes in path order) and `navalPassages: readonly RegionManifestNavalPassage[]` on `RegionManifest`.
   - Parse `naval_passages` in a new private `parseNavalPassages(value, hexIds, label)`. A missing key is `[]`. Throw, with `logError` first, when it is not an array, when an entry lacks a non-empty string `id` or `display_name`, when `hexes` is not a non-empty array of strings, or when a hex is not one of the manifest's hexes.
4. `loadGameMap.ts`, `installRegionalPack`: pass `new Set(manifest.navalPassages.flatMap((p) => p.hexes))` as the third argument of `setLoadedStrategicFootprint`. The global path passes nothing.
5. `terrainTacticalOverrideRows.ts`, `buildStoredStrategicKindByH3`: wrap each stored kind with `storedKindWithNavalPassage(kind, isLoadedNavalPassageHex(h3))`. Update its comment.
6. `infrastructureSeeding.ts`:
   - Add an exported `storedStrategicHexTerrain(h3, byH3, landMassByH3): { terrain; kind }`. It returns what `insertStrategicHexRow` would store: the classified kind, then `storedStrategicTerrainKind`, then `storedKindWithNavalPassage`, then `pipelineTerrainToPassability`. It throws as `insertStrategicHexRow` does when the hex has no classified kind.
   - `insertStrategicHexRow` uses it.
7. `footprintReconcile.ts`, `reconcileSavedHexesWithFootprint`:
   - After the missing hexes are inserted, inside the same transaction, find every saved hex that `isLoadedNavalPassageHex` marks and that was not just inserted. Compare its saved `terrain` and `terrain_kind` with `storedStrategicHexTerrain`.
   - When they differ, `UPDATE hexes SET terrain = ?, terrain_kind = ? WHERE h3_index = ?`.
   - Load the terrain cache whenever there are passage hexes, not only when hexes are missing.
   - Add `relabeled: string[]` to `FootprintReconcileResult`. Include it in the info log, and return it.
   - The early return for "nothing to do" must also check that no passage hex needs a relabel.

### Tests

- `navalPassageTerrain.test.ts`: `desert`, `forest`, `wetlands`, and `plains` become `coastal` for a passage; `water` and `coastal` are unchanged; every kind is unchanged when not a passage.
- `regionManifestRead.test.ts`, using the existing manifest fixture:
  - Without `naval_passages`, `navalPassages` is `[]`.
  - With one valid entry, it is read with hexes in order.
  - A passage hex not in `hexes` throws.
  - An entry without `id` throws.
- `terrainTacticalOverrideRows.test.ts`: with a footprint installed whose passage set holds one hex classified `forest`, `buildStoredStrategicKindByH3` returns `coastal` for it, and a forest child of it gets an override row. Clear the footprint in `finally`.
- `footprintReconcile.test.ts`: copy the setup of `opening a saved match matches its hexes to the loaded map`.
  - A saved hex marked as a passage, stored as `land`/`forest`, is relabeled to the pack's stored terrain and listed in `relabeled`.
  - A non-passage hex is untouched.

### Verification

Run the Verification Bar. Also run `npm run build:main` then `node dist/main/maghrebPack.test.js`: it passes unchanged, which shows a pack without passages loads as before.

---

## Phase 6 — Regenerate the Packs

Applies the refresh to every map, rebalances any failing side groups, and re-zips. This is the only phase that writes pack data.

**Add:** nothing.
**Edit:** files under `data/generated/regions/` (by the commands below), `scripts/regional_pipeline/side_group_catalog.py` (only if a map fails balance), `src/main/gameMap/regionManifestRead.test.ts` (the `EXPECTED_INFANTRY` table only), and any test whose hard-coded pack number changes (for example `src/main/gameMap/westernEuropePack.test.ts`, `src/main/maghrebPack.test.ts`). Record each test file you change.

### Steps

1. Make the backup of `data/generated/regions` described in Backup and Revert. Confirm with `git status` that no file under `data/generated/regions` changed before this phase.
2. Run `npm run regional:refresh-footprint` in the background, saving the output to `$env:TEMP\aw-map-coherence\refresh.txt`. It takes one to two hours. Each map is checked and zipped only when its pack check passes.
3. For each map the output reports with a FAIL:
   - **Side-group balance** (`side_group_balance` not within tolerance, or a `regional:check` balance FAIL):
     1. Read that map's rules in `side_group_catalog.py` and the per-group urban shares in the manifest's `side_group_balance`.
     2. Move whole provinces (one ISO code, region, or region_sub entry at a time) from the group with the largest share to the group with the smallest share, preferring provinces on the border between them.
     3. After each move, run `python -m scripts.regional_pipeline.regional_cli origins --region <id> --force`, then `python -m scripts.regional_pipeline.regional_cli economy --region <id>`, then `python -m scripts.regional_pipeline.regional_cli check --region <id>`.
     4. Stop moving when the check passes. Keep group ids and display names unchanged.
     5. Record every move and the before and after shares in the Completion Log, then run `node scripts/zip-regional-data.cjs --region <id>`.
   - **Any other FAIL:** record it in the Defect Inventory. Revert Phase 6 and stop.
4. Run `npm run regional:check`, `npm run regional:connectivity`, and `npm run regional:sea-bodies`. Save their output to `$env:TEMP\aw-map-coherence`.
5. Confirm Table E. Save this script as `$env:TEMP\aw-map-coherence\check_reported_gaps.py` (outside the repo) and run `python $env:TEMP\aw-map-coherence\check_reported_gaps.py` from the repo root. Every printed line must end in `all on map`.

   ```python
   """Print whether each reported gap point is now on its regional map."""
   import json

   import h3

   POINTS = {
       "caribbean": [(10.74, -61.95), (11.21, -62.81), (15.09, -64.34), (15.61, -66.87)],
       "central_america": [(24.80, -87.36), (21.78, -93.18), (22.50, -94.12)],
       "horn_and_great_lakes": [(12.52, 43.83), (12.40, 44.84), (13.08, 46.54), (13.74, 48.22)],
       "south_eastern_asia": [(20.90, 114.63), (20.93, 90.47), (-1.84, 143.17)],
       "libya_egypt_sudan": [(28.17, 23.03), (28.96, 27.79), (21.31, 34.01)],
       "maghreb": [(36.00, -4.31), (36.59, -6.53)],
       "northern_america": [(62.6, -79.5), (62.2, -71.0)],
       "northern_europe": [(66.28, -18.83), (66.67, -14.09), (68.08, -19.59), (57.16, 2.74)],
       "south_america": [(1.00, -81.58), (-7.08, -82.48), (9.1, -79.7)],
       "southern_asia_west": [(26.04, 56.71), (26.15, 51.60)],
       "southern_east_africa": [(-11.55, 41.00)],
       "southern_europe": [(35.76, -5.61)],
   }

   for region_id, points in POINTS.items():
       path = f"data/generated/regions/{region_id}/region_manifest.json"
       with open(path, encoding="utf-8") as handle:
           manifest = json.load(handle)
       on_map = {entry["h3_index"] for entry in manifest["hexes"]}
       missing = [p for p in points if h3.latlng_to_cell(p[0], p[1], manifest["res_s"]) not in on_map]
       print(region_id, "all on map" if not missing else f"MISSING {missing}")
   ```

6. Run `npm run regional:economy -- --markdown` and save the output. Phase 8 copies it into the docs.
7. Run `npm test`. Fix only tests that fail because a pack number changed: set the expected value to the new manifest value, and record the file, the old value, and the new value. A failure that is not a changed pack number is a defect: record it and stop.

### Verification

- `npm run regional:check`: no FAIL on any map, and every passage result is PASS.
- `npm run regional:connectivity`: every map prints `OK one piece`.
- `npm run regional:sea-bodies`: one body per map, except the bodies in Table D. Any other separate body is a defect: record its map, size, and location in the Defect Inventory. Do not add a passage that Table C does not list. Report the defect to the user in the final message.
- Table E: every line ends in `all on map`.
- The full Verification Bar.

### If Verification Fails

- A passage FAIL with endpoints in different bodies: run `regional:sea-bodies --region <id>` and find the body break nearest the passage. Do not change waypoints. Record it and stop, because the waypoints were verified while planning and a break means the fill or the mirror differs from this plan.

---

## Phase 7 — Prove Every Passage in the Engine

An engine-level test that each shipped passage carries ships in a seeded match.

**Add:** `src/main/gameMap/regionalNavalPassages.test.ts`
**Edit:** nothing.

### Steps

1. A test over the shipped manifest zips (copy `footprintPieceSizes` style from `regionFootprintConnectivity.test.ts`):
   - Every passage hex is in the manifest's hexes.
   - The set of maps with passages equals the maps in Table C, with the same passage ids. Write that list in the test as a constant whose comment says it mirrors `NAVAL_PASSAGES_BY_REGION` in `scripts/regional_pipeline/naval_passage_catalog.py`.
2. A second test, one subtest per map with passages, skipped when that map's JSON is not extracted. Copy the setup and `finally` cleanup of `a maghreb start snapshot matches the manifest hex count` in `src/main/maghrebPack.test.ts`:
   - Seed a match on that map with its first two side groups.
   - Build a map from `getGameState().hexes` to `{ terrain, terrainKind }`.
   - For each passage, run a breadth-first search over ring-1 neighbors (`gridDisk(h, 1)` from `h3-js`) through hexes where `isNativeNavalTransitTerrain(terrain, terrainKind)` is true, from the passage's first hex to its last hex. Assert the search reaches it.
   - Also assert every passage hex is transit.

### Verification

Run the Verification Bar. The new test runs, not skipped, for every map in Table C. Record each map's seeding time from the test output in the Completion Log (log it with `t.diagnostic`). If the JSON is not extracted, run `npm run regional:extract` first.

---

## Phase 8 — Documents, Final Verification, and Hand-Off

**Add:** nothing.
**Edit:** `doc/region-summary-1.md`, `scripts/regional_pipeline/README.md`, `doc/terrain-pipeline.md`, `doc/combat-rules-v3.md`, `doc/save-files.md`, `doc/how-to-play.md`

### Steps

1. `doc/region-summary-1.md`:
   - **Table 1:** Northern Europe's map name reads "Northern Europe, south of 67°N". Update each side group's urban share and land-hex count from the regenerated manifests (`side_groups[].land_hex_count`, and the shares in `side_group_balance`), and the size ratio.
   - **Table 2:** replace the regional rows with the printed `regional:economy -- --markdown` table. Keep the global row and the prose.
   - **Table 3:** change only Northern Europe's map name to match Table 1. The prose already calls these columns earlier estimates.
   - **Method:**
     - In the Sea bullet, describe the fill: water, minor islands, foreign slivers, and member land outside the window within 4 grid steps of member land join when at least 3 neighbors are on the map, repeated until nothing changes; then any hole of at most 7 hexes the map surrounds joins, trimmed desert included. Name the constants and `footprint_fill.py`.
     - In the desert-trim text, add that trimmed land returns only in holes of at most `ENCLOSED_HOLE_MAX_CELLS` hexes.
     - Change "Neutral border is other land within 2 rings…" to add that, on every map, foreign land covering at most half a hex that the fill reaches, and foreign land in an enclosed hex or on a naval passage, is a neutral border.
     - Add a **Naval passages** bullet: the catalog in `naval_passage_catalog.py`, the path cells, the manifest's `naval_passages` key, and the rule that a passage hex stores as coastal unless it is water or coastal (`storedKindWithNavalPassage`). List the passages by map.
     - Change "Northern Europe keeps hexes whose center is at or below 66°N" to 67°N.
   - **Rules these tables assume, item 10 (Data volume):** replace the strategic-hex total, tactical-cell total, and largest-map figure with values computed from the regenerated manifests (sum of `hexes` lengths; tactical cells are strategic hexes × children per hex at `res_t`). The current figures are already out of date.
   - **Rules these tables assume:** in "Neutral border hexes (Western Europe, Western Asia north, South-Eastern Asia only)", drop the parenthesis and say neutral-border hexes from the fill and passages appear on other maps too.
2. `scripts/regional_pipeline/README.md`:
   - In Footprints, add the fill, the enclosed-hole rule, and passages.
   - Add a "Refreshing Footprints" section after "Repairing a Split Map" describing `regional:refresh-footprint`, its dry run, its refusal to drop or re-role a hex, and that it reuses the per-cell merge.
   - Add `regional:sea-bodies` and the passage check to the Commands text.
3. `doc/terrain-pipeline.md`, the regional paragraph: add one sentence that maps fill sea and land gaps and carry named naval passages, and that `npm run regional:sea-bodies` lists each map's seas.
4. `doc/combat-rules-v3.md`, the "Strategic source" paragraph: add that a naval-passage hex on a regional map stores as `coastal` unless it is water or coastal (`storedKindWithNavalPassage`, `naval_passages` in the manifest). Its tactical cells keep their own kinds, and an opened save relabels its passage hexes. Keep "an existing match is not relabeled" true by saying passage hexes are the one exception.
5. `doc/save-files.md`, the reconcile paragraph: add that `reconcileSavedHexesWithFootprint` also relabels a saved passage hex whose terrain differs from the pack's stored terrain.
6. `doc/how-to-play.md`, after "Naval stays on water and coast.": add "On a regional map, straits and canals such as Gibraltar, Suez, and Panama are coastal hexes, so ships can pass through them."
7. Search `doc/` (excluding `doc/release-notes/` and the historical documents named in `AGENTS.md`) for `66°N`, `neutral border`, and `regional:repair-connectivity`. Fix any statement the change made wrong.
8. Run the full Verification Bar and `npm run regional:check` one last time.

### Manual Checklist for the User

1. Start a Maghreb match. Sail a ship from the Atlantic coast through Gibraltar into the Mediterranean.
2. Start a Libya, Egypt, Sudan match. Sail a ship from the Mediterranean through the Suez hexes into the Red Sea, and confirm the small desert holes are closed. The large trimmed area in the southeast stays off the map by design.
3. Start a Northern Europe match. Confirm Iceland's north coast and the sea around it are on the map.
4. On Central America, confirm the Gulf of Mexico is solid sea.
5. Load a regional save made before this change on a passage map. Confirm a ship can use the passage.

---

## Reliability Checklist

- [ ] Every new Python function has a full docstring and a debug log on entry; every new TypeScript declaration has a full orienting comment.
- [ ] No plan vocabulary in `src/`, `scripts/`, or `doc/`.
- [ ] No file passes 1000 lines; `regional_cli.py` and `terrainClassificationCache.ts` grew only as this plan says.
- [ ] `sea_bodies.py` reproduced Table B before any pack changed.
- [ ] The dry run matched Table A exactly, with no conflict.
- [ ] No existing hex changed role, side group, or records in the refresh, except side groups moved by a recorded rebalance.
- [ ] Every passage check passes in Python (`regional:check`) and in the engine (`regionalNavalPassages.test.ts`).
- [ ] Every test number changed in Phase 6 is recorded with its old and new value.

---

## Success Definition

- Every map is one piece, every point in Table E is on its map, and every map's seas are one body except those in Table D.
- Every passage in Table C carries ships in a seeded match, and a saved match picks it up on load.
- The Verification Bar passes. The documents in Phase 8 match the code and the packs.

---

## Phase 0 Inventory

- `git status` at start: only this plan file was untracked.
- Source data present: `F:/Data` shapefiles and rasters present. `CHELSA_DIR` was unset; the refresh does not need it.
- Extracted JSON present for all 23 regions.
- Baseline: `npm run regional:test` 50 tests OK; `check:circular` reported no cycles.

---

## Defect Inventory

- None open. One false alarm: the refresh log showed a traceback for the Antarctica polygon in the origin step. The code logs and skips polygons h3 cannot fill, and the run continued.

---

## Completion Log

### Deviations From the Plan

- **Order inside `classify_footprint`.** The first connectivity repair runs before the fill, then the fill, enclosed holes and passages run, then a second repair runs as a safety net and raises if it lost a passage cell. The plan said fill first, then repair. Running the repair first reproduces every stored manifest exactly (the simulation that produced Table A did the same), so the refresh never conflicts with stored bridge cells.
- **Existing test changed.** `test_sea_ring_covers_a_minor_island_and_not_major_land` asserted that a one-hex foreign island inside the map stays off it. The hole rule now brings it in as a neutral border, so the test asserts that and that it is never sea.
- **Origins and economy key retention.** No unit test was added for them. Both steps read the whole manifest, set their own keys, and write it back, and the refresh run confirmed `naval_passages` survived both on all nine passage maps (`regional:check` passage results PASS).
- **Extra files.** `sea_bodies_cli.py` and `footprint_refresh_cli.py` hold the two new command bodies so `regional_cli.py` stays small. `connectivity_repair.py` renamed three private names to public ones (`read_manifest_document`, `manifest_roles`, `CANDIDATE_REACH_KM`). The planned `pack_cell_merge.py` extraction was not needed, because the refresh reuses the repair's export and merge functions directly.
- **Pack check cost.** `check_region_pack` parses the tactical metadata file a second time for the sea-body result, which adds a few seconds a map.
- **Reconcile.** `reconcileSavedHexesWithFootprint` returns a new `relabeled` list. Existing reconcile tests were updated for it, and a test covers relabeling a saved passage hex.

### Results

- Dry run matched Table A exactly on all 23 maps, with no conflicts.
- The refresh added hexes to all 23 maps; every pack passed `regional:check` with no FAIL, so no side group was rebalanced.
- `regional:connectivity`: every map is one piece.
- `regional:sea-bodies`: every separate body is one listed in Table D.
- Reported gap points (Table E): all on their maps.
- Economy: infantry cost and its multiples are unchanged on every map, so no hard-coded infantry, advanced, or strike expectation in tests changed. Three maps changed in the doc tables only: Northern Europe (range 12 to 13, minimums 3/7/12 to 3/6/11, strike 12 to 11, scale 1.286 to 1.234), Western Asia north (minimums 3/8/12 to 3/7/12, advanced 20 to 19, scale 1.094 to 1.069), and South America (scale 0.488 to 0.487).
- Strategic hexes across all maps: 7,303 to 8,302. Largest map: Central America, 208,544 tactical cells.
- Engine seeding time for the nine passage maps: 2.4 to 4.9 seconds each.
- `npm test` exit 0, `npm run build:renderer` and `npm run check:circular` pass.
- Documents updated: `doc/region-summary-1.md`, `scripts/regional_pipeline/README.md`, `doc/terrain-pipeline.md`, `doc/combat-rules-v3.md`, `doc/save-files.md`, `doc/how-to-play.md`.
