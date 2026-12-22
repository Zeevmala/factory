"""Tests for the raster check. They write small GeoTIFFs, so they need rasterio and numpy.

Run from the repository root:  python3 -m unittest discover -s evals/py -p 'test_*.py'
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import raster_check

try:
    import numpy as np
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.warp import calculate_default_transform, reproject
except ImportError:
    rasterio = None

ISRAEL = (34.2, 29.4, 35.9, 33.4)
LEGEND = frozenset({0.0, 10.0, 20.0, 30.0, 40.0})


@unittest.skipIf(rasterio is None, "rasterio is not installed")
class RasterCheck(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def write(self, name: str, data: "np.ndarray", *, crs: str | None = "EPSG:32636", nodata: float | None = 0, **profile: object) -> Path:
        path = self.dir / name
        # CRS note: the origin is in EPSG:32636 metres, off the coast of Tel Aviv; cells are 10 m.
        with rasterio.open(
            path, "w", driver="GTiff", height=data.shape[0], width=data.shape[1], count=1, dtype=data.dtype,
            crs=crs, transform=from_origin(660000.0, 3550000.0, 10.0, 10.0), nodata=nodata, **profile,
        ) as dst:
            dst.write(data, 1)
        return path

    def classes(self) -> "np.ndarray":
        data = np.full((64, 64), 10, dtype="uint8")
        data[:, 32:] = 30
        data[:4, :] = 0
        return data

    def test_a_sound_class_raster_passes(self) -> None:
        problems, valid_pct, description = raster_check.inspect(self.write("ok.tif", self.classes()), crs="EPSG:32636", bbox=ISRAEL, classes=LEGEND)
        self.assertEqual(problems, [])
        self.assertAlmostEqual(valid_pct, 93.75)
        self.assertIn("EPSG:32636", description)
        self.assertIn("2 code(s)", description)

    def test_a_missing_crs_and_a_missing_nodata_are_named(self) -> None:
        problems, _, _ = raster_check.inspect(self.write("bare.tif", self.classes(), crs=None, nodata=None))
        self.assertEqual(problems, ["no CRS", "no nodata value declared"])
        self.assertEqual(raster_check.inspect(self.write("by-design.tif", self.classes(), nodata=None), allow_no_nodata=True)[0], [])

    def test_the_wrong_crs_is_named(self) -> None:
        problems, _, _ = raster_check.inspect(self.write("ok.tif", self.classes()), crs="EPSG:2039")
        self.assertEqual(problems, ["CRS is EPSG:32636, expected EPSG:2039"])

    def test_an_extent_outside_the_box_fails(self) -> None:
        problems, _, _ = raster_check.inspect(self.write("ok.tif", self.classes()), bbox=(35.0, 29.4, 35.9, 33.4))
        self.assertEqual(len(problems), 1)
        self.assertIn("is not inside 35,29.4,35.9,33.4", problems[0])

    def test_bilinear_resampling_of_classes_is_caught(self) -> None:
        source = self.write("classes.tif", self.classes())
        target = self.dir / "resampled.tif"
        with rasterio.open(source) as src:
            # CRS note: reprojecting to EPSG:2039 rotates the grid slightly, so every class edge is interpolated.
            transform, width, height = calculate_default_transform(src.crs, "EPSG:2039", src.width, src.height, *src.bounds)
            profile = src.profile.copy()
            profile.update(crs="EPSG:2039", transform=transform, width=width, height=height)
            with rasterio.open(target, "w", **profile) as dst:
                reproject(source=rasterio.band(src, 1), destination=rasterio.band(dst, 1), resampling=Resampling.bilinear)
        problems, _, _ = raster_check.inspect(target, classes=LEGEND)
        self.assertEqual(len(problems), 1)
        self.assertIn("codes outside the legend", problems[0])

    def test_an_empty_raster_and_a_sparse_one_fail(self) -> None:
        self.assertIn("no cell holds data", raster_check.inspect(self.write("empty.tif", np.zeros((16, 16), dtype="uint8")))[0])
        sparse = np.zeros((10, 10), dtype="uint8")
        sparse[0, 0] = 10
        self.assertIn("1.0% of cells hold data, below 5%", raster_check.inspect(self.write("sparse.tif", sparse), min_valid_pct=5.0)[0])

    def test_unmasked_nan_in_a_float_band_fails(self) -> None:
        data = np.ones((8, 8), dtype="float32")
        data[2, 2] = np.nan
        problems, _, _ = raster_check.inspect(self.write("nan.tif", data, nodata=-9999.0))
        self.assertEqual(problems, ["1 cell(s) are NaN or infinite and not masked"])
        self.assertEqual(raster_check.inspect(self.write("nan-nodata.tif", data, nodata=float("nan")))[0], [])

    def test_cog_asks_for_tiles_and_overviews(self) -> None:
        big = np.full((1024, 1024), 10, dtype="uint8")
        self.assertEqual(raster_check.inspect(self.write("strips.tif", big), cog=True)[0], ["not tiled", "no overviews"])
        tiled = self.write("tiled.tif", big, tiled=True, blockxsize=256, blockysize=256)
        with rasterio.open(tiled, "r+") as dst:
            dst.build_overviews([2, 4], Resampling.nearest)
        self.assertEqual(raster_check.inspect(tiled, cog=True)[0], [])

    def test_the_tool_records_pass_fail_and_a_file_that_is_not_a_raster(self) -> None:
        out = self.dir / "evals.json"
        good = self.write("ok.tif", self.classes())
        broken = self.dir / "broken.tif"
        broken.write_text("not a raster", encoding="utf-8")
        raster_check.main(["--id", "geo.cover", "--file", str(good), "--crs", "EPSG:32636", "--bbox", "34.2,29.4,35.9,33.4", "--classes", "0,10,20,30,40", "--out", str(out)])
        raster_check.main(["--id", "geo.cover-strict", "--file", str(good), "--classes", "0,10", "--out", str(out)])
        raster_check.main(["--id", "geo.broken", "--file", str(broken), "--out", str(out)])
        written = {c["id"]: c for c in json.loads(out.read_text(encoding="utf-8"))["checks"]}
        self.assertEqual([written[i]["status"] for i in ("geo.cover", "geo.cover-strict", "geo.broken")], ["pass", "fail", "fail"])
        self.assertEqual(written["geo.cover"]["threshold"], "CRS EPSG:32636, inside 34.2,29.4,35.9,33.4, codes in 0,10,20,30,40")
        self.assertIn("codes outside the legend: 30", written["geo.cover-strict"]["evidence"])

    def test_a_malformed_box_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            raster_check.parse_bbox("35.9,29.4,34.2,33.4")


class WithoutRasterio(unittest.TestCase):
    def test_parsing_needs_no_raster_library(self) -> None:
        self.assertEqual(raster_check.parse_bbox("34.2,29.4,35.9,33.4"), (34.2, 29.4, 35.9, 33.4))
        self.assertEqual(raster_check.parse_classes("0, 10,20"), frozenset({0.0, 10.0, 20.0}))


if __name__ == "__main__":
    unittest.main()
