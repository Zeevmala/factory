"""Turn the sweep's ``status.json`` and the audit files into the rows the project dashboard draws.

Writes four JSON files of flat rows: ``projects.json`` (one row per project),
``actions.json`` (what waits for the owner), ``weekly.json`` (commits per week) and
``departments.json`` (audit grades with evidence). No network: it only reshapes.

A repository with no audit file (a private one: this repository is public, so its
audit is not kept here) keeps the audit rows of the previous dashboard files when
``--carry`` names the folder that holds them.

Usage::

    python status/sweep.py --owner Zeevmala --out out/ --audits status/audits
    python status/dashboard.py --status out/status.json --out dash/ [--carry previous-dash/]
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

DEPARTMENTS: tuple[str, ...] = (
    "cartography_ux",
    "web_app",
    "platform_delivery",
    "data_pipeline",
    "spatial_quality",
    "factory_adoption",
    "project_mgmt",
)
LEVELS: tuple[str, ...] = ("Prototype", "Gated", "Connected", "Live", "Maintained")
LIVE_WITHIN_DAYS = 90
OLD_PR_AFTER_DAYS = 14
GRADE_POINTS = {"A": 4.0, "B": 3.0, "C": 2.0, "D": 1.0, "F": 0.0}


def grade_points(grade: str | None) -> float | None:
    """A grade as a number, a third of a point for a plus or minus. None for ``n/a`` or no grade."""
    if not grade or grade[0] not in GRADE_POINTS:
        return None
    return GRADE_POINTS[grade[0]] + {"+": 0.3, "-": -0.3}.get(grade[1:], 0.0)


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def level_requirements(repo: dict[str, Any], audit: dict[str, Any] | None, now: datetime) -> list[list[tuple[str, bool]]]:
    """What each level above Prototype asks for, in order, as (requirement, met) pairs.

    A level is a rung, not a grade: it says how far a project is along the road every
    project takes (checked on every change, built by the factory, in front of readers,
    looked after), and what the next rung needs.
    """
    card = (repo.get("scorecard") or {}).get("departments", {})

    def has(department: str, piece: str) -> bool:
        return department in card and piece not in card[department]["missing"]

    delivery = repo.get("delivery") or {}
    last_deploy = delivery.get("last_deploy_at")
    deployed = bool(last_deploy) and now - parse_time(last_deploy) <= timedelta(days=LIVE_WITHIN_DAYS)
    grades = [grade_points(d["grade"]) for d in (audit or {}).get("departments", {}).values()]
    judged = [g for g in grades if g is not None]
    overall = grade_points((audit or {}).get("overall"))
    return [
        [
            ("its own CI workflow", has("delivery", "own CI workflow")),
            ("CI passing on the default branch", repo.get("ci") == "passing"),
            ("tests", has("quality", "tests")),
        ],
        [
            ("the factory caller workflow", has("factory", "caller workflow")),
            ("the gate .factory/check.sh", has("factory", "gate .factory/check.sh")),
            ("a project brain (docs/brain/DECISIONS.md)", has("factory", "project brain")),
        ],
        [
            (f"a successful deploy in the last {LIVE_WITHIN_DAYS} days, or a website URL on the repository", deployed or bool(repo.get("live_url") or repo.get("homepage"))),
        ],
        [
            ("automated dependency updates", has("delivery", "dependency updates automated")),
            (f"no pull request open over {OLD_PR_AFTER_DAYS} days", (repo.get("oldest_pr_days") or 0) <= OLD_PR_AFTER_DAYS),
            ("an audit of B- or better overall", overall is not None and overall >= 2.7),
            ("no audited department below C", bool(judged) and min(judged) >= 2.0),
        ],
    ]


def level_of(requirements: list[list[tuple[str, bool]]]) -> tuple[int, list[str]]:
    """The highest rung whose requirements, and those of every rung below, are met; and what the next one lacks."""
    level = 0
    for rung in requirements:
        if not all(met for _, met in rung):
            return level, [name for name, met in rung if not met]
        level += 1
    return level, []


def carried_audits(folder: Path | None) -> dict[str, dict[str, Any]]:
    """Audits rebuilt from a previous run's ``projects.json`` and ``departments.json``."""
    if folder is None or not (folder / "projects.json").is_file() or not (folder / "departments.json").is_file():
        return {}
    projects = json.loads((folder / "projects.json").read_text(encoding="utf-8"))
    departments = json.loads((folder / "departments.json").read_text(encoding="utf-8"))
    audits: dict[str, dict[str, Any]] = {}
    for row in projects:
        if not row.get("overall"):
            continue
        audits[row["name"]] = {
            "audited_at": row.get("audited_at"),
            "audited_sha": row.get("audited_sha") or "",
            "overall": row["overall"],
            "departments": {},
            "release": {"verdict": row.get("release"), "blockers": [b for b in str(row.get("blockers") or "").split(" | ") if b]},
            "next": [n for n in str(row.get("next") or "").split(" | ") if n],
            "stale": None,
        }
    for row in departments:
        if row["project"] in audits:
            audits[row["project"]]["departments"][row["department"]] = {"grade": row["grade"], "evidence": row["evidence"]}
    return audits


