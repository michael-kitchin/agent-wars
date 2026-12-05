# Terrain pipeline (runtime)

How generated Earth hex data reaches the Electron app. **How to regenerate the files** (Python, PostGIS, EarthEnv, Natural Earth shapefiles, credentials) is documented in [`scripts/terrain_pipeline/README.md`](../scripts/terrain_pipeline/README.md). Do not copy that runbook here. EarthEnv consensus land cover is CC BY-NC 4.0, and CHELSA V2.1 is CC0 1.0. The EarthEnv term prevents commercial use of the application as distributed. Credits are in [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md) at the repository root.

The engine under `src/` wins if this file drifts.

## What the game loads

Build/start extracts a pack into `data/generated/` (`npm run generated:extract`). Startup fails fast if required metadata is missing or invalid (including empty res-4 metadata). Packaged builds include those JSON files.

Typical runtime inputs (names may grow; the extract/assert scripts are the checklist):

- Res-1 base terrain and res-4 exceptions / kind maps
- Per-hex feature metadata (urban, airport, seaport counts and flags)
- Road/rail side masks and optional vector overlays
- Landmass connectivity used by strategic land pathfinding
- Hex naming data (`terrain_res1_naming.json` and `terrain_res4_naming.json`) for hex tooltips and unit origins
- Res-1 monthly weather (`terrain_res1_weather.json`) for the optional weather bonus

## Hex naming data

The naming files list the countries, states, cities, and water bodies that overlap each res-1 and res-4 hex, taken from Natural Earth. Naming schema `1.2.0` adds `country_code` to every country, state, and city row: an uppercase ISO 3166-1 alpha-2 code, or `null` when Natural Earth has none (disputed and special areas such as Somaliland). The loader rejects any other value. Country codes come from `ISO_A2_EH`, falling back to `ISO_A2`, and resolve through `ADM0_A3` so states and cities use the same code as their country. Water names that Natural Earth spells in all capitals (`INDIAN OCEAN`) are converted to title case, so they match the other water names.

Regenerate with `python -m scripts.naming_pipeline.generate_hex_naming run`, then `npm run generated:zip`. Only the `.json.zip` files are tracked. The runbook is [scripts/naming_pipeline/README.md](../scripts/naming_pipeline/README.md).

The main process uses the codes for the flags in hex tooltips and for each new unit's country of origin. National flag images are vendored in `static/flags/`. A global unit shows that national flag. A regional unit shows the subdivision SVG when the origin area's `iso_3166_2` has a file under `static/flags/subdivisions/`, and otherwise the national flag for the area's country code. The per-file list is [`static/flags/subdivisions/ATTRIBUTION.md`](../static/flags/subdivisions/ATTRIBUTION.md). The MIT license for those SVGs is `static/flags/subdivisions/LICENSE`. National flags are described in [`static/flags/README.md`](../static/flags/README.md). Leaflet, the flag licenses, and the data credits are collected in [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md) at the repository root.

A birth cell's country is its largest city (population, then lower scalerank, then name). With no city that names a country, it is the country row with the most states in the cell, then lower scalerank, then name. With no country row, it is the country of the most prominent state. The stored name is the canonical country name for that ISO code, chosen by `buildCanonicalCountryNameByCode`: the name on the most strategic country rows for the code, with `compareCodeUnits` breaking a tie. A cell with none of those rows has no country.

Tactical city dots use the city rows in the tactical naming file. A place is drawn when its Natural Earth scalerank is at or below the loaded map's ceiling: 6 on the global map, 7 on a region whose tactical resolution is 5, and 8 when that resolution is 6. Several places in one cell keep the lowest scalerank, and places that share it are joined with " / ". Hex tooltip names come from the naming caption, which does not use that ceiling.

Main-process classification (`terrainClassificationCache.ts` and related) turns that cache into hex kinds, infrastructure counts, and overlay records. SQLite is seeded from the cache; res-4 feature overrides (rubble after strikes, destroyed ports) live in the match DB and overlay the pack.

