"""Fill, enclosed-hole, and passage rules on synthetic cells."""

from __future__ import annotations

import unittest

import h3

from scripts.regional_pipeline.footprint import CandidateCell
from scripts.regional_pipeline.footprint_fill import (
    ENCLOSED_HOLE_MAX_CELLS,
    fill_enclosed_cells,
    fill_footprint,
    fill_role_for,
    passage_roles,
)
from scripts.regional_pipeline.region_models import HexRole


def _cell(
    cell: str,
    *,
    land: float = 0.0,
    member: float = 0.0,
    in_box: bool = False,
    major: float = 1_000_000.0,
    area_share: float | None = None,
) -> CandidateCell:
    lat, lng = h3.cell_to_latlng(cell)
    area = h3.cell_area(cell, unit="km^2")
    if area_share is not None:
        land = area * area_share
    return CandidateCell(
        h3_index=cell,
        lat=lat,
        lng=lng,
        in_box=in_box,
        land_km2=land,
        member_km2=member,
        cell_area_km2=area,
        settled=False,
        major_land_km2=major if land > 0 else 0.0,
    )


class FillRoleTests(unittest.TestCase):
    def setUp(self) -> None:
        self.cell = h3.latlng_to_cell(48.0, 8.0, 3)

    def test_roles_by_kind(self) -> None:
        self.assertEqual(fill_role_for(_cell(self.cell), enclosed=False), HexRole.SEA)
        member_outside = _cell(self.cell, land=100.0, member=100.0, in_box=False)
        self.assertEqual(fill_role_for(member_outside, enclosed=False), HexRole.LAND)
        member_inside = _cell(self.cell, land=100.0, member=100.0, in_box=True)
        self.assertIsNone(fill_role_for(member_inside, enclosed=False))
        self.assertEqual(fill_role_for(member_inside, enclosed=True), HexRole.LAND)
        island = _cell(self.cell, land=50.0, major=0.0)
        self.assertEqual(fill_role_for(island, enclosed=False), HexRole.SEA)

    def test_foreign_land_by_share(self) -> None:
        half = _cell(self.cell, area_share=0.5)
        self.assertEqual(fill_role_for(half, enclosed=False), HexRole.NEUTRAL_BORDER)
        most = _cell(self.cell, area_share=0.6)
        self.assertIsNone(fill_role_for(most, enclosed=False))
        self.assertEqual(fill_role_for(_cell(self.cell, area_share=0.9), enclosed=True), HexRole.NEUTRAL_BORDER)


class RoundFillTests(unittest.TestCase):
    def setUp(self) -> None:
        self.origin = h3.latlng_to_cell(48.0, 8.0, 3)

    def _water_disk(self, radius: int) -> dict[str, CandidateCell]:
        return {cell: _cell(cell) for cell in h3.grid_disk(self.origin, radius)}

    def _member_origin(self, radius: int) -> dict[str, CandidateCell]:
        candidates = self._water_disk(radius)
        candidates[self.origin] = _cell(self.origin, land=100.0, member=100.0, in_box=True)
        return candidates

    def test_notch_with_three_map_neighbors_joins(self) -> None:
        candidates = self._member_origin(5)
        notch = next(iter(h3.grid_ring(self.origin, 1)))
        roles = {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, 2) if cell != notch}
        roles[self.origin] = HexRole.LAND
        filled = fill_footprint(roles, candidates)
        self.assertEqual(filled[notch], HexRole.SEA)

    def test_cell_with_two_map_neighbors_does_not_join(self) -> None:
        candidates = self._member_origin(5)
        roles = {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, 1)}
        roles[self.origin] = HexRole.LAND
        filled = fill_footprint(roles, candidates)
        self.assertEqual(set(filled), set(roles))

    def test_cell_too_far_from_member_land_does_not_join(self) -> None:
        candidates = self._water_disk(8)
        candidates[self.origin] = _cell(self.origin, land=100.0, member=100.0, in_box=True)
        roles = {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, 6)}
        roles[self.origin] = HexRole.LAND
        filled = fill_footprint(roles, candidates)
        self.assertEqual({c for c in filled if c not in roles}, set())

    def test_input_is_not_mutated(self) -> None:
        candidates = self._member_origin(5)
        notch = next(iter(h3.grid_ring(self.origin, 1)))
        roles = {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, 2) if cell != notch}
        roles[self.origin] = HexRole.LAND
        before = dict(roles)
        filled = fill_footprint(roles, candidates)
        self.assertEqual(roles, before)
        self.assertGreater(len(filled), len(roles))


class EnclosedHoleTests(unittest.TestCase):
    def setUp(self) -> None:
        self.origin = h3.latlng_to_cell(48.0, 8.0, 3)

    def _surround(self, hole: set[str], radius: int) -> dict[str, HexRole]:
        return {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, radius) if cell not in hole}

    def test_small_hole_of_trimmed_member_land_joins(self) -> None:
        hole = {self.origin, next(iter(h3.grid_ring(self.origin, 1)))}
        candidates = {cell: _cell(cell, land=100.0, member=100.0, in_box=True) for cell in hole}
        roles = self._surround(hole, 4)
        for cell in h3.grid_disk(self.origin, 4):
            candidates.setdefault(cell, _cell(cell))
        filled = fill_enclosed_cells(roles, candidates)
        self.assertTrue(all(filled[cell] == HexRole.LAND for cell in hole))

    def test_hole_larger_than_the_limit_stays_open(self) -> None:
        hole = set(h3.grid_disk(self.origin, 2))
        self.assertGreater(len(hole), ENCLOSED_HOLE_MAX_CELLS)
        candidates = {cell: _cell(cell, land=100.0, member=100.0, in_box=True) for cell in hole}
        roles = self._surround(hole, 5)
        filled = fill_enclosed_cells(roles, candidates)
        self.assertEqual(set(filled) & hole, set())

    def test_piece_that_reaches_the_open_sea_does_not_join(self) -> None:
        far = next(iter(h3.grid_ring(self.origin, 4)))
        corridor = set(h3.grid_path_cells(self.origin, far))
        candidates = {cell: _cell(cell, area_share=0.9) for cell in corridor}
        roles = self._surround(corridor, 3)
        filled = fill_enclosed_cells(roles, candidates)
        self.assertNotIn(self.origin, filled)

    def test_enclosed_foreign_land_becomes_neutral_border(self) -> None:
        candidates = {self.origin: _cell(self.origin, area_share=0.9)}
        roles = self._surround({self.origin}, 2)
        filled = fill_enclosed_cells(roles, candidates)
        self.assertEqual(filled[self.origin], HexRole.NEUTRAL_BORDER)


class PassageRolesTests(unittest.TestCase):
    def test_missing_path_cells_join_in_path_order(self) -> None:
        from scripts.regional_pipeline.naval_passage_catalog import passage_path_cells, passages_for_region

        passage = passages_for_region("southern_asia_west")[0]
        path = passage_path_cells(passage, 3)
        candidates = {cell: _cell(cell) for cell in path}
        roles = {path[0]: HexRole.SEA}
        result, passages = passage_roles("southern_asia_west", 3, roles, candidates)
        self.assertEqual(passages["strait_of_hormuz"], path)
        self.assertTrue(all(result[cell] == HexRole.SEA for cell in path))

    def test_path_cell_without_candidate_raises(self) -> None:
        with self.assertRaises(ValueError):
            passage_roles("southern_asia_west", 3, {}, {})


if __name__ == "__main__":
    unittest.main()
