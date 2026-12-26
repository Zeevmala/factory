#!/usr/bin/env python3
"""Record whether a model's result holds up: a metric against a stated baseline on held-out data.

    python3 result_check.py --id ml.result --file results/result.json [--min-runs 3] [--kind regression]

The file is a result record (schema ``factory-result/1``) the project writes when it evaluates::

    {
      "schema": "factory-result/1",
      "task": "water and land, 10 m, Mediterranean coast",
      "question": "transfer",
      "dataset": {"name": "coast-chips-v2", "uri": "https://example.org/coast-chips-v2.parquet", "checksum": "sha256:..."},
      "split": {"method": "spatial-block", "detail": "25 km blocks, 20 % held out", "test_samples": 1840},
      "metric": {"name": "f1", "higher_is_better": true, "margin": 0.01},
      "baseline": {"name": "NDWI threshold", "value": 0.871},
      "runs": [{"seed": 1, "value": 0.912}, {"seed": 2, "value": 0.909}, {"seed": 3, "value": 0.915}]
    }

The check passes when all of this is true:

- the split answers the question that was asked: ``transfer`` (how does the model do somewhere it
  has not seen?) needs ``spatial-block``; ``map-accuracy`` (how accurate is this map over its own
  area?) needs ``probability-sample`` reference points; ``change`` needs ``temporal`` or
  ``spatial-temporal``. A ``random`` split never passes: neighbouring pixels look alike, so the
  score would measure memory of a place;
- the test sample count and the dataset are named;
- there are at least ``--min-runs`` runs with different seeds, because training has randomness
  and one run cannot tell a gain from noise;
- the mean over the runs beats the baseline by the stated margin and by more than twice the
  standard error of that difference. The second part is a rule of thumb, not a significance test:
  it keeps a gain smaller than the spread between seeds from counting as a result.

The baseline may also carry ``runs`` of its own when it is a trained method.
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from results import make_check, out_path, record, report  # noqa: E402

RESULT_SCHEMA = "factory-result/1"
SPLITS_FOR: dict[str, frozenset[str]] = {
    "transfer": frozenset({"spatial-block", "spatial-temporal"}),
    "map-accuracy": frozenset({"probability-sample"}),
    "change": frozenset({"temporal", "spatial-temporal"}),
}


def _number(value: Any) -> float | None:
    """A finite float, or None when the value is not a number."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _run_values(runs: Any, what: str, problems: list[str]) -> list[float]:
    """The metric values of a list of runs. Runs must carry distinct seeds."""
    if not isinstance(runs, list) or not runs:
        problems.append(f"{what} has no runs")
        return []
    values: list[float] = []
    seeds: list[Any] = []
    for run in runs:
        value = _number(run.get("value")) if isinstance(run, dict) else None
        if value is None or "seed" not in run:
            problems.append(f"{what}: every run needs a seed and a numeric value")
            return []
        values.append(value)
        seeds.append(run["seed"])
    if len(set(map(str, seeds))) != len(seeds):
        problems.append(f"{what}: seeds repeat, so the runs are not independent repeats")
    return values


def _standard_error(values: list[float]) -> float:
    """Standard error of the mean; zero for a single fixed value."""
    return statistics.stdev(values) / math.sqrt(len(values)) if len(values) > 1 else 0.0