## Weather

`terrain_res1_weather.json` holds twelve months for every res-1 hex. January is month 0. Each month stores the weather the player sees (`mild`, `rain`, `snow`, or `heat`) and whether that month counts as heat for acclimation. A hot wet month is stored as rain that still counts as heat.

The file is CHELSA V2.1 1981-2010 temperature and precipitation, reduced to the mean of a 10-arc-minute box around each hex centroid, land and water. Classification uses the thresholds in `weatherBonusRules.ts`: snow at or below 0°C, otherwise rain at or above 120 mm, otherwise heat at or above 23°C, otherwise mild. A centroid the raster does not cover copies the nearest sampled hex in that pack: two resolution-1 steps for the global pack, and the manifest's `weather_water_land_steps` for a region (5 at resolution 2, 14 at resolution 3). Beyond that radius the year is mild. A hex the pack does not list is mild. Startup fails if the pack is missing or empty, the same way it fails for the other terrain files.

How to regenerate the pack is in [scripts/weather_pipeline/README.md](../scripts/weather_pipeline/README.md). Only the `.json.zip` is tracked. The rules that turn those months into tags and penalties are in [combat rules §4.9](combat-rules-v3.md). The renderer never reads the pack. Main stamps the weather of the match date's month, and each unit's tags, onto the snapshot. A global turn is one month. A regional turn is one week, so that month stays until the date enters the next one. A battle keeps the enclosing hex's weather for every beat.

## Hillshade

The picture under the hexes is the hillshade in `data/generated/basemap/`. It ships with the game. `scripts/basemap_pipeline/` builds it from GMTED2010 elevation and Natural Earth water. The regeneration runbook stays in [scripts/basemap_pipeline/README.md](../scripts/basemap_pipeline/README.md). Its Python tests are `npm run basemap:test`.

The global pack is `data/generated/basemap/global/`. Each regional pack is `data/generated/basemap/regions/<region_id>/`. A pack holds `basemap_pack.json.zip` (schema 1, member `basemap_pack.json`), `indexes.json.zip`, `land.webp`, `water.webp`, and one zip for each partition that stores shaded tiles. A partition with only flat tiles has no zip. A partition with no flat or shaded tile is left out of the index, and a tile the index does not name is water.

The renderer requests `agentwars-basemap://tiles/{gameMapId}/{z}/{x}/{y}.webp` from `src/renderer/map/basemapLayer.ts`. `resolveBasemapTile` serves that URL. The host is `tiles` and the path is `/{mapId}/{z}/{x}/{y}.webp`. A raw URL that contains `..`, a backslash, or `%` is rejected before it is parsed. Y is XYZ. Zooms 0–7 are read from the global pack. Zooms 8 and 9 are read from that region's pack. When the global pack is present, the global map at those zooms, and a region whose pack is absent, answer with that pack's `water.webp`. Any other zoom is a 404. An unknown map id is a 404. Known ids are `global` and each region directory that contains `basemap_pack.json.zip` (`knownBasemapMapIds`).

`game:basemapNativeZoom` returns `{ nativeZoom: 9 }` only when that region's `basemap_pack.json.zip` exists, and `{ nativeZoom: 7 }` otherwise, including an unknown id. The tile layer uses `minZoom` 0 and `maxZoom` 16. Past the native zoom the same tiles are stretched. The water color and the land recolor are specified in [ux/map-surface.md](ux/map-surface.md) and [ux/terrain-legend.md](ux/terrain-legend.md).

Coastlines, the coast edge mask, borders, and place names are `data/generated/basemap/vectors/<name>.json.zip`. The four names are `coastlines`, `coast_edge_mask`, `admin_borders`, and `map_labels`. The place-name document lists continents, countries, states, oceans, major water, and minor water. The labels build reads `ne_10m_geography_marine_polys.shp` and `ne_10m_lakes.shp` as well as the land shapefiles, and `build_label_document` lives in `scripts/basemap_pipeline/label_document.py`. Straits and channels carry `"narrow": true` and have one anchor. Each other feature's first anchor is its primary point, followed by interior points for the pieces of that feature.

