"""Reading a region manifest back into a footprint, including its naval passages."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import h3

from scripts.regional_pipeline.region_catalog import region_by_id
from scripts.regional_pipeline.region_manifest import build_manifest_document, read_manifest
from scripts.regional_pipeline.region_models import HexRole, RegionFootprint
from scripts.regional_pipeline.scalerank_policy import policy_for_tactical_resolution

REGION = "south_america"
PASSAGE = "panama_canal"


class ReadManifestTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.definition = region_by_id(REGION)
        self.policy = policy_for_tactical_resolution(self.definition.tactical_resolution)
        origin = h3.latlng_to_cell(9.1, -79.7, self.definition.strategic_resolution)
        self.cells = (origin, sorted(h3.grid_ring(origin, 1))[0])

    def _write(self, document: dict[str, object]) -> Path:
        path = Path(self.temp.name) / "region_manifest.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        return path

    def _footprint(self, passages: dict[str, tuple[str, ...]]) -> RegionFootprint:
        return RegionFootprint(
            region_id=REGION,
            strategic_resolution=self.definition.strategic_resolution,
            tactical_resolution=self.definition.tactical_resolution,
            roles={self.cells[0]: HexRole.LAND, self.cells[1]: HexRole.SEA},
            naval_passages=passages,
        )

    def test_passages_written_by_the_builder_are_read_back_in_path_order(self) -> None:
        document = build_manifest_document(self.definition, self._footprint({PASSAGE: self.cells}), self.policy)
        manifest = read_manifest(self._write(document))
        self.assertEqual(dict(manifest.footprint.naval_passages), {PASSAGE: self.cells})

    def test_manifest_without_passages_reads_as_none(self) -> None:
        document = build_manifest_document(self.definition, self._footprint({}), self.policy)
        del document["naval_passages"]
        manifest = read_manifest(self._write(document))
        self.assertEqual(dict(manifest.footprint.naval_passages), {})


if __name__ == "__main__":
    unittest.main()
