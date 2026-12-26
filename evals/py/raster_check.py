#!/usr/bin/env python3
"""Record a check of one raster a pipeline writes (GeoTIFF or anything GDAL opens).

    python3 raster_check.py --id geo.shoreline-mask --file out/mask.tif \\
        [--crs EPSG:32636] [--bbox minLon,minLat,maxLon,maxLat] [--classes 0,10,20,30,40] \\
        [--min-valid-pct 1] [--allow-no-nodata] [--cog] [--kind regression] [--out evals.json]

The check passes when the raster opens and:

- it has a CRS, and that CRS is ``--crs`` when one is given;
- it declares a nodata value (``--allow-no-nodata`` for a product that has none by design);
- its extent, taken to longitude and latitude, lies inside ``--bbox``;
- at least ``--min-valid-pct`` percent of its cells hold data (default: any at all), and no
  unmasked cell of a floating-point band is NaN or infinite;
- with ``--classes``, every valid cell holds one of the listed codes. A class raster that was
  resampled with anything but nearest neighbour holds codes between its classes, and fails here;
- with ``--cog``, it is tiled and has overviews. That is the part of "cloud-optimised" a reader
  feels; the order of the file's internal directories is not checked (rio-cogeo does that).

Needs rasterio and numpy. Where they are not installed the check is recorded as ``skip``, which
is not a pass.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from results import make_check, out_path, record, report  # noqa: E402

CODES_SHOWN = 8
UNIQUE_CAP = 4096


def parse_bbox(text: str) -> tuple[float, float, float, float]:
    """``minLon,minLat,maxLon,maxLat`` as four floats. Raises ``ValueError`` when it is not a box."""
    parts = [float(p) for p in text.split(",")]
    if len(parts) != 4 or not (parts[0] < parts[2] and parts[1] < parts[3]):
        raise ValueError("--bbox must be minLon,minLat,maxLon,maxLat")
    return parts[0], parts[1], parts[2], parts[3]


def parse_classes(text: str) -> frozenset[float]:
    """The legend's codes, from a comma-separated list."""
    return frozenset(float(p) for p in text.split(",") if p.strip())


def inspect(
    path: Path,
    *,
    crs: str | None = None,
    bbox: tuple[float, float, float, float] | None = None,
    classes: frozenset[float] | None = None,
    min_valid_pct: float = 0.0,
    allow_no_nodata: bool = False,
    cog: bool = False,
) -> tuple[list[str], float, str]:
    """Problems with a raster, the percentage of cells that hold data, and a one-line description."""
    import numpy as np
    import rasterio
    from rasterio.crs import CRS
    from rasterio.warp import transform_bounds

    problems: list[str] = []
    with rasterio.open(path) as src:
        if src.crs is None:
            problems.append("no CRS")
        elif crs and src.crs != CRS.from_user_input(crs):
            problems.append(f"CRS is {src.crs.to_string()}, expected {crs}")
        if src.nodata is None and not allow_no_nodata:
            problems.append("no nodata value declared")

        extent = ""
        if bbox and src.crs is not None:
            # CRS note: the edges are densified before they are taken to EPSG:4326, because the
            # corners alone understate the lon/lat envelope of a projected raster. Order is lon, lat.
            west, south, east, north = transform_bounds(src.crs, "EPSG:4326", *src.bounds, densify_pts=21)
            extent = f"{west:.4f},{south:.4f},{east:.4f},{north:.4f}"
            if not (bbox[0] <= west and bbox[1] <= south and east <= bbox[2] and north <= bbox[3]):
                problems.append(f"extent {extent} is not inside {','.join(f'{v:g}' for v in bbox)}")

        total = 0
        valid = 0
        non_finite = 0
        seen: set[float] = set()
        for band in src.indexes:
            for _, window in src.block_windows(band):
                data = src.read(band, window=window, masked=True)
                total += data.size
                cells = data.compressed()
                valid += cells.size
                if cells.size and np.issubdtype(cells.dtype, np.floating):
                    non_finite += int((~np.isfinite(cells)).sum())
                if classes is not None and len(seen) <= UNIQUE_CAP:
                    seen.update(float(v) for v in np.unique(cells).tolist())
        valid_pct = 100.0 * valid / total if total else 0.0
        if valid == 0:
            problems.append("no cell holds data")
        elif valid_pct < min_valid_pct:
            problems.append(f"{valid_pct:.1f}% of cells hold data, below {min_valid_pct:g}%")
        if non_finite:
            problems.append(f"{non_finite} cell(s) are NaN or infinite and not masked")
        if classes is not None:
            strangers = sorted(seen - classes)
            if strangers:
                shown = ", ".join(f"{v:g}" for v in strangers[:CODES_SHOWN])
                more = f" and {len(strangers) - CODES_SHOWN} more" if len(strangers) > CODES_SHOWN else ""
                problems.append(f"codes outside the legend: {shown}{more}")
        if cog:
            if not src.profile.get("tiled", False):
                problems.append("not tiled")
            if not src.overviews(1) and max(src.width, src.height) > 512:
                problems.append("no overviews")

        description = (
            f"{src.count} band(s) {src.dtypes[0]} {src.width}x{src.height}, "
            f"{src.crs.to_string() if src.crs else 'no CRS'}, nodata {src.nodata}, {valid_pct:.1f}% valid"
            + (f", extent {extent}" if extent else "")
            + (f", {len(seen)} code(s)" if classes is not None else "")
        )
    return problems, valid_pct, description


