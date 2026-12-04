"""Stored kind mirror, sea bodies, and the passage check on hand-built records."""

from __future__ import annotations

import unittest

import h3

from scripts.regional_pipeline.sea_bodies import passage_results, sea_bodies, stored_strategic_kinds

PARENT = h3.latlng_to_cell(40.0, 10.0, 3)


def _row(cell: str, *, water: bool = False, forest: float = 0.0, desert: float = 0.0) -> dict[str, object]:
    return {
        "h3_index": cell,
        "total_edges": 6,
        "all_water": water,
        "intersects_water": water,
        "water_edges": 6 if water else 0,
        "arctic_mean": 0.0,
        "forest_mean": forest,
        "desert_mean": desert,
        "tri_mean": 0.0,
        "slope_mean": 0.0,
        "elevation_max": 0.0,
    }


def _children(water: int, forest: int, desert: int = 0) -> list[dict[str, object]]:
    cells = sorted(h3.cell_to_children(PARENT, 6))
    rows = [_row(cell, water=True) for cell in cells[:water]]
    rows += [_row(cell, forest=90.0) for cell in cells[water : water + forest]]
    rows += [_row(cell, desert=90.0) for cell in cells[water + forest : water + forest + desert]]
    return rows


class StoredKindTests(unittest.TestCase):
    def _kind(self, children: list[dict[str, object]], landmass: dict[str, object] | None, passage: bool = False) -> str:
        landmass_rows = [{"h3_index": PARENT, **landmass}] if landmass else []
        strategic = [_row(PARENT, forest=90.0)]
        passages = {PARENT} if passage else set()
        return stored_strategic_kinds(strategic, children, landmass_rows, 3, passages)[PARENT]

    def test_most_common_child_kind_wins(self) -> None:
        self.assertEqual("water", self._kind(_children(4, 3), None))
        self.assertEqual("forest", self._kind(_children(3, 4), None))

    def test_tie_goes_to_the_name_that_sorts_first(self) -> None:
        self.assertEqual("desert", self._kind(_children(0, 3, 3), None))

    def test_water_beside_land_is_coastal_below_the_water_share_limit(self) -> None:
        land = {"continent_ids": [1], "island_ids": []}
        self.assertEqual("coastal", self._kind(_children(4, 3), {**land, "water_pct": 80.0}))
        self.assertEqual("water", self._kind(_children(4, 3), {**land, "water_pct": 85.0}))

    def test_passage_cell_becomes_coastal_but_water_stays_water(self) -> None:
        self.assertEqual("coastal", self._kind(_children(1, 6), None, passage=True))
        self.assertEqual("water", self._kind(_children(7, 0), None, passage=True))


class SeaBodyTests(unittest.TestCase):
    def test_bodies_split_and_join_through_a_passage_cell(self) -> None:
        a = h3.latlng_to_cell(40.0, 10.0, 3)
        ring = list(h3.grid_ring(a, 1))
        far = next(cell for cell in h3.grid_ring(a, 2) if cell not in {n for r in ring for n in h3.grid_disk(r, 1)} - {cell})
        kinds = {a: "water", far: "water"}
        self.assertEqual(2, len(sea_bodies(kinds)))
        middle = next(iter(set(h3.grid_disk(a, 1)) & set(h3.grid_disk(far, 1)) - {a, far}))
        kinds[middle] = "coastal"
        self.assertEqual(1, len(sea_bodies(kinds)))

    def test_passage_check_fails_when_ends_are_in_different_seas_and_skips_without_passages(self) -> None:
        a = h3.latlng_to_cell(40.0, 10.0, 3)
        far = next(iter(h3.grid_ring(a, 3)))
        document = {
            "hexes": [{"h3_index": a}, {"h3_index": far}],
            "naval_passages": [{"id": "test", "display_name": "Test", "hexes": [a, far]}],
        }
        kinds = {a: "water", far: "water"}
        self.assertEqual("FAIL", passage_results(document, kinds)[0].status)
        self.assertEqual("SKIP", passage_results({"hexes": [], "naval_passages": []}, {})[0].status)


if __name__ == "__main__":
    unittest.main()
