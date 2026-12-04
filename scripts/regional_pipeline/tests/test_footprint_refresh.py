"""Footprint refresh planning and applying against a manifest in a temporary folder."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import h3

from scripts.regional_pipeline import footprint_refresh
from scripts.regional_pipeline.footprint_refresh import apply_footprint_refresh, plan_footprint_refresh
from scripts.regional_pipeline.region_models import HexRole, RegionFootprint
from scripts.regional_pipeline.region_paths import RegionPaths

REGION = "southern_asia_west"
ORIGIN = h3.latlng_to_cell(26.0, 54.0, 3)
SEA_A, SEA_B = sorted(h3.grid_ring(ORIGIN, 1))[:2]
NEW_SEA = sorted(h3.grid_ring(ORIGIN, 2))[0]


def _manifest(hexes: list[dict[str, str]]) -> dict[str, object]:
    return {"res_s": 3, "footprint": {"rules": {}, "actual": {}}, "hexes": hexes}


class FootprintRefreshTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        folder = root / REGION
        folder.mkdir()
        self.manifest = folder / "region_manifest.json"
        document = _manifest(
            [
                {"h3_index": ORIGIN, "role": "land", "side_group_id": "g1"},
                {"h3_index": SEA_A, "role": "sea"},
            ]
        )
        self.manifest.write_text(json.dumps(document), encoding="utf-8")
        original = RegionPaths.for_region
        patcher = mock.patch.object(
            RegionPaths, "for_region", staticmethod(lambda region_id, base=root: original(region_id, base))
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def _classify(self, roles: dict[str, HexRole], passages: dict[str, tuple[str, ...]] | None = None) -> mock._patch:
        footprint = RegionFootprint(
            region_id=REGION,
            strategic_resolution=3,
            tactical_resolution=6,
            roles=roles,
            naval_passages=passages or {},
        )
        return mock.patch.multiple(
            footprint_refresh,
            build_footprint_candidates=mock.Mock(return_value=[]),
            classify_footprint=mock.Mock(return_value=footprint),
        )

    def test_plan_lists_added_cells_without_conflict(self) -> None:
        roles = {ORIGIN: HexRole.LAND, SEA_A: HexRole.SEA, SEA_B: HexRole.SEA, NEW_SEA: HexRole.SEA}
        with self._classify(roles):
            plan = plan_footprint_refresh(REGION, mock.Mock())
        self.assertEqual({SEA_B: HexRole.SEA, NEW_SEA: HexRole.SEA}, dict(plan.added))
        self.assertEqual((), plan.conflicts)
        self.assertEqual({"sea": 2}, plan.added_counts())

    def test_dropped_or_changed_cell_is_a_conflict_and_apply_refuses(self) -> None:
        with self._classify({ORIGIN: HexRole.LAND, SEA_A: HexRole.NEUTRAL_BORDER}):
            plan = plan_footprint_refresh(REGION, mock.Mock())
        self.assertEqual(1, len(plan.conflicts))
        before = self.manifest.read_text(encoding="utf-8")
        with self.assertRaises(ValueError):
            apply_footprint_refresh(plan, Path(self.temp.name))
        self.assertEqual(before, self.manifest.read_text(encoding="utf-8"))

    def test_apply_adds_cells_keeps_existing_fields_and_writes_passages(self) -> None:
        path = (SEA_A, NEW_SEA)
        roles = {ORIGIN: HexRole.LAND, SEA_A: HexRole.SEA, NEW_SEA: HexRole.SEA}
        with self._classify(roles, {"strait_of_hormuz": path}):
            plan = plan_footprint_refresh(REGION, mock.Mock())

        def fake_merge(region_id: str, repair: object, scratch: Path) -> None:
            document = json.loads(self.manifest.read_text(encoding="utf-8"))
            previous = {entry["h3_index"]: entry for entry in document["hexes"]}
            document["hexes"] = [previous.get(cell) or {"h3_index": cell, "role": roles[cell].value} for cell in sorted(roles)]
            document["footprint"]["actual"] = {"land": 1, "sea": 2, "neutral_border": 0}
            self.manifest.write_text(json.dumps(document), encoding="utf-8")

        with (
            mock.patch.object(footprint_refresh, "export_added_cells"),
            mock.patch.object(footprint_refresh, "merge_repaired_files", side_effect=fake_merge),
            mock.patch.object(footprint_refresh, "rebuild_region_wide") as rebuild,
            mock.patch.object(footprint_refresh, "finish_region_repair", return_value="outcome") as finish,
        ):
            outcome = apply_footprint_refresh(plan, Path(self.temp.name))
        self.assertEqual("outcome", outcome)
        rebuild.assert_called_once()
        finish.assert_called_once()
        document = json.loads(self.manifest.read_text(encoding="utf-8"))
        by_cell = {entry["h3_index"]: entry for entry in document["hexes"]}
        self.assertEqual("g1", by_cell[ORIGIN]["side_group_id"])
        self.assertEqual({"h3_index": NEW_SEA, "role": "sea"}, by_cell[NEW_SEA])
        self.assertEqual(
            [{"id": "strait_of_hormuz", "display_name": "Strait of Hormuz", "hexes": list(path)}],
            document["naval_passages"],
        )
        self.assertEqual(3, document["footprint"]["rules"]["fill_min_map_neighbors"])

    def test_nothing_to_add_and_same_passages_writes_nothing(self) -> None:
        with self._classify({ORIGIN: HexRole.LAND, SEA_A: HexRole.SEA}):
            plan = plan_footprint_refresh(REGION, mock.Mock())
        document = json.loads(self.manifest.read_text(encoding="utf-8"))
        document["naval_passages"] = []
        self.manifest.write_text(json.dumps(document), encoding="utf-8")
        before = self.manifest.read_text(encoding="utf-8")
        with mock.patch.object(footprint_refresh, "finish_region_repair") as finish:
            outcome = apply_footprint_refresh(plan, Path(self.temp.name))
        finish.assert_not_called()
        self.assertEqual((), outcome.failures)
        self.assertEqual(before, self.manifest.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
