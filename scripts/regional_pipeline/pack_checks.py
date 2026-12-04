"""Check a regional pack against its manifest."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from scripts.naming_pipeline.naming_json_writers import SCHEMA_VERSION as NAMING_SCHEMA_VERSION
from scripts.terrain_pipeline.metadata_models import TERRAIN_HEX_METADATA_SCHEMA_VERSION

from .economy_assignment import measure_region_economy
from .footprint_connectivity import isolated_cells
from .region_manifest import (
    ECONOMY_MANIFEST_SCHEMA_VERSION,
    SIDE_GROUP_MANIFEST_SCHEMA_VERSION,
    RegionManifest,
    read_manifest,
)
from .sea_bodies import passage_results, region_kinds, sea_bodies
from .regional_economy import balance_to_json, economy_to_json
from .region_paths import REGIONS_ROOT, RegionPaths

LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class CheckResult:
    """
    Why this exists:
        Report one pack check without stopping the rest of the checks.
    When to use:
        The check command, which prints every result and exits 1 when any status is FAIL.
    What to expect:
        ``SKIP`` means the file is absent. ``WARN`` does not fail the command.
    """

    # File or check name.
    file: str
    # PASS, FAIL, WARN, or SKIP.
    status: str
    # Short explanation.
    detail: str


def _load(path: Path) -> dict[str, Any] | None:
    """
    Why this exists:
        Read one JSON file when it exists.
    When to use:
        At the start of a file check.
    What to expect:
        None when the file is missing. Raises ``json.JSONDecodeError`` when the file is not JSON.
    """

    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _metadata_results(
    path: Path,
    *,
    resolution: int,
    expected_cells: set[str],
    require_urban: bool,
) -> list[CheckResult]:
    """
    Why this exists:
        Check one metadata file against the manifest cell set.
    When to use:
        For strategic and tactical metadata.
    What to expect:
        SKIP when the file is missing. FAIL when the schema, resolution, or cell set disagrees.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    records = document.get("records", [])
    problems: list[str] = []
    if document.get("schema_version") != TERRAIN_HEX_METADATA_SCHEMA_VERSION:
        problems.append(f"schema_version {document.get('schema_version')}")
    if document.get("resolution") != resolution:
        problems.append(f"resolution {document.get('resolution')}")
    if document.get("record_count") != len(records):
        problems.append("record_count does not match records")
    found = {str(row.get("h3_index")) for row in records}
    if found != expected_cells:
        problems.append(f"cell set {len(found)} vs {len(expected_cells)}")
    if require_urban and any("urban_by_scalerank" not in row for row in records):
        problems.append("a record is missing urban_by_scalerank")
    if problems:
        return [CheckResult(path.name, "FAIL", "; ".join(problems))]
    return [CheckResult(path.name, "PASS", f"{len(records)} records")]


def _sanity(manifest: RegionManifest, strategic: dict[str, Any] | None) -> list[CheckResult]:
    """
    Why this exists:
        Flag sea and land hexes whose water flag disagrees with the footprint role.
    When to use:
        After the strategic metadata file has been loaded.
    What to expect:
        WARN when fewer than 80 percent of sea hexes touch water, or fewer than 95 percent of land hexes are not all water.
        SKIP when strategic metadata is missing.
    """

    if strategic is None:
        return [CheckResult("metadata-sanity", "SKIP", "strategic metadata missing")]
    by_cell = {str(row["h3_index"]): row for row in strategic.get("records", [])}
    sea = [cell for cell, role in manifest.footprint.roles.items() if role.value == "sea"]
    land = [cell for cell, role in manifest.footprint.roles.items() if role.value == "land"]
    sea_ok = sum(
        1
        for cell in sea
        if by_cell.get(cell, {}).get("all_water") is True or by_cell.get(cell, {}).get("intersects_water") is True
    )
    land_ok = sum(1 for cell in land if by_cell.get(cell, {}).get("all_water") is False)
    sea_ratio = 1.0 if not sea else sea_ok / len(sea)
    land_ratio = 1.0 if not land else land_ok / len(land)
    if sea_ratio < 0.80 or land_ratio < 0.95:
        return [CheckResult(
            "metadata-sanity",
            "WARN",
            f"sea touches water {sea_ratio:.0%}, land not all_water {land_ratio:.0%}",
        )]
    return [CheckResult("metadata-sanity", "PASS", f"sea touches water {sea_ratio:.0%}, land {land_ratio:.0%}")]


