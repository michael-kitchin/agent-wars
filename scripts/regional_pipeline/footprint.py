"""Classify strategic cells into land, sea, and neutral-border roles."""

from __future__ import annotations

import logging
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Final

import h3

from .footprint_connectivity import connect_footprint
from .region_models import FootprintCounts, HexRole, RegionDefinition, RegionFootprint

LOGGER = logging.getLogger(__name__)

# A cell with less land than this is water.
MIN_LAND_KM2: Final = 1.0
# Member land must be at least this share of the cell's land.
MEMBER_SHARE_MIN: Final = 0.5
# A member cell with less than this share of its area in land counts as settled coast or river.
SETTLED_LAND_SHARE_MAX: Final = 0.95
# Water and minor-island cells this many grid steps from member land are sea even when the kilometre reach is shorter.
MIN_SEA_RINGS: Final = 2


@dataclass(frozen=True)
class CandidateCell:
    """
    Why this exists:
        Hold the measurements classification needs for one strategic cell.
    When to use:
        After geometry has been measured and before ``classify_footprint``.
    What to expect:
        Distances use ``lat`` and ``lng``. ``in_box`` is false for cells outside the centroid window.
    """

    # Strategic H3 index.
    h3_index: str
    # Centroid latitude.
    lat: float
    # Centroid longitude.
    lng: float
    # True when the centroid is inside the region's window.
    in_box: bool
    # Land area inside the cell, square kilometres.
    land_km2: float
    # Land area that also lies in a member country, square kilometres.
    member_km2: float
    # Full H3 cell area, square kilometres.
    cell_area_km2: float
    # True when the cell contains a populated place, overlaps urban land, or is not almost entirely land.
    settled: bool
    # Square kilometres of this cell covered by a landmass at least one hex in size. Zero when the only land is smaller.
    major_land_km2: float


def _nearest_km(origin: CandidateCell, others: Sequence[CandidateCell]) -> float:
    """
    Why this exists:
        Measure how far a cell is from the nearest cell in another set.
    When to use:
        Sea, neutral, and desert-trim tests.
    What to expect:
        Kilometres between centroids. ``math.inf`` when ``others`` is empty.
    """

    if not others:
        return math.inf
    origin_ll = (origin.lat, origin.lng)
    return min(
        h3.great_circle_distance(origin_ll, (other.lat, other.lng), unit="km")
        for other in others
    )


def classify_footprint(definition: RegionDefinition, candidates: Sequence[CandidateCell]) -> RegionFootprint:
    """
    Why this exists:
        Turn measured cells into the land, sea, and neutral roles for one region.
    When to use:
        After candidates have been measured, including during reach sweeps.
    What to expect:
        Land and neutral roles are in-box only. Sea from the kilometre reach is in-box. The two-ring halo also includes out-of-box water and minor islands.
        The result is one connected piece: a cut-off piece with member land is bridged, and a cut-off piece without any is dropped. A piece that cannot be bridged is kept and logged.
        After that repair the round fill, the enclosed-hole fill, and the region's naval passages add cells (see ``footprint_fill``), and the repair runs once more.
        The passages are returned in ``naval_passages``.
    Exceptions:
        ``ValueError`` when no member land remains, or when a naval passage cell cannot be added or is lost in the final repair.
    """

    LOGGER.debug(
        "classify_footprint region=%s candidates=%d sea_reach=%s neutral_reach=%s trim=%s.",
        definition.region_id,
        len(candidates),
        definition.sea_reach_km,
        definition.neutral_reach_km,
        definition.desert_trim_reach_km,
    )
    in_box = [cell for cell in candidates if cell.in_box]
    member = [
        cell
        for cell in in_box
        if cell.land_km2 >= MIN_LAND_KM2 and cell.member_km2 >= MEMBER_SHARE_MIN * cell.land_km2
    ]
    member_ids = {cell.h3_index for cell in member}
    other_land = [
        cell
        for cell in in_box
        if cell.land_km2 >= MIN_LAND_KM2 and cell.h3_index not in member_ids
    ]
    water = [cell for cell in in_box if cell.land_km2 < MIN_LAND_KM2]
    if definition.desert_trim_reach_km is not None:
        settled = [cell for cell in member if cell.settled]
        member = [cell for cell in member if _nearest_km(cell, settled) <= definition.desert_trim_reach_km]
    if not member:
        raise ValueError(f"Region {definition.region_id} has no member land cells.")
    roles = {cell.h3_index: HexRole.LAND for cell in member}
    if definition.sea_reach_km > 0:
        roles.update(
            {
                cell.h3_index: HexRole.SEA
                for cell in water
                if _nearest_km(cell, member) <= definition.sea_reach_km
            }
        )
    if definition.neutral_reach_km > 0:
        roles.update(
            {
                cell.h3_index: HexRole.NEUTRAL_BORDER
                for cell in other_land
                if _nearest_km(cell, member) <= definition.neutral_reach_km
            }
        )
    sea_ring = _sea_ring_ids(member)
    for cell in candidates:
        if cell.h3_index in roles or cell.h3_index not in sea_ring:
            continue
        if _covered_by_sea_ring(cell):
            roles[cell.h3_index] = HexRole.SEA
    roles = _connected_roles(definition.region_id, candidates, roles)
    # Imported here because footprint_fill depends on this module.
    from .footprint_fill import fill_enclosed_cells, fill_footprint, passage_roles

    by_id = {cell.h3_index: cell for cell in candidates}
    roles = fill_footprint(roles, by_id)
    roles = fill_enclosed_cells(roles, by_id)
    roles, passages = passage_roles(definition.region_id, definition.strategic_resolution, roles, by_id)
    # The fills add only cells next to the map, so this repair changes nothing unless a passage joined a cut-off piece.
    connected = _connected_roles(definition.region_id, candidates, roles)
    lost = sorted(cell for cells in passages.values() for cell in cells if cell not in connected)
    if lost:
        raise ValueError(f"Region {definition.region_id} lost naval passage cells in the connectivity repair: {lost}.")
    return RegionFootprint(
        region_id=definition.region_id,
        strategic_resolution=definition.strategic_resolution,
        tactical_resolution=definition.tactical_resolution,
        roles=connected,
        naval_passages=passages,
    )


