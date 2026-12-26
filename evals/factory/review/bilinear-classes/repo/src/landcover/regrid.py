"""Bring the land-cover class raster onto the analysis grid."""

from __future__ import annotations

from pathlib import Path

import rasterio
from rasterio.warp import Resampling, calculate_default_transform, reproject

ANALYSIS_CRS = "EPSG:32636"


def to_analysis_grid(src_path: Path, dst_path: Path, resolution: float = 10.0) -> None:
    """Reproject the class raster to EPSG:32636 at the given cell size in metres."""
    with rasterio.open(src_path) as src:
        transform, width, height = calculate_default_transform(
            src.crs, ANALYSIS_CRS, src.width, src.height, *src.bounds, resolution=resolution
        )
        profile = src.profile.copy()
        profile.update(crs=ANALYSIS_CRS, transform=transform, width=width, height=height)
        with rasterio.open(dst_path, "w", **profile) as dst:
            reproject(
                source=rasterio.band(src, 1),
                destination=rasterio.band(dst, 1),
                src_nodata=src.nodata,
                dst_nodata=src.nodata,
                resampling=Resampling.bilinear,
            )
