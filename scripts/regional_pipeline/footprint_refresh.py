"""Add the cells and naval passages the current footprint rules call for to stored packs.

A refresh classifies a region again with today's rules and compares the result with the
stored manifest. It only ever adds cells: a stored cell that the new rules would drop or
give another role is a conflict, and the region is left alone. Added cells get their
records the same way the connectivity repair builds bridge cells, so every cell already
on the map keeps its role, side group, and records.
"""

from __future__ import annotations

import logging
import tempfile
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from scripts.terrain_pipeline.metadata_io import write_json_document

from .connectivity_repair import (
    CANDIDATE_REACH_KM,
    RepairOutcome,
    export_added_cells,
    finish_region_repair,
    manifest_roles,
    merge_repaired_files,
    read_manifest_document,
    rebuild_region_wide,
)
from .footprint import classify_footprint
from .footprint_connectivity import ConnectivityRepair
from .footprint_inputs import FootprintInputs, build_footprint_candidates
from .region_catalog import region_by_id
from .region_manifest import fill_rules_document, naval_passages_document
from .region_models import HexRole
from .region_paths import RegionPaths

LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class FootprintRefreshPlan:
    """
    Why this exists:
        Describe what a refresh would change in one stored pack, before anything is written.
    When to use:
        Returned by ``plan_footprint_refresh`` and printed by the dry run.
    What to expect:
        ``conflicts`` is empty when the refresh may be applied.
    """

    # Catalog id.
    region_id: str
    # Cells to add, with their roles. Cells already on the map are never listed.
    added: Mapping[str, HexRole]
    # Every cell of the footprint after the refresh, with its role.
    roles: Mapping[str, HexRole]
    # Passage id to its cells in path order.
    naval_passages: Mapping[str, tuple[str, ...]]
    # One line per stored cell the new rules would drop or give another role.
    conflicts: tuple[str, ...] = field(default=())

    def added_counts(self) -> dict[str, int]:
        """
        Why this exists:
            Summarize the added cells by role for the dry-run line.
        When to use:
            When printing a plan.
        What to expect:
            Role value to count, for the roles that have at least one cell.
        """

        return dict(sorted(Counter(role.value for role in self.added.values()).items()))


def plan_footprint_refresh(region_id: str, inputs: FootprintInputs) -> FootprintRefreshPlan:
    """
    Why this exists:
        Work out what the current rules add to one stored pack.
    When to use:
        First, before any file of the region is changed.
    What to expect:
        The cells to add, the passages, and any conflicts. Nothing is written.
    Exceptions:
        Measurement errors propagate.
    """

    LOGGER.debug("plan_footprint_refresh region=%s.", region_id)
    definition = region_by_id(region_id)
    stored = manifest_roles(read_manifest_document(RegionPaths.for_region(region_id)))
    candidates = build_footprint_candidates(definition, inputs, CANDIDATE_REACH_KM)
    footprint = classify_footprint(definition, candidates)
    conflicts = tuple(
        f"{cell} stored as {role.value}, now {footprint.roles[cell].value if cell in footprint.roles else 'off the map'}"
        for cell, role in sorted(stored.items())
        if footprint.roles.get(cell) is not role
    )
    added = {cell: role for cell, role in sorted(footprint.roles.items()) if cell not in stored}
    return FootprintRefreshPlan(
        region_id=region_id,
        added=added,
        roles=dict(footprint.roles),
        naval_passages=dict(footprint.naval_passages),
        conflicts=conflicts,
    )


def apply_footprint_refresh(plan: FootprintRefreshPlan, data_root: Path) -> RepairOutcome:
    """
    Why this exists:
        Write a planned refresh into the region's pack, then check and archive it.
    When to use:
        After ``plan_footprint_refresh`` reported no conflicts and the person did not ask for a dry run.
    What to expect:
        Records for the added cells are built in a temporary folder and merged. The manifest gains the passages and the fill rules.
        When cells were added, the whole-footprint outputs are rebuilt. The region is zipped only when its pack check has no FAIL.
        A plan with nothing to add and the same passages writes nothing.
    Exceptions:
        ``ValueError`` listing the conflicts when the plan has any. Other errors propagate after they are logged.
    """

    LOGGER.debug("apply_footprint_refresh region=%s added=%d.", plan.region_id, len(plan.added))
    if plan.conflicts:
        raise ValueError(f"Region {plan.region_id} has conflicts: {'; '.join(plan.conflicts)}")
    region_id = plan.region_id
    paths = RegionPaths.for_region(region_id)
    passages = naval_passages_document(region_id, plan.naval_passages)
    repair = ConnectivityRepair(roles=dict(plan.roles), bridged=tuple(sorted(plan.added)), dropped=(), stranded=())
    try:
        document = read_manifest_document(paths)
        if not plan.added and document.get("naval_passages") == passages:
            LOGGER.info("Region %s already matches the current footprint rules.", region_id)
            return RepairOutcome(region_id=region_id, bridged=(), dropped=(), stranded=(), failures=())
        if plan.added:
            with tempfile.TemporaryDirectory(prefix=f"{region_id}-refresh-") as scratch:
                export_added_cells(region_id, repair, data_root, Path(scratch))
                merge_repaired_files(region_id, repair, Path(scratch))
            document = read_manifest_document(paths)
        document["naval_passages"] = passages
        document.setdefault("footprint", {}).setdefault("rules", {}).update(fill_rules_document())
        write_json_document(paths.manifest, document)
        if plan.added:
            rebuild_region_wide(region_id, data_root)
    except Exception:
        LOGGER.error("Footprint refresh failed for %s.", region_id, exc_info=True)
        raise
    return finish_region_repair(region_id, repair)
