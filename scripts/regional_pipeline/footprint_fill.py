"""Fill gaps in a classified footprint and add the named naval passages.

The sea reach, the centroid window, the desert trim, and the foreign-land rule each leave
notches and holes in a map. These steps close them without growing the map into open ocean:
the round fill only reaches a few hexes from member land, and the hole rule only closes
small pieces the map already surrounds.
"""

from __future__ import annotations

import logging
from collections import Counter
from collections.abc import Mapping
from typing import Final

import h3

from .footprint import MEMBER_SHARE_MIN, MIN_LAND_KM2, CandidateCell  # footprint imports this module lazily.
from .naval_passage_catalog import NavalPassage, passage_path_cells, passages_for_region
from .region_models import HexRole

LOGGER = logging.getLogger(__name__)

# A candidate joins a round of the fill when at least this many of its neighbors are already on the map.
FILL_MIN_MAP_NEIGHBORS: Final = 3
# A candidate must lie within this many grid steps of member land to join the round fill.
FILL_MAX_RINGS_FROM_MEMBER_LAND: Final = 4
# Foreign land joins the round fill only when it covers at most this share of the hex.
FOREIGN_FILL_MAX_LAND_SHARE: Final = 0.5
# The largest group of off-map cells, surrounded by the map, that joins as a hole.
ENCLOSED_HOLE_MAX_CELLS: Final = 7


def is_member_land(cell: CandidateCell) -> bool:
    """
    Why this exists:
        Say whether a candidate counts as member land for the fill, whatever its window or desert trim.
    When to use:
        When measuring distance to member land and when choosing a fill role.
    What to expect:
        True when the cell has at least ``MIN_LAND_KM2`` of land and the member share reaches ``MEMBER_SHARE_MIN``.
    """

    return cell.land_km2 >= MIN_LAND_KM2 and cell.member_km2 >= MEMBER_SHARE_MIN * cell.land_km2


def fill_role_for(cell: CandidateCell, *, enclosed: bool) -> HexRole | None:
    """
    Why this exists:
        Choose the role a candidate takes when the fill or a passage adds it.
    When to use:
        For a candidate that is not on the map yet.
    What to expect:
        Water and minor islands are sea. Member land is land, but in-window member land (only the desert trim leaves it off the map)
        joins only as ``enclosed``. A foreign sliver of at most ``FOREIGN_FILL_MAX_LAND_SHARE`` of the hex is a neutral border;
        other foreign land is a neutral border only when ``enclosed``. ``None`` means the cell does not join.
    """

    if cell.land_km2 < MIN_LAND_KM2:
        return HexRole.SEA
    if is_member_land(cell):
        return HexRole.LAND if (enclosed or not cell.in_box) else None
    if cell.major_land_km2 < MIN_LAND_KM2:
        return HexRole.SEA
    if cell.land_km2 <= FOREIGN_FILL_MAX_LAND_SHARE * cell.cell_area_km2:
        return HexRole.NEUTRAL_BORDER
    return HexRole.NEUTRAL_BORDER if enclosed else None


def _neighbors(cell: str) -> list[str]:
    """
    Why this exists:
        Name the six ring-one neighbors without the cell itself.
    When to use:
        Inside the fill passes.
    What to expect:
        Neighbor ids in grid order.
    """

    return [neighbor for neighbor in h3.grid_disk(cell, 1) if neighbor != cell]


def _log_joined(step: str, joined: Mapping[str, HexRole]) -> None:
    """
    Why this exists:
        Report how many cells a fill step added, by role.
    When to use:
        At the end of each fill step.
    What to expect:
        One info line.
    """

    counts = Counter(role.value for role in joined.values())
    LOGGER.info("%s added %d cells: %s.", step, len(joined), dict(sorted(counts.items())))


def fill_footprint(
    roles: Mapping[str, HexRole], candidates: Mapping[str, CandidateCell]
) -> dict[str, HexRole]:
    """
    Why this exists:
        Close notches along the coast, in seas, and around straits.
    When to use:
        After the base roles and the connectivity repair, before holes and passages.
    What to expect:
        Rounds run until one adds nothing. Each round reads the roles as they stood when it began.
        A candidate joins when it is within ``FILL_MAX_RINGS_FROM_MEMBER_LAND`` of member land, has at least
        ``FILL_MIN_MAP_NEIGHBORS`` neighbors on the map, and has a round-fill role. A new dict is returned.
    """

    LOGGER.debug("fill_footprint roles=%d candidates=%d.", len(roles), len(candidates))
    near_member: set[str] = set()
    for cell_id, cell in candidates.items():
        if is_member_land(cell):
            near_member.update(h3.grid_disk(cell_id, FILL_MAX_RINGS_FROM_MEMBER_LAND))
    result = dict(roles)
    joined_all: dict[str, HexRole] = {}
    while True:
        frontier = {neighbor for cell_id in result for neighbor in _neighbors(cell_id)} - result.keys()
        joined: dict[str, HexRole] = {}
        for cell_id in sorted(frontier):
            cell = candidates.get(cell_id)
            if cell is None or cell_id not in near_member:
                continue
            if sum(1 for neighbor in _neighbors(cell_id) if neighbor in result) < FILL_MIN_MAP_NEIGHBORS:
                continue
            role = fill_role_for(cell, enclosed=False)
            if role is not None:
                joined[cell_id] = role
        if not joined:
            break
        result.update(joined)
        joined_all.update(joined)
    _log_joined("fill_footprint", joined_all)
    return result


