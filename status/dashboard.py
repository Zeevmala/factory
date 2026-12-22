"""Turn the sweep's ``status.json`` into the rows the project dashboard draws.

Writes four JSON files of flat rows: ``projects.json`` (one row per project),
``actions.json`` (what waits for the owner), ``weekly.json`` (commits per week) and
``departments.json`` (each project manager's release gate, one row per item). No
network: it only reshapes. Nothing here judges: the gate results are the project
manager's, copied by the sweep from its "Road to production" report.

Usage::

    python status/sweep.py --owner Zeevmala --out out/ [--repo NAME ...]
    python status/dashboard.py --status out/status.json --out dash/
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

DEPARTMENTS: tuple[str, ...] = tuple(
    str(d["id"])
    for d in json.loads(
        (Path(__file__).resolve().parent.parent / "evals" / "lib" / "departments.json").read_text(encoding="utf-8")
    )["departments"]
)
GATE_ORDER: tuple[str, ...] = ("fail", "unknown", "pass", "n/a")
REPORT_FRESH_DAYS = 7
LEVELS: tuple[str, ...] = ("Prototype", "Gated", "Connected", "Live", "Maintained")
LIVE_WITHIN_DAYS = 90
OLD_PR_AFTER_DAYS = 14


def worst(results: list[str]) -> str:
    """The result that decides a department: a fail outranks an unknown, which outranks a pass. Empty for none."""
    return min(results, key=GATE_ORDER.index) if results else ""


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def level_requirements(repo: dict[str, Any], now: datetime) -> list[list[tuple[str, bool]]]:
    """What each level above Prototype asks for, in order, as (requirement, met) pairs.

    A level is a rung, not a grade: it says how far a project is along the road every
    project takes (checked on every change, built by the factory, in front of readers,
    looked after), and what the next rung needs.
    """
    card = (repo.get("pieces") or {}).get("departments", {})

    def has(department: str, piece: str) -> bool:
        return department in card and piece not in card[department]["missing"]

    delivery = repo.get("delivery") or {}
    last_deploy = delivery.get("last_deploy_at")
    deployed = bool(last_deploy) and now - parse_time(last_deploy) <= timedelta(days=LIVE_WITHIN_DAYS)
    release = repo.get("release") or {}
    age = release.get("age_days")
    results = [row["result"] for row in release.get("gate", [])]
    return [
        [
            ("its own CI workflow", has("site", "own CI workflow")),
            ("CI passing on the default branch", repo.get("ci") == "passing"),
            ("tests", has("dev", "tests")),
        ],
        [
            ("the factory caller workflow", has("qa", "caller workflow")),
            ("the gate .factory/check.sh", has("qa", "gate .factory/check.sh")),
            ("a project brain (docs/brain/DECISIONS.md)", has("pm", "project brain")),
        ],
        [
            (f"a successful deploy in the last {LIVE_WITHIN_DAYS} days, or a website URL on the repository", deployed or bool(repo.get("live_url") or repo.get("homepage"))),
        ],
        [
            ("automated dependency updates", has("site", "dependency updates automated")),
            (f"no pull request open over {OLD_PR_AFTER_DAYS} days", (repo.get("oldest_pr_days") or 0) <= OLD_PR_AFTER_DAYS),
            (f"a project manager's report from the last {REPORT_FRESH_DAYS} days", age is not None and age <= REPORT_FRESH_DAYS),
            ("no release gate item failing", bool(results) and "fail" not in results),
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


def build(report: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """The four row sets, from one sweep report."""
    now = parse_time(report["generated_at"])
    hub = f"{report['owner']}/factory".lower()
    projects: list[dict[str, Any]] = []
    actions: list[dict[str, Any]] = []
    weekly: list[dict[str, Any]] = []
    departments: list[dict[str, Any]] = []

    for repo in report["repositories"]:
        if not repo.get("pieces") or repo["full_name"].lower() == hub:
            continue  # the profile repository and the factory itself are not projects
        name = repo["name"]
        level, lacking = level_of(level_requirements(repo, now))
        delivery = repo.get("delivery") or {}
        labels = repo.get("factory_labels") or {}
        release = repo.get("release") or {}
        gate = release.get("gate") or []
        row: dict[str, Any] = {
            "name": name,
            "visibility": repo["visibility"],
            "tier": repo.get("tier") or "resting",
            "what": repo.get("description") or "",
            "url": repo["url"],
            "live_url": repo.get("live_url") or repo.get("homepage") or "",
            "level": level,
            "level_name": LEVELS[level],
            "next_level": LEVELS[level + 1] if level + 1 < len(LEVELS) else "",
            "next_level_needs": " | ".join(lacking),
            "health": repo["health"],
            "ci": repo["ci"],
            "pieces": (repo["pieces"] or {}).get("score"),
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
            "release": release.get("verdict") or "",
            "release_updated_at": release.get("updated_at") or "",
            "release_url": release.get("url") or "",
            "gate_passed": sum(1 for g in gate if g["result"] == "pass"),
            "gate_items": len(gate),
            "blockers": " | ".join(g["item"] for g in gate if g["result"] in ("fail", "unknown")),
            "swept_at": report["generated_at"],
        }
        for department in DEPARTMENTS:
            row[department] = worst([g["result"] for g in gate if g["department"] == department])
        for g in gate:
            departments.append({"project": name, "department": g["department"] or "", "item": g["item"], "result": g["result"], "evidence": g["evidence"]})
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
    args = parser.parse_args(argv)
    report = json.loads(args.status.read_text(encoding="utf-8"))
    rows = build(report)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in rows.items():
        (args.out / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{name}.json: {len(data)} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
