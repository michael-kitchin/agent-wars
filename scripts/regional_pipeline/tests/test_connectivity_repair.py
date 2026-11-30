"""Connectivity check on manifests written to a temporary region root."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import h3

from scripts.regional_pipeline.connectivity_repair import check_connectivity


class ConnectivityCheckTests(unittest.TestCase):
    def _write(self, root: Path, region_id: str, hexes: list[dict[str, str]]) -> None:
        folder = root / region_id
        folder.mkdir(parents=True)
        (folder / "region_manifest.json").write_text(json.dumps({"hexes": hexes}), encoding="utf-8")

    def test_reports_cut_off_pieces_and_their_land(self) -> None:
        origin = h3.latlng_to_cell(12.0, -68.0, 3)
        far = next(iter(h3.grid_ring(origin, 3)))
        neighbor = next(iter(h3.grid_ring(origin, 1)))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self._write(root, "joined", [
                {"h3_index": origin, "role": "land"},
                {"h3_index": neighbor, "role": "sea"},
            ])
            self._write(root, "split", [
                {"h3_index": origin, "role": "land"},
                {"h3_index": neighbor, "role": "sea"},
                {"h3_index": far, "role": "land"},
            ])
            results = {result.region_id: result for result in check_connectivity(["joined", "split", "absent"], root)}
        self.assertEqual({"joined", "split"}, set(results))
        self.assertEqual((), results["joined"].pieces)
        self.assertEqual(((far,),), results["split"].pieces)
        self.assertEqual(1, results["split"].stranded_land)


if __name__ == "__main__":
    unittest.main()
