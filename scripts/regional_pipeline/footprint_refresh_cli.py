"""Print and apply footprint refreshes for the refresh-footprint command."""

from __future__ import annotations

import logging
from pathlib import Path

from .connectivity_repair import selected_region_ids
from .footprint_inputs import load_footprint_inputs
from .footprint_refresh import apply_footprint_refresh, plan_footprint_refresh

LOGGER = logging.getLogger(__name__)


def run_footprint_refresh(region_id: str | None, dry_run: bool, data_root: Path) -> int:
    """
    Why this exists:
        Show what the current footprint rules add to each stored pack, and with ``dry_run`` off, write it.
    When to use:
        The ``refresh-footprint`` subcommand. It reads the source data, so a full run takes a long time.
    What to expect:
        One ``add`` line per region with role counts and passage ids, then one ``CONFLICT`` line per conflict.
        Without ``dry_run``, each region with no conflict is applied and its outcome printed.
        Returns 1 when any region had a conflict, a pack-check failure, or a cell no bridge reaches.
    """

    LOGGER.debug("run_footprint_refresh region=%s dry_run=%s data_root=%s.", region_id, dry_run, data_root)
    inputs = load_footprint_inputs(data_root)
    failed = False
    for selected in selected_region_ids(region_id):
        plan = plan_footprint_refresh(selected, inputs)
        counts = plan.added_counts()
        added = " ".join(f"{role}={counts.get(role, 0)}" for role in ("land", "sea", "neutral_border"))
        print(f"{selected} add {added} passages={','.join(plan.naval_passages) or 'none'}", flush=True)
        for conflict in plan.conflicts:
            failed = True
            print(f"{selected} CONFLICT {conflict}")
        if dry_run or plan.conflicts:
            continue
        outcome = apply_footprint_refresh(plan, data_root)
        for failure in outcome.failures:
            failed = True
            print(f"{selected} FAIL {failure}")
        if outcome.stranded:
            failed = True
            print(f"{selected} STILL SPLIT: {', '.join(outcome.stranded)}")
        if not outcome.failures and not outcome.stranded:
            print(f"{selected} refreshed and zipped", flush=True)
    return 1 if failed else 0