An ocean is a marine polygon whose class is `ocean`. Seas, gulfs, bays, straits, and channels are kept (`MARINE_LABEL_CLASSES`). Sounds, fjords, lagoons, inlets, reefs, rivers, and generic records are not. A marine name is `name_en`, then `name`. A lake name is `name`, then `name_en`. Major water is a non-ocean marine body whose `scalerank` is at most `MAJOR_MARINE_MAX_SCALERANK` (2), or a lake whose `scalerank` is at most `MAJOR_LAKE_MAX_SCALERANK` (1). A marine body with no `scalerank` is treated as 0. A lake with no `scalerank`, or a `scalerank` above `LAKE_LABEL_MAX_SCALERANK` (6), is left out. Everything else kept is minor water.

The border document's groups are `country`, `country_disputed`, `state`, and `state_disputed` (`ADMIN_BORDER_GROUP_IDS` in `src/shared/vectorPackTypes.ts`). A `featurecla` containing "disputed" or "indefinite" is stored in that level's disputed group. A missing `featurecla` stays with the normal lines.

Each zip holds one member, `<name>.json`, schema `1.0.0`, and `kind` equal to that name. `readBasemapVectorText` in `src/main/basemap/basemapVectorRead.ts` reads a member through `unzipMember` (`src/main/zipMemberRead.ts`), which refuses a member name that contains `..` or a backslash, or starts with `/`. The renderer asks for it on `game:basemapVectorDocument` and does not read the files. A missing or unreadable zip returns null, and the app still starts.

A shaded tile's partition unpacks under `<userData>/generated-basemap/<id>/<partition-key>/` and writes `partition.ready` with the zip's sha256. Indexes unpack to `<userData>/generated-basemap/<id>/indexes/` with `indexes.ready`. The unpack runs in a worker thread (`basemapUnpackWorker.ts`), one job at a time, queued by `runPartitionWrite` in `src/main/basemap/basemapUnpackQueue.ts`. A job a tile is waiting on (priority `now`) goes ahead of queued warm-up jobs (priority `background`), and a repeated request for the same folder and hash shares one job. The file writer is `writePartitionFromZip` in `src/main/basemap/basemapPartitionWrite.ts`. It imports only `fs`, `path`, and `fflate`, because a packaged app runs the worker from `app.asar.unpacked` (`BASEMAP_WORKER_ASAR_UNPACK` in `scripts/electronBuilderBaseConfig.cjs`). If the worker cannot start, the same writer runs on the main thread, one job at a time. `unpackBasemapPartition` and `unpackBasemapIndexes` in `basemapPartitionExtract.ts` take one object and remember which folders this process has already seen current.

A pack is unpacked before any tile asks for it. `startBasemapWarmup` in `src/main/basemap/basemapWarmup.ts` unpacks the global pack at launch, and a regional pack when `game:basemapNativeZoom` answers 9 for it, once per pack per run, one partition at a time at priority `background`. `enterTacticalMapView` calls `game:basemapPrefetch`, which unpacks at priority `now`, and does not wait for it. Prefetch yields between partitions. Creating the window does not wait for an unpack.

Tile requests read the pack once. `src/main/basemap/basemapPackRead.ts` keeps the basemap root, the pack folders, each manifest, and each partition index (as sets, `readPartitionIndexLookup`) for the life of the process, so a regenerated pack needs a restart. A failed read is not kept. Shaded tile bytes are read without blocking the main thread and the most recent 32 MiB stay in memory (`SHADED_TILE_BYTES` in `basemapTileByteCache.ts`).

A packaged app reads the resources copy of `data/generated/basemap/` (`selectBasemapRoot`). The shipping file list is `electron-builder.config.cjs`. `npm test` does not require the packs. `npm run generated:assert-pack-ready` does, including every catalog region, and the post-pack check requires each packaged `basemap_pack.json.zip` to be present and non-empty.

