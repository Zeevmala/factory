"""The evals results file, written from Python.

The same contract as ``evals/lib/results.mjs`` (schema ``factory-evals/1``), for the checks that
need Python: rasters, a model's result and a model record. Standard library only, so a project
can call the tools without installing anything for this file.

Shape::

    { schema, project, commit, generated_at, checks: [Check] }
    Check = { id, department, kind, status, value, threshold, evidence }
"""

from __future__ import annotations

import json
import math
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCHEMA = "factory-evals/1"
DEPARTMENTS: tuple[str, ...] = tuple(
    d["id"]
    for d in json.loads((Path(__file__).resolve().parent.parent / "lib" / "departments.json").read_text(encoding="utf-8"))["departments"]
)
KINDS: tuple[str, ...] = ("regression", "capability")
STATUSES: tuple[str, ...] = ("pass", "fail", "skip")
EVIDENCE_LIMIT = 2000

_CHECK_ID = re.compile(r"^[a-z]+(\.[a-z0-9][a-z0-9_-]*)+$")


def make_check(
    check_id: str,
    status: str,
    *,
    kind: str | None = None,
    value: float | int | None = None,
    threshold: str | None = None,
    evidence: str = "",
) -> dict[str, Any]:
    """Validate and normalise one check. Raises ``ValueError`` on a malformed id, kind, status or value."""
    if not _CHECK_ID.match(check_id):
        raise ValueError(f'check id "{check_id}" must look like <department>.<name>, lower case, e.g. ml.result')
    department = check_id.split(".")[0]
    if department not in DEPARTMENTS:
        raise ValueError(f'check id "{check_id}" starts with "{department}"; use one of {", ".join(DEPARTMENTS)}')
    kind = kind or "regression"
    if kind not in KINDS:
        raise ValueError(f'check "{check_id}": kind must be {" or ".join(KINDS)}')
    if status not in STATUSES:
        raise ValueError(f'check "{check_id}": status must be {", ".join(STATUSES)}')
    if value is not None and (isinstance(value, bool) or not math.isfinite(float(value))):
        raise ValueError(f'check "{check_id}": value must be a finite number')
    return {
        "id": check_id,
        "department": department,
        "kind": kind,
        "status": status,
        "value": value,
        "threshold": threshold or None,
        "evidence": str(evidence)[:EVIDENCE_LIMIT],
    }


def out_path(explicit: str | None = None) -> Path:
    """The results path: the ``--out`` argument, else ``$EVALS_OUT``, else ``.factory-run/evals.json``."""
    return Path(explicit or os.environ.get("EVALS_OUT") or ".factory-run/evals.json")


def load(path: Path) -> dict[str, Any]:
    """Read a results file, or start a fresh one when it does not exist."""
    if not path.exists():
        return {
            "schema": SCHEMA,
            "project": os.environ.get("GITHUB_REPOSITORY", ""),
            "commit": os.environ.get("GITHUB_SHA", ""),
            "generated_at": "",
            "checks": [],
        }
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("schema") != SCHEMA or not isinstance(data.get("checks"), list):
        raise ValueError(f"{path} is not a {SCHEMA} file")
    return data


def record(path: Path, checks: list[dict[str, Any]]) -> dict[str, Any]:
    """Add checks, replacing any earlier check with the same id, and write the file atomically."""
    results = load(path)
    for check in checks:
        at = next((i for i, c in enumerate(results["checks"]) if c["id"] == check["id"]), None)
        if at is None:
            results["checks"].append(check)
        else:
            results["checks"][at] = check
    now = datetime.now(timezone.utc)
    results["generated_at"] = now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)
    return results


def report(check: dict[str, Any]) -> str:
    """The one line a tool prints for a recorded check."""
    return f"{check['status'].upper()} {check['id']}: {check['evidence']}"
