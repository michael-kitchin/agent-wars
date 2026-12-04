"""Measure which seas a regional map holds and whether its naval passages join them.

The game decides whether a ship may enter a strategic hex from the hex's stored terrain.
This module repeats that decision from the pack files so the pipeline can check it without
starting the game. It mirrors ``terrainClassificationCache.ts`` (the most common kind among
the tactical children), ``storedStrategicTerrainKind`` in ``landTraversalStrategic.ts``
(open water next to land is coastal), and ``storedKindWithNavalPassage`` in
``navalPassageTerrain.ts`` (a passage hex is at least coastal). A change to any of those rules
must change this module too.
"""

from __future__ import annotations

import json
import logging
from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Mapping
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final

import h3

from scripts.terrain_pipeline.config import ClassifierThresholds
from scripts.terrain_pipeline.metadata_classifier import classify_metadata_row_without_urban

from .region_paths import REGIONS_ROOT, RegionPaths

if TYPE_CHECKING:
    from .pack_checks import CheckResult

LOGGER = logging.getLogger(__name__)

# Terrain kinds a ship may enter, as in ``isNativeNavalTransitTerrain``.
NAVAL_TRANSIT_KINDS: Final = frozenset({"water", "coastal"})
# Open water with at least this water share is not relabeled coastal (``STRATEGIC_LAND_MAX_WATER_PCT``).
STRATEGIC_LAND_MAX_WATER_PCT: Final = 85.0
# Kind used when a cell has no classifiable row (``DEFAULT_NODATA_FALLBACK_TERRAIN``).
NODATA_FALLBACK_KIND: Final = "water"


def _load_records(path: Path) -> list[dict[str, Any]]:
    """
    Why this exists:
        Read the ``records`` list of one pack JSON file.
    When to use:
        When loading metadata and landmass files.
    What to expect:
        The records. Raises ``FileNotFoundError`` when the file is missing.
    """

    return json.loads(path.read_text(encoding="utf-8"))["records"]


def stored_strategic_kinds(
    strategic_records: Iterable[Mapping[str, Any]],
    tactical_records: Iterable[Mapping[str, Any]],
    landmass_records: Iterable[Mapping[str, Any]],
    strategic_resolution: int,
    passage_cells: Collection[str],
) -> dict[str, str]:
    """
    Why this exists:
        Compute the terrain kind the game stores for each strategic hex.
    When to use:
        When listing sea bodies or checking passages.
    What to expect:
        Strategic cell id to kind. The kind is the most common kind among the tactical children (a tie goes to the name that sorts first),
        or the strategic row's own kind when no child exists. Water next to land with less than ``STRATEGIC_LAND_MAX_WATER_PCT`` water becomes coastal.
        A passage cell that is not water or coastal becomes coastal.
    """

    LOGGER.debug("stored_strategic_kinds passages=%d.", len(passage_cells))
    thresholds = ClassifierThresholds()
    child_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for row in tactical_records:
        parent = h3.cell_to_parent(row["h3_index"], strategic_resolution)
        child_counts[parent][classify_metadata_row_without_urban(row, thresholds)] += 1
    landmass = {row["h3_index"]: row for row in landmass_records}
    kinds: dict[str, str] = {}
    for row in strategic_records:
        cell = row["h3_index"]
        counts = child_counts.get(cell)
        if counts:
            kind = sorted(counts.items(), key=lambda item: (-item[1], item[0]))[0][0]
        else:
            kind = classify_metadata_row_without_urban(row, thresholds) or NODATA_FALLBACK_KIND
        record = landmass.get(cell)
        if (
            kind == "water"
            and record is not None
            and (record["continent_ids"] or record["island_ids"])
            and record["water_pct"] < STRATEGIC_LAND_MAX_WATER_PCT
        ):
            kind = "coastal"
        if cell in passage_cells and kind not in NAVAL_TRANSIT_KINDS:
            kind = "coastal"
        kinds[cell] = kind
    return kinds


