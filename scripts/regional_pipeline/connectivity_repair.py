"""Find and repair regional maps whose footprint is split into pieces.

A repair edits the stored manifest instead of classifying the footprint again, so
every cell that was already on the map keeps its role, side group, and records.
Only the bridge cells are exported. The outputs that depend on the whole footprint
are rebuilt, and only that region is re-zipped.
"""

from __future__ import annotations

import json
import logging
import subprocess
import tempfile
from collections.abc import Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, Final

import h3

from scripts.terrain_pipeline.config import build_default_config
from scripts.terrain_pipeline.metadata_io import write_json_document

from .economy_assignment import assign_region_economy
from .footprint import bridge_roles_for
from .footprint_connectivity import ConnectivityRepair, connect_footprint, isolated_cells
from .footprint_inputs import FootprintInputs, build_footprint_candidates
from .origin_assignment import assign_region_origins
from .pack_checks import check_region_pack
from .region_catalog import all_region_ids, region_by_id
from .region_manifest import RegionManifest, read_manifest
from .region_models import HexRole, RegionFootprint
from .region_paths import REGIONS_ROOT, RegionPaths
from .regional_landmass import export_region_landmass
from .regional_metadata import close_shared_metadata_inputs, export_region_metadata, open_shared_metadata_inputs
from .regional_naming import export_region_naming
from .regional_road_rail import export_region_road_rail_sides
from .regional_steps import RunOptions, run_region_steps

LOGGER = logging.getLogger(__name__)

# Candidate reach used when looking for bridge cells. It matches the footprint command's widest sweep.
CANDIDATE_REACH_KM: Final = 800.0
# Node script that archives regional JSON. The repair calls it so zip bytes match the normal zip command.
_ZIP_SCRIPT: Final = Path("scripts/zip-regional-data.cjs")


@dataclass(frozen=True)
class RegionConnectivity:
    """
    Why this exists:
        Report whether one stored manifest is a single piece.
    When to use:
        Returned by ``check_connectivity`` for each region.
    What to expect:
        ``pieces`` lists every cut-off piece as sorted cell ids. Empty means the map is one piece.
    """

    # Catalog id.
    region_id: str
    # Cut-off pieces, largest first. The main piece is not listed.
    pieces: tuple[tuple[str, ...], ...]
    # Number of land cells in the cut-off pieces.
    stranded_land: int


@dataclass(frozen=True)
class RepairOutcome:
    """
    Why this exists:
        Report what one repair changed and whether the rebuilt pack passed its checks.
    When to use:
        Returned by ``repair_region`` and printed by the CLI.
    What to expect:
        ``failures`` lists pack-check failures after the rebuild. Empty means the pack is ready to ship.
    """

    # Catalog id.
    region_id: str
    # Cells added to join pieces, with their roles.
    bridged: tuple[tuple[str, str], ...]
    # Cells removed because their piece held no member land.
    dropped: tuple[str, ...]
    # Cells still cut off after the repair.
    stranded: tuple[str, ...]
    # ``file: detail`` for each FAIL from the pack check.
    failures: tuple[str, ...]


def read_manifest_document(paths: RegionPaths) -> dict[str, Any]:
    """
    Why this exists:
        Load a manifest as the raw document, so keys this module does not edit are kept.
    When to use:
        Before checking or repairing one region.
    What to expect:
        The parsed JSON object.
    Exceptions:
        ``FileNotFoundError`` and ``json.JSONDecodeError`` propagate.
    """

    return json.loads(paths.manifest.read_text(encoding="utf-8"))


def manifest_roles(document: dict[str, Any]) -> dict[str, HexRole]:
    """
    Why this exists:
        Turn the manifest hex list into the role map the connectivity helpers read.
    When to use:
        After ``read_manifest_document``.
    What to expect:
        Cell id to role for every manifest hex.
    """

    return {str(entry["h3_index"]): HexRole(str(entry["role"])) for entry in document["hexes"]}


def check_connectivity(region_ids: Sequence[str], root: Path = REGIONS_ROOT) -> list[RegionConnectivity]:
    """
    Why this exists:
        Find maps where some hexes can never be entered or left. It needs no source data.
    When to use:
        Before a repair, and to confirm a repair worked.
    What to expect:
        One result per region with a manifest. A region without a manifest is logged and skipped.
    """

    LOGGER.debug("check_connectivity regions=%d root=%s.", len(region_ids), root)
    results: list[RegionConnectivity] = []
    for region_id in region_ids:
        paths = RegionPaths.for_region(region_id, root)
        if not paths.manifest.is_file():
            LOGGER.info("No manifest for %s; skipped.", region_id)
            continue
        roles = manifest_roles(read_manifest_document(paths))
        pieces = tuple(tuple(piece) for piece in isolated_cells(roles))
        land = sum(1 for piece in pieces for cell in piece if roles[cell] is HexRole.LAND)
        results.append(RegionConnectivity(region_id=region_id, pieces=pieces, stranded_land=land))
    return results


