"""Keep a regional footprint in one connected piece.

A unit moves one neighboring hex at a time and never leaves the footprint, so a
part of the map that no chain of footprint hexes reaches can never be entered or left.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

import h3

from .region_models import HexRole

LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class ConnectivityRepair:
    """
    Why this exists:
        Report what joining a footprint changed, and what it could not join.
    When to use:
        Returned by ``connect_footprint``.
    What to expect:
        ``roles`` is the repaired footprint. The three tuples are sorted cell ids.
    """

    # Footprint after bridges were added and landless pieces were dropped.
    roles: Mapping[str, HexRole]
    # Cells added to join a piece that holds member land to the rest of the map.
    bridged: tuple[str, ...]
    # Cells removed because their piece held no member land.
    dropped: tuple[str, ...]
    # Cells of pieces that hold member land and could not be joined.
    stranded: tuple[str, ...]


def footprint_components(cells: Iterable[str]) -> list[list[str]]:
    """
    Why this exists:
        Split a set of strategic cells into the pieces a unit can walk within.
    When to use:
        Before repairing a footprint, and when a pack check asks whether a manifest is one piece.
    What to expect:
        One sorted list per piece. The largest piece is first. Pieces of equal size are ordered by their first cell.
    """

    remaining = set(cells)
    LOGGER.debug("footprint_components cells=%d.", len(remaining))
    components: list[list[str]] = []
    while remaining:
        start = min(remaining)
        remaining.discard(start)
        piece = [start]
        stack = [start]
        while stack:
            current = stack.pop()
            for neighbor in h3.grid_disk(current, 1):
                if neighbor in remaining:
                    remaining.discard(neighbor)
                    piece.append(neighbor)
                    stack.append(neighbor)
        components.append(sorted(piece))
    components.sort(key=lambda piece: (-len(piece), piece[0]))
    return components


def isolated_cells(cells: Iterable[str]) -> list[list[str]]:
    """
    Why this exists:
        Name the pieces that are cut off from the largest piece of a footprint.
    When to use:
        The pack check and the rebuild command, which only need to know what is cut off.
    What to expect:
        Every piece except the largest, in the order ``footprint_components`` returns. Empty when the footprint is one piece.
    """

    LOGGER.debug("isolated_cells called.")
    return footprint_components(cells)[1:]


def connect_footprint(
    roles: Mapping[str, HexRole],
    bridge_roles: Mapping[str, HexRole],
) -> ConnectivityRepair:
    """
    Why this exists:
        Join every piece that holds member land to the rest of the map, and drop pieces that hold none.
    When to use:
        After roles have been classified. ``bridge_roles`` names each cell outside the footprint that may be added, and the role it would take.
    What to expect:
        A piece with no land cell is removed. Each other piece is joined to its nearest neighbor piece by every cell that lies on a shortest chain of bridge cells.
        A piece that no chain of bridge cells reaches is left in place and listed in ``stranded``.
        A footprint that is already one piece is returned unchanged.
    """

    LOGGER.debug("connect_footprint roles=%d bridge_roles=%d.", len(roles), len(bridge_roles))
    working = dict(roles)
    bridged: set[str] = set()
    dropped: set[str] = set()
    stranded: set[str] = set()
    while True:
        components = footprint_components(working)
        landless = [piece for piece in components if not _has_land(piece, working)]
        if landless and len(landless) < len(components):
            for piece in landless:
                dropped.update(piece)
                for cell in piece:
                    del working[cell]
            continue
        target = _first_joinable(components, working, bridge_roles, stranded)
        if target is None:
            break
        piece, bridge = target
        if not bridge:
            stranded.update(piece)
            continue
        for cell in bridge:
            working[cell] = bridge_roles[cell]
        bridged.update(bridge)
    if bridged or dropped or stranded:
        LOGGER.info(
            "Footprint connectivity: bridged=%d dropped=%d stranded=%d.",
            len(bridged),
            len(dropped),
            len(stranded),
        )
    return ConnectivityRepair(
        roles=working,
        bridged=tuple(sorted(bridged)),
        dropped=tuple(sorted(dropped)),
        stranded=tuple(sorted(stranded)),
    )


def _has_land(piece: Iterable[str], roles: Mapping[str, HexRole]) -> bool:
    """
    Why this exists:
        A piece without member land has nothing to fight over, so it is dropped instead of joined.
    When to use:
        While sorting pieces into kept and dropped.
    What to expect:
        True when any cell of the piece has the land role.
    """

    return any(roles[cell] is HexRole.LAND for cell in piece)


def _first_joinable(
    components: list[list[str]],
    roles: Mapping[str, HexRole],
    bridge_roles: Mapping[str, HexRole],
    stranded: set[str],
) -> tuple[list[str], set[str]] | None:
    """
    Why this exists:
        Pick the next cut-off piece to join, skipping pieces already found unreachable.
    When to use:
        Once per pass of ``connect_footprint``.
    What to expect:
        The piece and its bridge cells. An empty bridge means no chain of bridge cells reaches another piece.
        None when the footprint is one piece or every remaining piece is stranded.
    """

    for piece in components[1:]:
        if piece[0] in stranded:
            continue
        return piece, _shortest_bridge(piece, roles, bridge_roles)
    return None


def _shortest_bridge(
    piece: list[str],
    roles: Mapping[str, HexRole],
    bridge_roles: Mapping[str, HexRole],
) -> set[str]:
    """
    Why this exists:
        Find the cells that join one piece to the nearest other footprint cell.
    When to use:
        For one cut-off piece that holds member land.
    What to expect:
        Every bridge cell that lies on some shortest chain from the piece to another piece, so a gap one hex wide is filled along its whole length.
        An empty set when bridge cells never reach another piece.
    """

    inside = set(piece)
    steps: dict[str, int] = {}
    frontier = list(piece)
    depth = 0
    arrivals: set[str] = set()
    while frontier and not arrivals:
        depth += 1
        reached: list[str] = []
        for current in frontier:
            for neighbor in h3.grid_disk(current, 1):
                if neighbor in inside or neighbor in steps:
                    continue
                if neighbor in roles:
                    if current not in inside:
                        arrivals.add(current)
                    continue
                if neighbor in bridge_roles:
                    steps[neighbor] = depth
                    reached.append(neighbor)
        frontier = reached
    bridge = set(arrivals)
    layer = arrivals
    while layer:
        previous: set[str] = set()
        for current in layer:
            for neighbor in h3.grid_disk(current, 1):
                if steps.get(neighbor) == steps[current] - 1:
                    previous.add(neighbor)
        bridge.update(previous)
        layer = previous
    return bridge