def sea_bodies(kinds: Mapping[str, str]) -> list[tuple[str, ...]]:
    """
    Why this exists:
        Group the hexes a ship can enter into connected seas.
    When to use:
        After ``stored_strategic_kinds``.
    What to expect:
        One sorted tuple per body, largest first, ties ordered by first cell id. Neighbors are ring-one.
    """

    LOGGER.debug("sea_bodies cells=%d.", len(kinds))
    remaining = {cell for cell, kind in kinds.items() if kind in NAVAL_TRANSIT_KINDS}
    bodies: list[tuple[str, ...]] = []
    while remaining:
        start = min(remaining)
        remaining.discard(start)
        body = [start]
        stack = [start]
        while stack:
            for neighbor in h3.grid_disk(stack.pop(), 1):
                if neighbor in remaining:
                    remaining.discard(neighbor)
                    body.append(neighbor)
                    stack.append(neighbor)
        bodies.append(tuple(sorted(body)))
    bodies.sort(key=lambda body: (-len(body), body[0]))
    return bodies


def passage_results(manifest_document: Mapping[str, Any], kinds: Mapping[str, str]) -> list["CheckResult"]:
    """
    Why this exists:
        Fail a pack whose naval passage does not join the seas at its ends.
    When to use:
        From ``check_region_pack``.
    What to expect:
        One result per manifest passage, or one SKIP when there are none. A passage fails when a hex is off the map,
        an end is not enterable by ships, or the two ends lie in different sea bodies.
    """

    from .pack_checks import CheckResult

    LOGGER.debug("passage_results hexes=%d.", len(manifest_document.get("hexes", [])))
    passages = manifest_document.get("naval_passages") or []
    if not passages:
        return [CheckResult("naval-passages", "SKIP", "no passages")]
    on_map = {entry["h3_index"] for entry in manifest_document["hexes"]}
    body_of = {cell: index for index, body in enumerate(sea_bodies(kinds)) for cell in body}
    results: list[CheckResult] = []
    for passage in passages:
        name = f"passage {passage['id']}"
        hexes = passage["hexes"]
        missing = [cell for cell in hexes if cell not in on_map]
        if missing:
            results.append(CheckResult(name, "FAIL", f"hexes not on the map: {missing}"))
        elif kinds.get(hexes[0]) not in NAVAL_TRANSIT_KINDS or kinds.get(hexes[-1]) not in NAVAL_TRANSIT_KINDS:
            results.append(CheckResult(name, "FAIL", "an end hex is not water or coastal"))
        elif body_of[hexes[0]] != body_of[hexes[-1]]:
            results.append(CheckResult(name, "FAIL", "the ends lie in different seas"))
        else:
            results.append(CheckResult(name, "PASS", f"{len(hexes)} hexes join one sea"))
    return results


def region_kinds(region_id: str, root: Path = REGIONS_ROOT) -> tuple[dict[str, Any], dict[str, str]]:
    """
    Why this exists:
        Load a stored pack's manifest and compute its stored hex kinds.
    When to use:
        For the sea-bodies command and the pack check.
    What to expect:
        The manifest document and the kinds. Raises ``FileNotFoundError`` when a pack file is missing.
    """

    LOGGER.debug("region_kinds region=%s root=%s.", region_id, root)
    paths = RegionPaths.for_region(region_id, root)
    document = json.loads(paths.manifest.read_text(encoding="utf-8"))
    passage_cells = {cell for passage in document.get("naval_passages") or [] for cell in passage["hexes"]}
    kinds = stored_strategic_kinds(
        _load_records(paths.metadata_s),
        _load_records(paths.metadata_t),
        _load_records(paths.landmass_s),
        int(document["res_s"]),
        passage_cells,
    )
    return document, kinds


def region_sea_bodies(region_id: str, root: Path = REGIONS_ROOT) -> list[tuple[str, ...]]:
    """
    Why this exists:
        List a stored pack's seas for the command line and for tests.
    When to use:
        After a pack is extracted.
    What to expect:
        The bodies of the hexes on the manifest only, largest first.
    """

    LOGGER.debug("region_sea_bodies region=%s.", region_id)
    document, kinds = region_kinds(region_id, root)
    on_map = {entry["h3_index"] for entry in document["hexes"]}
    return sea_bodies({cell: kind for cell, kind in kinds.items() if cell in on_map})