def _connected_roles(
    region_id: str, candidates: Sequence[CandidateCell], roles: Mapping[str, HexRole]
) -> dict[str, HexRole]:
    """
    Why this exists:
        Run the connectivity repair and log what it could not join.
    When to use:
        Before and after the fills in ``classify_footprint``.
    What to expect:
        The repaired roles as a new dict.
    """

    repair = connect_footprint(roles, bridge_roles_for(candidates, roles))
    if repair.stranded:
        LOGGER.warning(
            "Region %s keeps %d cells that no bridge reaches: %s.",
            region_id,
            len(repair.stranded),
            ", ".join(repair.stranded),
        )
    return dict(repair.roles)


def sweep_footprint_counts(
    definition: RegionDefinition,
    candidates: Sequence[CandidateCell],
    axis: str,
    reaches_km: Sequence[float],
) -> list[tuple[float, FootprintCounts]]:
    """
    Why this exists:
        Show how land, sea, or neutral counts change across a reach.
    When to use:
        While tuning one region's sea, neutral, or desert-trim reach.
    What to expect:
        One ``(reach, FootprintCounts)`` pair per reach, in the given order.
    Exceptions:
        ``ValueError`` when ``axis`` is not ``trim``, ``sea``, or ``neutral``, or when a reach leaves no member land.
    """

    LOGGER.debug("sweep_footprint_counts region=%s axis=%s steps=%d.", definition.region_id, axis, len(reaches_km))
    field_by_axis = {
        "trim": "desert_trim_reach_km",
        "sea": "sea_reach_km",
        "neutral": "neutral_reach_km",
    }
    try:
        field_name = field_by_axis[axis]
    except KeyError as exc:
        LOGGER.error("Unknown footprint sweep axis %s.", axis, exc_info=True)
        raise ValueError(f"Unknown footprint sweep axis {axis!r}.") from exc
    results: list[tuple[float, FootprintCounts]] = []
    for reach in reaches_km:
        updated = replace(definition, **{field_name: reach})
        results.append((float(reach), classify_footprint(updated, candidates).counts()))
    return results


def _sea_ring_ids(member: Sequence[CandidateCell]) -> set[str]:
    """
    Why this exists:
        The sea halo is a hex disk, not a kilometre radius.
    When to use:
        After member land is known.
    What to expect:
        Every cell id within ``MIN_SEA_RINGS`` of a member cell, including the member cells.
    """

    near: set[str] = set()
    for cell in member:
        near.update(h3.grid_disk(cell.h3_index, MIN_SEA_RINGS))
    return near


def _covered_by_sea_ring(cell: CandidateCell) -> bool:
    """
    Why this exists:
        The halo fills water and non-member land that is only a minor island.
    When to use:
        For a candidate that has no role yet and sits in the sea disk.
    What to expect:
        True for water, and for land whose ``major_land_km2`` is below ``MIN_LAND_KM2``.
    """

    if cell.land_km2 < MIN_LAND_KM2:
        return True
    return cell.major_land_km2 < MIN_LAND_KM2


def bridge_roles_for(candidates: Sequence[CandidateCell], roles: Mapping[str, HexRole]) -> dict[str, HexRole]:
    """
    Why this exists:
        Say which cells outside the footprint may join two pieces of it, and as what.
    When to use:
        After every other role is assigned, before the connectivity repair. The repair command also uses it on a stored manifest.
    What to expect:
        In-box member land that the desert trim removed comes back as land. Water and minor islands become sea, inside or outside the centroid window.
        Other land is left out, so a bridge never crosses a non-member landmass.
    """

    bridges: dict[str, HexRole] = {}
    for cell in candidates:
        if cell.h3_index in roles:
            continue
        is_member_land = (
            cell.in_box
            and cell.land_km2 >= MIN_LAND_KM2
            and cell.member_km2 >= MEMBER_SHARE_MIN * cell.land_km2
        )
        if is_member_land:
            bridges[cell.h3_index] = HexRole.LAND
        elif _covered_by_sea_ring(cell):
            bridges[cell.h3_index] = HexRole.SEA
    return bridges
