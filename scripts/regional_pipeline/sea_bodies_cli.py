"""Print each regional map's seas for the sea-bodies command."""

from __future__ import annotations

import logging

import h3

from .connectivity_repair import selected_region_ids
from .sea_bodies import region_sea_bodies

LOGGER = logging.getLogger(__name__)


def run_sea_bodies(region_id: str | None) -> int:
    """
    Why this exists:
        Show which seas each stored pack holds, so a split sea is easy to spot.
    When to use:
        The ``sea-bodies`` subcommand, on extracted packs.
    What to expect:
        One line per region with body sizes largest first, then one line per smaller body with its first hex and center
        rounded to one decimal. Returns 1 when a pack file is missing.
    """

    LOGGER.debug("run_sea_bodies region=%s.", region_id)
    failed = False
    for selected in selected_region_ids(region_id):
        try:
            bodies = region_sea_bodies(selected)
        except FileNotFoundError as exc:
            failed = True
            print(f"{selected} ERROR file missing: {exc.filename}")
            continue
        print(f"{selected} sea bodies: {'/'.join(str(len(body)) for body in bodies)}")
        for body in bodies[1:]:
            lat, lng = h3.cell_to_latlng(body[0])
            print(f"    {len(body)} hexes at ({lat:.1f}, {lng:.1f}) first hex {body[0]}")
    return 1 if failed else 0