def _rewrite_hexes(document: dict[str, Any], roles: dict[str, HexRole]) -> None:
    """
    Why this exists:
        Store a repaired role map without losing side groups on cells that were already on the map.
    When to use:
        After ``connect_footprint`` returns, before the manifest is written.
    What to expect:
        ``hexes`` is sorted by cell id. Kept entries keep every field. New entries carry only a cell id and role.
        ``footprint.actual`` matches the new counts.
    """

    previous = {str(entry["h3_index"]): entry for entry in document["hexes"]}
    document["hexes"] = [
        previous.get(cell) or {"h3_index": cell, "role": roles[cell].value}
        for cell in sorted(roles)
    ]
    counts = {role.value: 0 for role in HexRole}
    for role in roles.values():
        counts[role.value] += 1
    document.setdefault("footprint", {})["actual"] = counts


def _zip_region(region_id: str) -> None:
    """
    Why this exists:
        Re-archive one region with the same script the regional zip command uses.
    When to use:
        After a region's JSON has been rebuilt and checked.
    What to expect:
        Fresh ``*.json.zip`` files in that region's folder. Other regions are not touched.
    Exceptions:
        ``subprocess.CalledProcessError`` when the zip script fails.
    """

    LOGGER.info("Zipping %s.", region_id)
    subprocess.run(["node", str(_ZIP_SCRIPT), "--region", region_id], check=True)


def plan_region_repair(region_id: str, inputs: FootprintInputs) -> ConnectivityRepair:
    """
    Why this exists:
        Decide which cells join one split map and which cut-off cells go.
    When to use:
        First, before any file of the region is changed.
    What to expect:
        The repair the stored manifest needs. Nothing is written.
    Exceptions:
        Measurement errors propagate.
    """

    LOGGER.debug("plan_region_repair region=%s.", region_id)
    roles = manifest_roles(read_manifest_document(RegionPaths.for_region(region_id)))
    candidates = build_footprint_candidates(region_by_id(region_id), inputs, CANDIDATE_REACH_KM)
    return connect_footprint(roles, bridge_roles_for(candidates, roles))


def export_added_cells(
    region_id: str,
    repair: ConnectivityRepair,
    data_root: Path,
    scratch_root: Path,
) -> None:
    """
    Why this exists:
        Build terrain, naming, landmass, and road-side records for the bridge cells only.
    When to use:
        After ``plan_region_repair``, when it bridged at least one cell.
    What to expect:
        A partial pack for the bridge cells under ``scratch_root/<region_id>``. Each of those records depends only on its own cell, so it equals what a full export would write.
    Exceptions:
        Export errors propagate. The shared raster inputs are closed either way.
    """

    LOGGER.debug("export_added_cells region=%s bridged=%d.", region_id, len(repair.bridged))
    stored = read_manifest(RegionPaths.for_region(region_id).manifest)
    added = RegionManifest(
        region_id=stored.region_id,
        display_name=stored.display_name,
        policy=stored.policy,
        footprint=RegionFootprint(
            region_id=region_id,
            strategic_resolution=stored.footprint.strategic_resolution,
            tactical_resolution=stored.footprint.tactical_resolution,
            roles={cell: repair.roles[cell] for cell in repair.bridged},
        ),
    )
    paths = RegionPaths.for_region(region_id, scratch_root)
    config = build_default_config()
    config = replace(config, input_rasters=replace(config.input_rasters, root=data_root))
    shared = open_shared_metadata_inputs(config)
    try:
        export_region_metadata(added, paths, shared)
    finally:
        close_shared_metadata_inputs(shared)
    export_region_naming(added, paths, data_root)
    export_region_landmass(added, paths, config)
    export_region_road_rail_sides(added, paths, data_root)


def merge_repaired_files(region_id: str, repair: ConnectivityRepair, scratch_root: Path) -> None:
    """
    Why this exists:
        Put the repaired footprint and the bridge cells' records into the region's pack.
    When to use:
        After ``export_added_cells`` when cells were bridged, or straight after the plan when cells were only dropped.
    What to expect:
        The manifest lists the repaired footprint. Each per-cell file loses the records of dropped cells, and their tactical children, and gains the scratch records, in cell order.
        Records of every other cell are kept as they were.
    Exceptions:
        File and JSON errors propagate.
    """

    LOGGER.debug("merge_repaired_files region=%s.", region_id)
    paths = RegionPaths.for_region(region_id)
    document = read_manifest_document(paths)
    _rewrite_hexes(document, dict(repair.roles))
    write_json_document(paths.manifest, document)
    dropped = set(repair.dropped)
    scratch = RegionPaths.for_region(region_id, scratch_root)
    strategic_resolution = int(document["res_s"])
    for target, addition in _per_cell_files(paths, scratch):
        _merge_records(target, addition if repair.bridged else None, dropped, strategic_resolution)