def main(argv: list[str] | None = None) -> int:
    """Record the check. Exit 2 on a usage error; otherwise 0, pass or fail, like the other tools."""
    parser = argparse.ArgumentParser(description="Record a check of one raster: CRS, nodata, extent, valid cells, class codes.")
    parser.add_argument("--id", required=True, help="check id, e.g. geo.shoreline-mask")
    parser.add_argument("--file", required=True, type=Path)
    parser.add_argument("--crs", default=None, help="the CRS the raster must be in, e.g. EPSG:32636")
    parser.add_argument("--bbox", default=None, help="minLon,minLat,maxLon,maxLat the extent must stay inside")
    parser.add_argument("--classes", default=None, help="comma-separated codes a class raster may hold")
    parser.add_argument("--min-valid-pct", type=float, default=0.0)
    parser.add_argument("--allow-no-nodata", action="store_true")
    parser.add_argument("--cog", action="store_true", help="also require tiling and overviews")
    parser.add_argument("--kind", choices=("regression", "capability"), default=None)
    parser.add_argument("--out", default=None, help="results file (default: $EVALS_OUT)")
    args = parser.parse_args(argv)

    wanted: list[str] = [f"CRS {args.crs}"] if args.crs else []
    wanted += [f"inside {args.bbox}"] if args.bbox else []
    wanted += [f"codes in {args.classes}"] if args.classes else []
    threshold = ", ".join(wanted) or None
    check: dict[str, Any]
    try:
        import numpy  # noqa: F401
        import rasterio
        import rasterio.errors
    except ImportError as exc:
        check = make_check(args.id, "skip", kind=args.kind, threshold=threshold, evidence=f"{args.file}: {exc.name} is not installed, so the raster was not read")
    else:
        try:
            problems, valid_pct, description = inspect(
                args.file,
                crs=args.crs,
                bbox=parse_bbox(args.bbox) if args.bbox else None,
                classes=parse_classes(args.classes) if args.classes else None,
                min_valid_pct=args.min_valid_pct,
                allow_no_nodata=args.allow_no_nodata,
                cog=args.cog,
            )
            evidence = "; ".join([*problems, description])
            check = make_check(args.id, "fail" if problems else "pass", kind=args.kind, value=round(valid_pct, 2), threshold=threshold, evidence=f"{args.file}: {evidence}")
        except (OSError, ValueError, rasterio.errors.RasterioError) as exc:
            check = make_check(args.id, "fail", kind=args.kind, threshold=threshold, evidence=f"{args.file}: {type(exc).__name__}: {exc}")
    record(out_path(args.out), [check])
    print(report(check))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