def build(report: dict[str, Any], carried: dict[str, dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """The four row sets, from one sweep report."""
    now = parse_time(report["generated_at"])
    hub = f"{report['owner']}/factory".lower()
    projects: list[dict[str, Any]] = []
    actions: list[dict[str, Any]] = []
    weekly: list[dict[str, Any]] = []
    departments: list[dict[str, Any]] = []

    for repo in report["repositories"]:
        if not repo.get("scorecard") or repo["full_name"].lower() == hub:
            continue  # the profile repository and the factory itself are not projects
        name = repo["name"]
        audit = repo.get("audit") or carried.get(name)
        level, lacking = level_of(level_requirements(repo, audit, now))
        delivery = repo.get("delivery") or {}
        labels = repo.get("factory_labels") or {}
        release = (audit or {}).get("release") or {}
        row: dict[str, Any] = {
            "name": name,
            "visibility": repo["visibility"],
            "what": repo.get("description") or "",
            "url": repo["url"],
            "live_url": repo.get("live_url") or repo.get("homepage") or "",
            "level": level,
            "level_name": LEVELS[level],
            "next_level": LEVELS[level + 1] if level + 1 < len(LEVELS) else "",
            "next_level_needs": " | ".join(lacking),
            "health": repo["health"],
            "ci": repo["ci"],
            "scorecard": (repo["scorecard"] or {}).get("score"),
            "commits_7d": repo.get("commits_7d") or 0,
            "commits_30d": repo.get("commits_30d") or 0,
            "merged_prs_30d": delivery.get("merged_prs"),
            "lead_hours": delivery.get("median_lead_hours"),
            "deploys_30d": delivery.get("deploys"),
            "last_deploy_at": delivery.get("last_deploy_at") or "",
            "run_fail_pct": None if delivery.get("run_fail_rate") is None else round(100 * delivery["run_fail_rate"]),
            "open_prs": repo.get("open_prs") or 0,
            "oldest_pr_days": repo.get("oldest_pr_days"),
            "proposals": labels.get("proposal", 0),
            "approved": labels.get("ready-for-agent", 0),
            "overall": (audit or {}).get("overall") or "",
            "audited_at": (audit or {}).get("audited_at") or "",
            "audited_sha": (audit or {}).get("audited_sha") or "",
            "audit_stale": "" if not audit or audit.get("stale") is None else ("yes" if audit["stale"] else "no"),
            "release": release.get("verdict") or "",
            "blockers": " | ".join(release.get("blockers") or []),
            "next": " | ".join((audit or {}).get("next") or []),
            "swept_at": report["generated_at"],
        }
        for department in DEPARTMENTS:
            entry = (audit or {}).get("departments", {}).get(department)
            row[department] = entry["grade"] if entry else ""
            if entry:
                departments.append({"project": name, "department": department, "grade": entry["grade"], "evidence": entry["evidence"]})
        projects.append(row)

        buckets = repo.get("commits_weekly") or []
        for index, count in enumerate(buckets):
            week_end = now - timedelta(days=7 * (len(buckets) - 1 - index))
            weekly.append({"project": name, "week_ending": week_end.strftime("%Y-%m-%d"), "commits": count})

        def act(kind: str, title: str, why: str, url: str, age: int | None, rank: int) -> None:
            actions.append({"key": f"{name}:{kind}:{len(actions)}", "project": name, "kind": kind, "title": title, "why": why, "url": url, "age_days": age, "rank": rank})

        if repo["ci"] == "failing":
            failed = next((w for w in repo.get("workflows", []) if w["conclusion"] != "success"), None)
            act("Red CI", f"{failed['name'] if failed else 'A workflow'} is failing on the default branch", "Nothing deploys while it is red", failed["url"] if failed else repo["url"], None, 0)
        for item in repo.get("needs_owner") or []:
            act("Needs you", item["title"], ", ".join(item["labels"]), item["url"], None, 1)
        for pull in repo.get("open_pr_list") or []:
            old = pull["age_days"] > OLD_PR_AFTER_DAYS
            draft = " (draft)" if pull.get("draft") else ""
            act("Pull request", pull["title"] + draft, f"Open {pull['age_days']} days" + (": review, merge or close" if old else ""), pull["url"], pull["age_days"], 2 if old else 3)
        if labels.get("proposal"):
            act("Proposals", f"{labels['proposal']} proposals to approve or close", "Label one ready-for-agent to have it built", f"{repo['url']}/issues?q=is%3Aopen+label%3Aproposal", None, 4)

    actions.sort(key=lambda a: (a["rank"], -(a["age_days"] or 0), a["project"]))
    projects.sort(key=lambda p: (p["level"], p["name"]))
    return {"projects": projects, "actions": actions, "weekly": weekly, "departments": departments}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--status", required=True, type=Path, help="status.json written by sweep.py")
    parser.add_argument("--out", required=True, type=Path, help="folder for the four JSON files")
    parser.add_argument("--carry", type=Path, default=None, help="folder of the previous files; audits missing from status.json are kept from it")
    args = parser.parse_args(argv)
    report = json.loads(args.status.read_text(encoding="utf-8"))
    rows = build(report, carried_audits(args.carry))
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in rows.items():
        (args.out / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{name}.json: {len(data)} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