## Resolutions

- **Strategic map:** H3 resolution **1** on the global map. A regional map uses resolution **2** or **3**.
- **Tactical battles:** H3 resolution **4** on the global map, the children of one contested strategic cell. A regional battle uses resolution **5** or **6**.

`strategicH3Resolution()` and `tacticalH3Resolution()` in `src/shared/h3Resolutions.ts` return the active map's values. `GLOBAL_STRATEGIC_H3_RESOLUTION` and `GLOBAL_TACTICAL_H3_RESOLUTION` stay 1 and 4. The tracked global JSON files keep the names `terrain_res1_*` and `terrain_res4_*`.

Parent-child mapping is H3's native hierarchy (three steps, 343 tactical cells under one strategic hex). Terrain kinds on a tactical cell can differ from the parent (coastal, forest, mountain, urban flags, rubble). A row is stored when the cell's kind differs from the parent's stored `terrain_kind`, and for every urban cell. A cell with no row reads as that stored kind.

## What this is not

- Not a live GIS query at play time. Regeneration is an offline `npm run terrain:generate` (metadata CLI, then road/rail sides). High-fidelity road/rail and vector CLIs are separate npm scripts (see root `package.json`).
- Not player-facing save data. Destroyed urban/airports/seaports are match state on top of the generated baseline.
- Not the classification rasters. The match picture is the hillshade in [Hillshade](#hillshade).

## Regional Packs

Regional maps live under `data/generated/regions/<region_id>/`. Each folder holds a manifest plus strategic (`res_s`) and tactical (`res_t`) JSON. Manifest schema 1.2.0 records side groups, origin areas, and the economy. Those economy numbers live in the manifest. The app rejects a manifest older than 1.2.0 and tells you to run `npm run regional:economy`.

Every region keeps at least two rings of sea around member land, including water that the centroid window would otherwise clip, and a non-member island smaller than one strategic hex can sit in that halo. Every map is one connected set of hexes, because units never leave the footprint; `npm run regional:connectivity` and `npm test` check that.

Maps also fill sea and land gaps near their member land and carry named naval passages (straits and canals) that ships can cross, and `npm run regional:sea-bodies` lists each map's seas. The manifest records the fill constants under `footprint.rules` and each passage under `naval_passages`, with an id, a display name, and its hexes in path order. A manifest without `naval_passages` has no passages. The app refuses a pack whose passage entry is malformed or names a hex that is not on the map (`parseNavalPassages` in `src/main/gameMap/regionManifestRead.ts`).

When a pack is installed, its passage hexes are marked on the loaded footprint (`isLoadedNavalPassageHex` in `src/shared/loadedStrategicFootprint.ts`), and a passage hex that is neither water nor coastal is stored as `coastal` (`storedKindWithNavalPassage` in `src/shared/navalPassageTerrain.ts`). New-match seeding, the tactical override rows, and the save reconcile all use that stored kind. `npm run regional:check` fails a pack whose passage does not join the seas at its two ends. `npm run regional:refresh-footprint` adds the cells and passages the current rules call for to the stored packs, without moving or dropping a cell already on a map.

The app loads one pack when a regional match starts. A packaged app ships the zip archives and extracts that one region into the user-data folder the first time it is played. Each JSON member is read through the same `unzipMember` as the basemap packs, so an unsafe member name is refused. That extract is unpacked again when its cached manifest text differs from the zip. The runbook is [scripts/regional_pipeline/README.md](../scripts/regional_pipeline/README.md).

## Related

- Movement, combat, and weather: [combat-rules-v3.md](combat-rules-v3.md) §4.9 and §12
- Regeneration commands: the “Terrain data” section of the root [README.md](../README.md#terrain-data)
- Python tests: `npm run terrain:test`
- Hillshade basemap, loaded by the app: [scripts/basemap_pipeline/README.md](../scripts/basemap_pipeline/README.md)
