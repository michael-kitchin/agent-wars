"""Name the straits and canals that must carry ships on a regional map.

Each passage is a list of waypoints. The pipeline puts every cell on the grid path through
the waypoints onto the map, and the manifest records those cells so the engine can store
them as coastal even where most of the hex is land.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final

import h3

LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class NavalPassage:
    """
    Why this exists:
        Describe one strait or canal that joins two seas on a regional map.
    When to use:
        Read from ``NAVAL_PASSAGES_BY_REGION``; build one only in tests.
    What to expect:
        The first and last waypoints lie in the two seas the passage joins.
    """

    # Stable id, unique within a region. Written to the manifest.
    passage_id: str
    # Name shown to people, in the manifest and the docs.
    display_name: str
    # (latitude, longitude) points the passage runs through, in order.
    waypoints: tuple[tuple[float, float], ...]


def _passage(passage_id: str, display_name: str, *waypoints: tuple[float, float]) -> NavalPassage:
    """
    Why this exists:
        Keep the catalog table short.
    When to use:
        Only while building ``NAVAL_PASSAGES_BY_REGION``.
    What to expect:
        A ``NavalPassage`` with the waypoints as a tuple.
    """

    return NavalPassage(passage_id=passage_id, display_name=display_name, waypoints=tuple(waypoints))


# Passages by region id. Regions without a passage are absent.
NAVAL_PASSAGES_BY_REGION: Final[Mapping[str, tuple[NavalPassage, ...]]] = MappingProxyType(
    {
        "maghreb": (
            _passage(
                "strait_of_gibraltar",
                "Strait of Gibraltar",
                (35.9, -7.4),
                (35.95, -5.6),
                (36.2, -3.6),
                (36.4, -1.7),
                (37.0, 0.5),
            ),
        ),
        "southern_europe": (
            _passage(
                "strait_of_gibraltar",
                "Strait of Gibraltar",
                (36.3, -7.4),
                (35.95, -5.6),
                (36.4, -3.6),
            ),
        ),
        "southern_asia_west": (
            _passage("strait_of_hormuz", "Strait of Hormuz", (26.6, 54.6), (26.5, 56.4), (25.5, 57.6)),
        ),
        "horn_and_great_lakes": (
            _passage("bab_el_mandeb", "Bab-el-Mandeb", (13.8, 42.4), (12.6, 43.4), (12.0, 44.6)),
        ),
        "libya_egypt_sudan": (
            _passage(
                "suez_canal",
                "Suez Canal",
                (31.7, 32.3),
                (30.6, 32.33),
                (29.6, 32.55),
                (28.8, 32.9),
                (27.8, 33.6),
                (26.8, 34.4),
                (25.5, 35.4),
            ),
        ),
        "western_asia_north": (
            _passage(
                "turkish_straits",
                "Bosporus and Dardanelles",
                (41.6, 29.3),
                (41.1, 29.05),
                (40.7, 28.3),
                (40.2, 26.4),
                (39.9, 25.6),
            ),
        ),
        "south_america": (
            _passage("panama_canal", "Panama Canal", (10.5, -79.5), (9.1, -79.7), (7.5, -79.5)),
        ),
        "northern_america": (
            _passage(
                "hudson_strait",
                "Hudson Strait",
                (60.0, -86.0),
                (62.6, -79.5),
                (62.2, -71.0),
                (61.0, -64.0),
            ),
        ),
        "western_europe": (
            _passage(
                "danish_straits",
                "Danish Straits",
                (56.8, 7.6),
                (57.6, 9.8),
                (57.6, 10.8),
                (56.5, 11.8),
                (55.6, 12.8),
                (55.3, 14.6),
                (55.5, 16.4),
            ),
            _passage("st_georges_channel", "St George's Channel", (52.43, -5.31), (51.4, -6.6)),
        ),
    }
)


def passages_for_region(region_id: str) -> tuple[NavalPassage, ...]:
    """
    Why this exists:
        Look up a region's passages without a key error for regions that have none.
    When to use:
        During classification, manifest writing, and checks.
    What to expect:
        The region's passages in catalog order, or an empty tuple.
    """

    LOGGER.debug("passages_for_region region=%s.", region_id)
    return NAVAL_PASSAGES_BY_REGION.get(region_id, ())


def passage_path_cells(passage: NavalPassage, resolution: int) -> tuple[str, ...]:
    """
    Why this exists:
        Turn a passage's waypoints into the strategic cells a ship crosses.
    When to use:
        When adding passage cells to a footprint, and when checking a stored manifest.
    What to expect:
        Cell ids in path order, each once. The first and last cells hold the first and last waypoints.
    Exceptions:
        ``ValueError`` naming the passage when two consecutive waypoint cells cannot be joined by a grid path.
    """

    LOGGER.debug("passage_path_cells passage=%s resolution=%d.", passage.passage_id, resolution)
    waypoint_cells = [h3.latlng_to_cell(lat, lng, resolution) for lat, lng in passage.waypoints]
    path: list[str] = [waypoint_cells[0]]
    for start, end in zip(waypoint_cells, waypoint_cells[1:]):
        try:
            segment = h3.grid_path_cells(start, end)
        except Exception as exc:
            LOGGER.error("No grid path for passage %s between %s and %s.", passage.passage_id, start, end, exc_info=True)
            raise ValueError(f"Passage {passage.passage_id} has no grid path from {start} to {end}.") from exc
        for cell in segment:
            if cell not in path:
                path.append(cell)
    return tuple(path)
