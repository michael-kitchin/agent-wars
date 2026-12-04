"""Naval passage catalog paths and lookups."""

from __future__ import annotations

import unittest

import h3

from scripts.regional_pipeline.naval_passage_catalog import (
    NAVAL_PASSAGES_BY_REGION,
    passage_path_cells,
    passages_for_region,
)
from scripts.regional_pipeline.region_catalog import all_region_ids, region_by_id


class NavalPassageCatalogTests(unittest.TestCase):
    def test_every_region_key_is_a_catalog_region_with_unique_ids(self) -> None:
        for region_id, passages in NAVAL_PASSAGES_BY_REGION.items():
            self.assertIn(region_id, all_region_ids())
            ids = [passage.passage_id for passage in passages]
            self.assertEqual(len(ids), len(set(ids)))

    def test_every_path_is_a_chain_of_neighbors_from_first_to_last_waypoint(self) -> None:
        for region_id, passages in NAVAL_PASSAGES_BY_REGION.items():
            resolution = region_by_id(region_id).strategic_resolution
            for passage in passages:
                path = passage_path_cells(passage, resolution)
                for left, right in zip(path, path[1:]):
                    self.assertEqual(h3.grid_distance(left, right), 1)
                first, last = passage.waypoints[0], passage.waypoints[-1]
                self.assertEqual(path[0], h3.latlng_to_cell(first[0], first[1], resolution))
                self.assertEqual(path[-1], h3.latlng_to_cell(last[0], last[1], resolution))

    def test_region_without_passage_is_empty(self) -> None:
        self.assertEqual(passages_for_region("central_asia"), ())

    def test_known_paths(self) -> None:
        hormuz = passages_for_region("southern_asia_west")[0]
        self.assertEqual(
            passage_path_cells(hormuz, 3),
            ("834310fffffffff", "834313fffffffff", "8343adfffffffff", "8343a9fffffffff"),
        )
        panama = passages_for_region("south_america")[0]
        self.assertEqual(
            passage_path_cells(panama, region_by_id("south_america").strategic_resolution),
            ("82678ffffffffff", "8266a7fffffffff", "8266affffffffff"),
        )


if __name__ == "__main__":
    unittest.main()
