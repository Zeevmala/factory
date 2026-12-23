from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin

from landcover.classes import CLASSES, NODATA
from landcover.regrid import to_analysis_grid


def write_classes(path: Path) -> None:
    data = np.full((40, 40), 20, dtype="uint8")
    # CRS note: the source is geographic (EPSG:4326); about 10 m cells at 32 N.
    with rasterio.open(
        path, "w", driver="GTiff", height=40, width=40, count=1, dtype="uint8",
        crs="EPSG:4326", transform=from_origin(34.75, 32.10, 0.0001, 0.0001), nodata=NODATA,
    ) as dst:
        dst.write(data, 1)


def test_output_is_on_the_analysis_grid(tmp_path: Path) -> None:
    write_classes(tmp_path / "in.tif")
    to_analysis_grid(tmp_path / "in.tif", tmp_path / "out.tif")
    with rasterio.open(tmp_path / "out.tif") as out:
        assert out.crs.to_epsg() == 32636
        assert out.res == (10.0, 10.0)
        assert out.dtypes[0] == "uint8"
        assert out.nodata == NODATA


def test_output_holds_only_class_codes(tmp_path: Path) -> None:
    write_classes(tmp_path / "in.tif")
    to_analysis_grid(tmp_path / "in.tif", tmp_path / "out.tif")
    with rasterio.open(tmp_path / "out.tif") as out:
        codes = set(np.unique(out.read(1)).tolist())
    assert codes <= set(CLASSES) | {NODATA}