def check_region_pack(region_id: str, root: Path = REGIONS_ROOT) -> list[CheckResult]:
    """
    Why this exists:
        Decide whether one regional folder matches its manifest.
    When to use:
        The check command. Missing files are SKIP so a partial pack can be checked.
    What to expect:
        One or more results. A missing manifest is a single FAIL.
    """

    LOGGER.debug("check_region_pack region=%s root=%s.", region_id, root)
    paths = RegionPaths.for_region(region_id, root)
    if not paths.manifest.is_file():
        return [CheckResult(paths.manifest.name, "FAIL", "manifest missing")]
    try:
        manifest = read_manifest(paths.manifest)
    except Exception as exc:
        LOGGER.error("Manifest check failed for %s.", region_id, exc_info=True)
        return [CheckResult(paths.manifest.name, "FAIL", str(exc))]
    results = [CheckResult(paths.manifest.name, "PASS", manifest.region_id)]
    results.append(_connectivity_result(manifest))
    strategic_cells = set(manifest.footprint.strategic_cells())
    tactical_cells = set(manifest.footprint.tactical_cells())
    strategic = _load(paths.metadata_s)
    results.extend(_metadata_results(
        paths.metadata_s,
        resolution=manifest.footprint.strategic_resolution,
        expected_cells=strategic_cells,
        require_urban=False,
    ))
    results.extend(_metadata_results(
        paths.metadata_t,
        resolution=manifest.footprint.tactical_resolution,
        expected_cells=tactical_cells,
        require_urban=True,
    ))
    results.extend(_sanity(manifest, strategic))
    results.extend(_naming_results(
        paths.naming_s,
        resolution=manifest.footprint.strategic_resolution,
        expected_cells=strategic_cells,
        expect_cities=False,
    ))
    results.extend(_naming_results(
        paths.naming_t,
        resolution=manifest.footprint.tactical_resolution,
        expected_cells=tactical_cells,
        expect_cities=True,
    ))
    results.extend(_landmass_results(paths.landmass_s, manifest))
    results.extend(_weather_results(paths.weather_s, strategic_cells))
    results.extend(_sides_results(paths.road_rail_sides_t, manifest, tactical_cells))
    results.extend(_vector_results(paths.road_rail_vectors_t))
    results.extend(_side_group_results(paths))
    results.extend(_economy_results(paths, region_id, root))
    results.extend(_sea_results(region_id, root))
    return results


def _sea_results(region_id: str, root: Path) -> list[CheckResult]:
    """
    Why this exists:
        Report a pack's seas and check each naval passage joins its two seas.
    When to use:
        From ``check_region_pack``, last, because it parses the large tactical file again.
    What to expect:
        A ``sea-bodies`` PASS listing body sizes, then one result per passage. A missing file is a single SKIP.
    """

    try:
        document, kinds = region_kinds(region_id, root)
    except FileNotFoundError as exc:
        return [CheckResult("sea-bodies", "SKIP", f"file missing: {exc.filename}")]
    on_map = {entry["h3_index"] for entry in document["hexes"]}
    bodies = sea_bodies({cell: kind for cell, kind in kinds.items() if cell in on_map})
    sizes = "/".join(str(len(body)) for body in bodies)
    return [CheckResult("sea-bodies", "PASS", sizes), *passage_results(document, kinds)]


def _naming_results(
    path: Path,
    *,
    resolution: int,
    expected_cells: set[str],
    expect_cities: bool,
) -> list[CheckResult]:
    """
    Why this exists:
        Check a naming file's schema, resolution, and whether city rows belong at that level.
    When to use:
        From ``check_region_pack``.
    What to expect:
        SKIP when the file is missing. FAIL when the schema or city key disagrees.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    records = document.get("records", [])
    problems: list[str] = []
    if document.get("schema_version") != NAMING_SCHEMA_VERSION:
        problems.append(f"schema_version {document.get('schema_version')}")
    if document.get("resolution") != resolution:
        problems.append(f"resolution {document.get('resolution')}")
    if document.get("record_count") != len(records):
        problems.append("record_count does not match records")
    found = {str(row.get("h3_index")) for row in records}
    if found != expected_cells:
        problems.append(f"cell set {len(found)} vs {len(expected_cells)}")
    for row in records:
        has_cities = "cities" in row
        if has_cities != expect_cities:
            problems.append("city key does not match the naming level")
            break
    if problems:
        return [CheckResult(path.name, "FAIL", "; ".join(problems))]
    return [CheckResult(path.name, "PASS", f"{len(records)} records")]


def _landmass_results(path: Path, manifest: RegionManifest) -> list[CheckResult]:
    """
    Why this exists:
        Check that landmass rows cover the strategic cells and use a percentage.
    When to use:
        From ``check_region_pack``.
    What to expect:
        SKIP when the file is missing. FAIL when the resolution, cell set, or a water percent is out of range.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    records = document.get("records", [])
    found = {str(row.get("h3_index")) for row in records}
    expected = set(manifest.footprint.strategic_cells())
    problems: list[str] = []
    if document.get("resolution") != manifest.footprint.strategic_resolution:
        problems.append(f"resolution {document.get('resolution')}")
    if found != expected:
        problems.append(f"cell set {len(found)} vs {len(expected)}")
    if any(not 0 <= float(row.get("water_pct", -1)) <= 100 for row in records):
        problems.append("water_pct outside 0..100")
    if problems:
        return [CheckResult(path.name, "FAIL", "; ".join(problems))]
    sea = [cell for cell, role in manifest.footprint.roles.items() if role.value == "sea"]
    by_cell = {str(row.get("h3_index")): row for row in records}
    watery = sum(1 for cell in sea if float(by_cell.get(cell, {}).get("water_pct", 0)) >= 85)
    sea_ratio = 1.0 if not sea else watery / len(sea)
    results = [CheckResult(path.name, "PASS", f"{len(records)} records")]
    if sea_ratio < 0.80:
        results.append(CheckResult("landmass-sea", "WARN", f"{sea_ratio:.0%} of sea hexes have water_pct >= 85"))
    return results


