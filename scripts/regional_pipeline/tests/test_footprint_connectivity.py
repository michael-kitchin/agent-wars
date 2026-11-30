"""Connectivity repair for synthetic footprints around one resolution-3 cell."""

from __future__ import annotations

import unittest

import h3

from scripts.regional_pipeline.footprint import CandidateCell, classify_footprint
from scripts.regional_pipeline.footprint_connectivity import connect_footprint, isolated_cells
from scripts.regional_pipeline.region_models import CentroidBox, FootprintTargets, HexRole, MemberUnit, RegionDefinition


class FootprintConnectivityTests(unittest.TestCase):
    def setUp(self) -> None:
        self.origin = h3.latlng_to_cell(48.0, 8.0, 3)
        self.far = next(iter(h3.grid_ring(self.origin, 2)))
        self.between = set(h3.grid_disk(self.origin, 1)) & set(h3.grid_disk(self.far, 1))

    def test_connected_footprint_is_unchanged(self) -> None:
        neighbor = next(iter(h3.grid_ring(self.origin, 1)))
        roles = {self.origin: HexRole.LAND, neighbor: HexRole.SEA}
        repair = connect_footprint(roles, {})
        self.assertEqual(roles, dict(repair.roles))
        self.assertEqual((), repair.bridged + repair.dropped + repair.stranded)
        self.assertEqual([], isolated_cells(roles))

    def test_gap_is_filled_by_every_shortest_bridge_cell(self) -> None:
        roles = {self.origin: HexRole.LAND, self.far: HexRole.LAND}
        self.assertEqual(1, len(isolated_cells(roles)))
        bridge_roles = {cell: HexRole.SEA for cell in h3.grid_disk(self.origin, 3) if cell not in roles}
        repair = connect_footprint(roles, bridge_roles)
        self.assertEqual(self.between, set(repair.bridged))
        self.assertTrue(all(repair.roles[cell] is HexRole.SEA for cell in self.between))
        self.assertEqual([], isolated_cells(repair.roles))

    def test_piece_without_member_land_is_dropped(self) -> None:
        roles = {self.origin: HexRole.LAND, self.far: HexRole.SEA}
        bridge_roles = {cell: HexRole.SEA for cell in self.between}
        repair = connect_footprint(roles, bridge_roles)
        self.assertEqual((self.far,), repair.dropped)
        self.assertEqual({self.origin: HexRole.LAND}, dict(repair.roles))

    def test_piece_no_bridge_reaches_is_kept_and_reported(self) -> None:
        roles = {self.origin: HexRole.LAND, self.far: HexRole.LAND}
        repair = connect_footprint(roles, {})
        self.assertEqual(roles, dict(repair.roles))
        self.assertEqual(1, len(repair.stranded))

    def test_classification_restores_trimmed_land_between_two_settled_pieces(self) -> None:
        path = h3.grid_path_cells(self.origin, next(iter(h3.grid_ring(self.origin, 3))))
        candidates = []
        for index, cell in enumerate(path):
            lat, lng = h3.cell_to_latlng(cell)
            area = h3.cell_area(cell, unit="km^2")
            candidates.append(
                CandidateCell(
                    h3_index=cell,
                    lat=lat,
                    lng=lng,
                    in_box=True,
                    land_km2=area,
                    member_km2=area,
                    cell_area_km2=area,
                    settled=index in {0, len(path) - 1},
                    major_land_km2=area,
                )
            )
        definition = RegionDefinition(
            region_id="sample",
            display_name="Sample",
            strategic_resolution=3,
            tactical_resolution=6,
            members=(MemberUnit(adm0_a3="DEU"),),
            centroid_box=CentroidBox(lat_min=40, lat_max=55, lon_min=0, lon_max=15),
            sea_reach_km=0.0,
            neutral_reach_km=0.0,
            desert_trim_reach_km=50.0,
            targets=FootprintTargets(land=2, sea=0, neutral_border=0),
        )
        roles = classify_footprint(definition, candidates).roles
        self.assertEqual({cell: HexRole.LAND for cell in path}, dict(roles))


if __name__ == "__main__":
    unittest.main()
