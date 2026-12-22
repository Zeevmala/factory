#!/usr/bin/env python3
"""Record whether a model record says what a reader needs to run the model and trust its inputs.

    python3 model_check.py --id ml.model --file models/coast-classifier.json [--kind regression]

The file is a STAC Item that uses the Machine Learning Model (MLM) extension
(https://github.com/stac-extensions/mlm). The check covers the fields the extension requires and
the ones the factory's principles add; it does not run the extension's full JSON Schema.

It passes when:

- ``stac_extensions`` names an MLM schema, and ``properties`` has ``mlm:name``,
  ``mlm:architecture``, a non-empty ``mlm:tasks``, ``mlm:input`` and ``mlm:output``;
- every input has a name, its ``bands`` (or ``variables``) listed, and an ``input`` structure with
  ``shape``, ``dim_order`` and ``data_type``; and says how values are scaled (``value_scaling``,
  or ``norm_by_channel`` in records written against MLM 1.3 and earlier), even if that is ``null``
  for a model that takes raw values: a model fed differently scaled bands than it was trained on
  is wrong without failing;
- every output has a name, its ``tasks`` and a ``result`` structure;
- one asset has the role ``mlm:model`` and an ``mlm:artifact_type``; its ``href`` is an address
  (not a file in the repository: weights do not belong in git) and it carries a ``file:checksum``,
  so the weights a reader downloads are the ones that were evaluated.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from results import make_check, out_path, record, report  # noqa: E402

MLM_SCHEMA = re.compile(r"/mlm(-extension)?/v\d+\.\d+\.\d+/schema\.json$")
REMOTE_HREF = re.compile(r"^(https?|s3|gs|az|abfs|hf|oci)://", re.IGNORECASE)
STRUCTURE_KEYS: tuple[str, ...] = ("shape", "dim_order", "data_type")
SCALING_KEYS: tuple[str, ...] = ("value_scaling", "norm_by_channel")


def _structure_problems(owner: str, structure: Any) -> list[str]:
    """What a shape, dim_order, data_type object is missing."""
    if not isinstance(structure, dict):
        return [f"{owner} is missing"]
    return [f"{owner}.{key} is missing" for key in STRUCTURE_KEYS if structure.get(key) in (None, "", [])]


def inspect(item: dict[str, Any]) -> tuple[list[str], str]:
    """Problems with a model record, and a one-line summary of what it describes."""
    problems: list[str] = []
    extensions = item.get("stac_extensions")
    if not isinstance(extensions, list) or not any(isinstance(e, str) and MLM_SCHEMA.search(e) for e in extensions):
        problems.append("stac_extensions does not name an MLM schema")

    properties = item.get("properties") if isinstance(item.get("properties"), dict) else {}
    for key in ("mlm:name", "mlm:architecture"):
        if not isinstance(properties.get(key), str) or not properties[key].strip():
            problems.append(f"{key} is missing")
    tasks = properties.get("mlm:tasks")
    if not isinstance(tasks, list) or not tasks:
        problems.append("mlm:tasks is empty")

    inputs = properties.get("mlm:input")
    band_count = 0
    if not isinstance(inputs, list) or not inputs:
        problems.append("mlm:input is empty")
        inputs = []
    for index, entry in enumerate(inputs):
        where = f"mlm:input[{index}]"
        if not isinstance(entry, dict):
            problems.append(f"{where} is not an object")
            continue
        if not entry.get("name"):
            problems.append(f"{where}.name is missing")
        bands = entry.get("bands") or entry.get("variables")
        if not isinstance(bands, list) or not bands:
            problems.append(f"{where} lists no bands or variables")
        else:
            band_count += len(bands)
        problems += _structure_problems(f"{where}.input", entry.get("input"))
        if not any(key in entry for key in SCALING_KEYS):
            problems.append(f"{where} does not say how values are scaled (value_scaling, null if none)")

    outputs = properties.get("mlm:output")
    if not isinstance(outputs, list) or not outputs:
        problems.append("mlm:output is empty")
        outputs = []
    for index, entry in enumerate(outputs):
        where = f"mlm:output[{index}]"
        if not isinstance(entry, dict):
            problems.append(f"{where} is not an object")
            continue
        if not entry.get("name"):
            problems.append(f"{where}.name is missing")
        if not isinstance(entry.get("tasks"), list) or not entry["tasks"]:
            problems.append(f"{where}.tasks is empty")
        problems += _structure_problems(f"{where}.result", entry.get("result"))

    assets = item.get("assets") if isinstance(item.get("assets"), dict) else {}
    models = {key: a for key, a in assets.items() if isinstance(a, dict) and "mlm:model" in (a.get("roles") or [])}
    if not models:
        problems.append("no asset has the role mlm:model")
    for key, asset in models.items():
        href = asset.get("href")
        if not isinstance(href, str) or not REMOTE_HREF.match(href):
            problems.append(f"asset {key}: href must be an address, not a file in the repository")
        if not asset.get("mlm:artifact_type"):
            problems.append(f"asset {key}: mlm:artifact_type is missing")
        if not asset.get("file:checksum"):
            problems.append(f"asset {key}: file:checksum is missing")

    summary = (
        f"{properties.get('mlm:name') or 'unnamed model'} ({properties.get('mlm:architecture') or 'architecture not given'}), "
        f"tasks {', '.join(map(str, tasks)) if isinstance(tasks, list) and tasks else 'none'}, "
        f"{band_count} input band(s), {len(models)} model asset(s)"
    )
    return problems, summary


def main(argv: list[str] | None = None) -> int:
    """Record the check. Exit 2 on a usage error; otherwise 0, pass or fail, like the other tools."""
    parser = argparse.ArgumentParser(description="Record whether a STAC MLM model record is complete.")
    parser.add_argument("--id", required=True, help="check id, e.g. ml.model")
    parser.add_argument("--file", required=True, type=Path, help="the model record: a STAC Item with the MLM extension")
    parser.add_argument("--kind", choices=("regression", "capability"), default=None)
    parser.add_argument("--out", default=None, help="results file (default: $EVALS_OUT)")
    args = parser.parse_args(argv)
    try:
        item = json.loads(args.file.read_text(encoding="utf-8"))
        if not isinstance(item, dict):
            raise ValueError("the model record must be a JSON object")
        problems, summary = inspect(item)
        evidence = "; ".join([*problems, summary])
        check = make_check(args.id, "fail" if problems else "pass", kind=args.kind, value=len(problems), threshold="0 problems", evidence=f"{args.file}: {evidence}")
    except (OSError, ValueError) as exc:
        check = make_check(args.id, "fail", kind=args.kind, evidence=f"{args.file}: {exc}")
    record(out_path(args.out), [check])
    print(report(check))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