def _weather_results(path: Path, strategic_cells: set[str]) -> list[CheckResult]:
    """
    Why this exists:
        Check that every strategic cell has twelve weather months.
    When to use:
        From ``check_region_pack``.
    What to expect:
        SKIP when the file is missing. WARN when sea hexes are not mostly water in the landmass sense is handled separately.
        FAIL when the cell set or month count disagrees.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    records = document.get("records", [])
    found = {str(row.get("h3Index")) for row in records}
    problems: list[str] = []
    if found != strategic_cells:
        problems.append(f"cell set {len(found)} vs {len(strategic_cells)}")
    if any(len(row.get("months", [])) != 12 for row in records):
        problems.append("a record does not have 12 months")
    detail = "; ".join(problems) or f"{len(records)} records"
    return [CheckResult(path.name, "FAIL" if problems else "PASS", detail)]


def _sides_results(path: Path, manifest: RegionManifest, tactical_cells: set[str]) -> list[CheckResult]:
    """
    Why this exists:
        Check that side masks use the tactical resolution and the road scalerank ceiling.
    When to use:
        From ``check_region_pack``.
    What to expect:
        SKIP when missing. WARN when the file has zero records. FAIL when a cell or the scalerank ceiling disagrees.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    records = document.get("records", [])
    problems: list[str] = []
    if document.get("resolution") != manifest.footprint.tactical_resolution:
        problems.append(f"resolution {document.get('resolution')}")
    if any(str(row.get("h3_index")) not in tactical_cells for row in records):
        problems.append("a cell is outside the tactical set")
    road_max = document.get("route_scalerank_filter", {}).get("max")
    if road_max != manifest.policy.road_max:
        problems.append(f"road max {road_max}")
    if problems:
        return [CheckResult(path.name, "FAIL", "; ".join(problems))]
    if document.get("record_count", 0) == 0:
        return [CheckResult(path.name, "WARN", "zero records")]
    return [CheckResult(path.name, "PASS", f"{len(records)} records")]


def _vector_results(path: Path) -> list[CheckResult]:
    """
    Why this exists:
        Check that display vectors contain road or rail rows.
    When to use:
        From ``check_region_pack``.
    What to expect:
        SKIP when missing. FAIL when a row kind is neither road nor rail or the row list is empty.
    """

    document = _load(path)
    if document is None:
        return [CheckResult(path.name, "SKIP", "file missing")]
    rows = document.get("rows", [])
    if not rows:
        return [CheckResult(path.name, "FAIL", "rows empty")]
    if any(row.get("kind") not in {"road", "rail"} for row in rows):
        return [CheckResult(path.name, "FAIL", "a row kind is not road or rail")]
    return [CheckResult(path.name, "PASS", f"{len(rows)} rows")]