def _per_cell_files(paths: RegionPaths, scratch: RegionPaths) -> list[tuple[Path, Path]]:
    """
    Why this exists:
        Pair each file whose records are one cell each with its scratch copy.
    When to use:
        From ``merge_repaired_files``.
    What to expect:
        Strategic and tactical metadata, naming, landmass, and road sides. Weather, vectors, and origins are rebuilt for the whole region instead.
    """

    return [
        (paths.metadata_s, scratch.metadata_s),
        (paths.metadata_t, scratch.metadata_t),
        (paths.naming_s, scratch.naming_s),
        (paths.naming_t, scratch.naming_t),
        (paths.landmass_s, scratch.landmass_s),
        (paths.road_rail_sides_t, scratch.road_rail_sides_t),
    ]


def _merge_records(target: Path, addition: Path | None, dropped: set[str], strategic_resolution: int) -> None:
    """
    Why this exists:
        Edit one per-cell file without rebuilding the records that did not change.
    When to use:
        Once per file from ``merge_repaired_files``.
    What to expect:
        Records whose cell, or whose strategic parent, was dropped are removed. Records from ``addition`` replace or join the rest. ``record_count`` is updated. Other envelope keys are kept.
    Exceptions:
        ``FileNotFoundError`` when ``addition`` is named but missing.
    """

    document = json.loads(target.read_text(encoding="utf-8"))
    records = {str(row["h3_index"]): row for row in document["records"]}
    for cell in list(records):
        parent = h3.cell_to_parent(cell, strategic_resolution) if h3.get_resolution(cell) > strategic_resolution else cell
        if parent in dropped:
            del records[cell]
    if addition is not None:
        for row in json.loads(addition.read_text(encoding="utf-8"))["records"]:
            records[str(row["h3_index"])] = row
    document["records"] = [records[cell] for cell in sorted(records)]
    document["record_count"] = len(records)
    write_json_document(target, document)
    LOGGER.info("Merged %s: %d records.", target.name, len(records))


def rebuild_region_wide(region_id: str, data_root: Path) -> None:
    """
    Why this exists:
        Redo the outputs that depend on the whole footprint rather than one cell.
    When to use:
        After ``merge_repaired_files``.
    What to expect:
        Weather (a cell the rasters miss copies a nearby cell), display vectors, side groups and origins, and the economy are written again for the region.
    Exceptions:
        Export errors propagate.
    """

    LOGGER.debug("rebuild_region_wide region=%s.", region_id)
    run_region_steps(
        [region_id],
        RunOptions(steps=("weather", "road-rail-vectors"), data_root=data_root, skip_existing=False, max_tactical_cells=None),
    )
    assign_region_origins(region_id, data_root, force=True)
    assign_region_economy(region_id)


def finish_region_repair(region_id: str, repair: ConnectivityRepair) -> RepairOutcome:
    """
    Why this exists:
        Check a repaired pack and archive it only when nothing fails.
    When to use:
        Last, after ``rebuild_region_wide``.
    What to expect:
        The outcome to print. The region is zipped only when the pack check has no FAIL.
    Exceptions:
        ``subprocess.CalledProcessError`` when zipping fails.
    """

    LOGGER.debug("finish_region_repair region=%s.", region_id)
    failures = tuple(
        f"{result.file}: {result.detail}"
        for result in check_region_pack(region_id)
        if result.status == "FAIL"
    )
    if failures:
        LOGGER.error("Repaired %s still fails its checks; not zipped.", region_id)
    else:
        _zip_region(region_id)
    return RepairOutcome(
        region_id=region_id,
        bridged=tuple((cell, repair.roles[cell].value) for cell in repair.bridged),
        dropped=repair.dropped,
        stranded=repair.stranded,
        failures=failures,
    )


def repair_region(region_id: str, inputs: FootprintInputs, data_root: Path) -> RepairOutcome:
    """
    Why this exists:
        Join one split map, update its pack, and archive it when it passes its checks.
    When to use:
        From the connectivity command with ``--repair``, for a region that ``check_connectivity`` reported.
    What to expect:
        Plans the repair, builds records for the bridge cells in a temporary folder, merges them, rebuilds the whole-footprint outputs, then checks and zips.
        Records of cells that did not change are kept as they were, so a repair takes minutes, not a full regeneration.
    Exceptions:
        Errors from measurement, export, or zipping propagate after they are logged.
    """

    LOGGER.debug("repair_region region=%s data_root=%s.", region_id, data_root)
    try:
        repair = plan_region_repair(region_id, inputs)
        with tempfile.TemporaryDirectory(prefix=f"{region_id}-repair-") as scratch:
            scratch_root = Path(scratch)
            if repair.bridged:
                export_added_cells(region_id, repair, data_root, scratch_root)
            merge_repaired_files(region_id, repair, scratch_root)
        rebuild_region_wide(region_id, data_root)
    except Exception:
        LOGGER.error("Repair failed for %s.", region_id, exc_info=True)
        raise
    return finish_region_repair(region_id, repair)


def selected_region_ids(region_id: str | None) -> list[str]:
    """
    Why this exists:
        Share the ``--region`` or ``--all`` choice between check and repair.
    When to use:
        From the connectivity command.
    What to expect:
        The named region, or every catalog region.
    Exceptions:
        ``KeyError`` when the named region is not in the catalog.
    """

    if region_id:
        region_by_id(region_id)
        return [region_id]
    return all_region_ids()