def _hole_piece(start: str, roles: Mapping[str, HexRole]) -> set[str]:
    """
    Why this exists:
        Collect the off-map cells connected to one off-map cell, stopping once the piece is too big to be a hole.
    When to use:
        Inside ``fill_enclosed_cells``.
    What to expect:
        The piece, or a set of ``ENCLOSED_HOLE_MAX_CELLS + 1`` cells when it is larger than a hole.
    """

    piece = {start}
    stack = [start]
    while stack and len(piece) <= ENCLOSED_HOLE_MAX_CELLS:
        current = stack.pop()
        for neighbor in _neighbors(current):
            if neighbor not in roles and neighbor not in piece:
                piece.add(neighbor)
                stack.append(neighbor)
    return piece


def fill_enclosed_cells(
    roles: Mapping[str, HexRole], candidates: Mapping[str, CandidateCell]
) -> dict[str, HexRole]:
    """
    Why this exists:
        Close the small holes a map surrounds, such as trimmed desert or a foreign enclave.
    When to use:
        After ``fill_footprint``.
    What to expect:
        A piece of at most ``ENCLOSED_HOLE_MAX_CELLS`` off-map cells with no off-map neighbor outside it joins whole, when
        every cell has a candidate and a role. Passes repeat until one adds nothing. A new dict is returned.
    """

    LOGGER.debug("fill_enclosed_cells roles=%d.", len(roles))
    result = dict(roles)
    joined_all: dict[str, HexRole] = {}
    while True:
        frontier = sorted({neighbor for cell_id in result for neighbor in _neighbors(cell_id)} - result.keys())
        seen: set[str] = set()
        joined: dict[str, HexRole] = {}
        for start in frontier:
            if start in seen:
                continue
            piece = _hole_piece(start, result)
            seen.update(piece)
            if len(piece) > ENCLOSED_HOLE_MAX_CELLS:
                continue
            piece_roles = {
                cell_id: fill_role_for(candidates[cell_id], enclosed=True)
                for cell_id in piece
                if cell_id in candidates
            }
            if len(piece_roles) != len(piece) or any(role is None for role in piece_roles.values()):
                continue
            joined.update({cell_id: role for cell_id, role in piece_roles.items() if role is not None})
        if not joined:
            break
        result.update(joined)
        joined_all.update(joined)
    _log_joined("fill_enclosed_cells", joined_all)
    return result


def passage_roles(
    region_id: str,
    resolution: int,
    roles: Mapping[str, HexRole],
    candidates: Mapping[str, CandidateCell],
) -> tuple[dict[str, HexRole], dict[str, tuple[str, ...]]]:
    """
    Why this exists:
        Put every cell of a region's named passages on the map.
    When to use:
        After the fills, so the passages only add what the fills left out.
    What to expect:
        The new roles, and each passage id with its cells in path order. A path cell already on the map keeps its role.
    Exceptions:
        ``ValueError`` naming the passage and cell when a path cell has no candidate, or no role it can take.
    """

    LOGGER.debug("passage_roles region=%s resolution=%d.", region_id, resolution)
    result = dict(roles)
    passages: dict[str, tuple[str, ...]] = {}
    joined: dict[str, HexRole] = {}
    for passage in passages_for_region(region_id):
        path = passage_path_cells(passage, resolution)
        for cell_id in path:
            if cell_id in result:
                continue
            role = _passage_cell_role(passage, cell_id, candidates)
            result[cell_id] = role
            joined[cell_id] = role
        passages[passage.passage_id] = path
    _log_joined("passage_roles", joined)
    return result, passages


def _passage_cell_role(passage: NavalPassage, cell_id: str, candidates: Mapping[str, CandidateCell]) -> HexRole:
    """
    Why this exists:
        Pick the role for a passage cell that is not on the map, or fail loudly.
    When to use:
        Inside ``passage_roles``.
    What to expect:
        The enclosed role from ``fill_role_for``.
    Exceptions:
        ``ValueError`` when the cell has no candidate measurement.
    """

    cell = candidates.get(cell_id)
    if cell is None:
        LOGGER.error("Passage %s cell %s has no candidate.", passage.passage_id, cell_id)
        raise ValueError(f"Passage {passage.passage_id} cell {cell_id} has no candidate measurement.")
    role = fill_role_for(cell, enclosed=True)
    if role is None:
        raise ValueError(f"Passage {passage.passage_id} cell {cell_id} has no role.")
    return role