def _side_group_results(paths: RegionPaths) -> list[CheckResult]:
    """
    Why this exists:
        Require side groups to partition land hexes after origins have been written.
    When to use:
        From ``check_region_pack``.
    What to expect:
        FAIL when the manifest is not schema 1.1.0 or 1.2.0, a group has no land hex, or the origin file is missing.
        Does not read tactical metadata.
    """

    LOGGER.debug("_side_group_results path=%s.", paths.manifest)
    document = json.loads(paths.manifest.read_text(encoding="utf-8"))
    accepted = {SIDE_GROUP_MANIFEST_SCHEMA_VERSION, ECONOMY_MANIFEST_SCHEMA_VERSION}
    if document.get("schema_version") not in accepted:
        return [CheckResult(paths.manifest.name, "FAIL", "schema_version is not 1.1.0 or 1.2.0")]
    groups = document.get("side_groups") or []
    if not groups:
        return [CheckResult(paths.manifest.name, "FAIL", "side_groups missing")]
    counts: dict[str, int] = {str(group["id"]): 0 for group in groups}
    land = 0
    for entry in document.get("hexes", []):
        if entry.get("role") != "land":
            if entry.get("side_group_id"):
                return [CheckResult(paths.manifest.name, "FAIL", f"{entry.get('h3_index')} is not land but has a group")]
            continue
        land += 1
        group_id = entry.get("side_group_id")
        if group_id not in counts:
            return [CheckResult(paths.manifest.name, "FAIL", f"{entry.get('h3_index')} has no known side group")]
        counts[str(group_id)] += 1
    empty = [group_id for group_id, count in counts.items() if count == 0]
    if empty:
        return [CheckResult(paths.manifest.name, "FAIL", f"empty groups: {', '.join(empty)}")]
    if sum(counts.values()) != land:
        return [CheckResult(paths.manifest.name, "FAIL", "groups do not sum to land hexes")]
    if not paths.origin_units_t.is_file():
        return [CheckResult(paths.origin_units_t.name, "FAIL", "file missing")]
    origin = json.loads(paths.origin_units_t.read_text(encoding="utf-8"))
    if origin.get("region_id") != document.get("region_id") or not origin.get("records"):
        return [CheckResult(paths.origin_units_t.name, "FAIL", "origin records missing")]
    return [CheckResult("side-groups", "PASS", f"{len(groups)} groups, {land} land hexes")]


def _economy_results(paths: RegionPaths, region_id: str, root: Path) -> list[CheckResult]:
    """
    Why this exists:
        Require the stored economy and side-group balance to match a fresh measurement.
    When to use:
        From ``check_region_pack``, after the side-group check.
    What to expect:
        One result. The first failure stops the rest of these checks.
    Exceptions:
        ``ValueError`` from the measurement becomes one FAIL. Other exceptions propagate.
    """

    LOGGER.debug("_economy_results region=%s root=%s.", region_id, root)
    document = json.loads(paths.manifest.read_text(encoding="utf-8"))
    if document.get("schema_version") != ECONOMY_MANIFEST_SCHEMA_VERSION or "economy" not in document:
        return [CheckResult("economy", "FAIL", "economy missing; run npm run regional:economy")]
    try:
        economy, balance, _measured = measure_region_economy(region_id, root)
    except ValueError as exc:
        LOGGER.error("Economy check failed for %s.", region_id, exc_info=True)
        return [CheckResult("economy", "FAIL", str(exc))]
    policy = document.get("scalerank_policy")
    overlay_max = int(policy["urban_overlay_max"]) if isinstance(policy, dict) else 0
    if document.get("economy") != economy_to_json(economy, overlay_max):
        return [CheckResult("economy", "FAIL", "economy is stale; run npm run regional:economy")]
    if document.get("side_group_balance") != balance_to_json(balance, 0.25):
        return [CheckResult("economy", "FAIL", "side_group_balance is stale; run npm run regional:economy")]
    if not balance.within_tolerance:
        failing = ", ".join(
            f"{group.group_id} {group.share * 100:.1f}% ({group.ratio_to_fair_share:.2f}x)"
            for group in balance.groups
            if not group.within_tolerance
        )
        return [CheckResult("economy", "FAIL", f"side groups out of balance: {failing}")]
    return [CheckResult("economy", "PASS", "economy and side-group balance current")]


def _connectivity_result(manifest: RegionManifest) -> CheckResult:
    """
    Why this exists:
        A footprint split into pieces leaves hexes that no unit can enter or leave.
    When to use:
        From ``check_region_pack``, right after the manifest is read.
    What to expect:
        PASS when the strategic cells form one piece. FAIL names the size of each cut-off piece and the repair command.
    """

    pieces = isolated_cells(manifest.footprint.roles)
    if not pieces:
        return CheckResult("connectivity", "PASS", "one piece")
    sizes = "/".join(str(len(piece)) for piece in pieces)
    return CheckResult(
        "connectivity",
        "FAIL",
        f"cut-off pieces of {sizes} hexes; run npm run regional:repair-connectivity",
    )