def judge(record_data: dict[str, Any], *, min_runs: int = 3) -> tuple[bool, float | None, str, str]:
    """Judge one result record.

    Returns whether it passes, the mean metric (or None), the threshold text and the evidence text.
    """
    problems: list[str] = []
    if record_data.get("schema") != RESULT_SCHEMA:
        return False, None, RESULT_SCHEMA, f'schema is {record_data.get("schema")!r}, expected "{RESULT_SCHEMA}"'

    question = record_data.get("question")
    split = record_data.get("split") if isinstance(record_data.get("split"), dict) else {}
    method = split.get("method")
    if question not in SPLITS_FOR:
        problems.append(f"question must be one of {', '.join(sorted(SPLITS_FOR))}; it says what the score is meant to tell")
    elif method == "random":
        problems.append("a random split of neighbouring samples leaks: the score measures memory of a place")
    elif method not in SPLITS_FOR[question]:
        problems.append(f'a "{question}" question needs a {" or ".join(sorted(SPLITS_FOR[question]))} split, not {method!r}')

    test_samples = split.get("test_samples")
    if isinstance(test_samples, bool) or not isinstance(test_samples, int) or test_samples < 1:
        problems.append("split.test_samples must say how many samples the metric was computed on")
    dataset = record_data.get("dataset") if isinstance(record_data.get("dataset"), dict) else {}
    if not dataset.get("name"):
        problems.append("dataset.name is missing")

    metric = record_data.get("metric") if isinstance(record_data.get("metric"), dict) else {}
    name = metric.get("name")
    higher = metric.get("higher_is_better")
    margin = _number(metric.get("margin", 0.0))
    if not name or not isinstance(higher, bool):
        problems.append("metric needs a name and higher_is_better")
    if margin is None or margin < 0:
        problems.append("metric.margin must be a number, zero or more")
        margin = 0.0

    values = _run_values(record_data.get("runs"), "the model", problems)
    if values and len(values) < min_runs:
        problems.append(f"{len(values)} run(s); at least {min_runs} seeds are needed to tell a gain from noise")

    baseline = record_data.get("baseline") if isinstance(record_data.get("baseline"), dict) else {}
    baseline_name = baseline.get("name")
    if "runs" in baseline:
        baseline_values = _run_values(baseline.get("runs"), "the baseline", problems)
    else:
        fixed = _number(baseline.get("value"))
        baseline_values = [] if fixed is None else [fixed]
    if not baseline_name or not baseline_values:
        problems.append("baseline needs a name and a value (or runs): the simple method the model has to beat")

    mean = statistics.fmean(values) if values else None
    threshold = "beats the baseline"
    summary = ""
    if mean is not None and baseline_values and isinstance(higher, bool):
        baseline_mean = statistics.fmean(baseline_values)
        gain = (mean - baseline_mean) if higher else (baseline_mean - mean)
        error = math.hypot(_standard_error(values), _standard_error(baseline_values))
        threshold = f"beats {baseline_name or 'the baseline'} ({baseline_mean:.4g}) by {margin:g} and by more than 2 standard errors"
        spread = f" ± {statistics.stdev(values):.2g}" if len(values) > 1 else ""
        summary = (
            f"{name} {mean:.4g}{spread} over {len(values)} seed(s) against {baseline_name} {baseline_mean:.4g}; "
            f"{method} split, {test_samples} test samples, question: {question}"
        )
        if gain < margin or gain <= 0:
            problems.append(f"gain of {gain:.4g} does not beat the baseline by the margin {margin:g}")
        elif gain <= 2 * error:
            problems.append(f"gain of {gain:.4g} is within twice its standard error ({error:.2g}): not told apart from noise")

    evidence = "; ".join(filter(None, [*dict.fromkeys(problems), summary]))
    return not problems, None if mean is None else round(mean, 6), threshold, evidence


def main(argv: list[str] | None = None) -> int:
    """Record the check. Exit 2 on a usage error; otherwise 0, pass or fail, like the other tools."""
    parser = argparse.ArgumentParser(description="Record whether a model's result beats its baseline on held-out data.")
    parser.add_argument("--id", required=True, help="check id, e.g. ml.result")
    parser.add_argument("--file", required=True, type=Path, help="the result record (factory-result/1)")
    parser.add_argument("--min-runs", type=int, default=3, help="fewest seeds that count as a result (default 3)")
    parser.add_argument("--kind", choices=("regression", "capability"), default=None)
    parser.add_argument("--out", default=None, help="results file (default: $EVALS_OUT)")
    args = parser.parse_args(argv)
    try:
        data = json.loads(args.file.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("the result record must be a JSON object")
        ok, mean, threshold, evidence = judge(data, min_runs=args.min_runs)
        check = make_check(args.id, "pass" if ok else "fail", kind=args.kind, value=mean, threshold=threshold, evidence=f"{args.file}: {evidence}")
    except (OSError, ValueError) as exc:
        check = make_check(args.id, "fail", kind=args.kind, evidence=f"{args.file}: {exc}")
    record(out_path(args.out), [check])
    print(report(check))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
