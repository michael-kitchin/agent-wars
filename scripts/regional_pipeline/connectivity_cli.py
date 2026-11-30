"""Print and repair split regional footprints for the connectivity command."""

from __future__ import annotations

import logging
from pathlib import Path

from .connectivity_repair import check_connectivity, repair_region, selected_region_ids
from .footprint_inputs import load_footprint_inputs

LOGGER = logging.getLogger(__name__)


def run_connectivity(region_id: str | None, repair: bool, data_root: Path) -> int:
    """
    Why this exists:
        Report split maps, and with ``repair`` fix them and re-zip each one that passes.
    When to use:
        The ``connectivity`` subcommand. Checking reads only the manifests; repairing reads the source data.
    What to expect:
        One line per region. Without ``repair``, returns 1 when any map is split.
        With ``repair``, returns 1 when any repaired map is still split or fails a pack check.
    """

    LOGGER.debug("run_connectivity region=%s repair=%s data_root=%s.", region_id, repair, data_root)
    results = check_connectivity(selected_region_ids(region_id))
    split = [result for result in results if result.pieces]
    for result in results:
        if not result.pieces:
            print(f"{result.region_id} OK one piece")
            continue
        sizes = "/".join(str(len(piece)) for piece in result.pieces)
        print(f"{result.region_id} SPLIT cut-off pieces {sizes} ({result.stranded_land} land hexes)")
    if not repair:
        return 1 if split else 0
    if not split:
        print("Nothing to repair.")
        return 0
    inputs = load_footprint_inputs(data_root)
    failed = False
    for result in split:
        outcome = repair_region(result.region_id, inputs, data_root)
        bridged = ", ".join(f"{cell} ({role})" for cell, role in outcome.bridged) or "none"
        print(f"{outcome.region_id} bridged: {bridged}")
        print(f"{outcome.region_id} dropped: {', '.join(outcome.dropped) or 'none'}")
        if outcome.stranded:
            failed = True
            print(f"{outcome.region_id} STILL SPLIT: {', '.join(outcome.stranded)}")
        for failure in outcome.failures:
            failed = True
            print(f"{outcome.region_id} FAIL {failure}")
        if not outcome.stranded and not outcome.failures:
            print(f"{outcome.region_id} repaired and zipped")
    return 1 if failed else 0
