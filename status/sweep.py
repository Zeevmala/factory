"""Sweep every repository an owner has on GitHub and write one status file.

Reads only: repository metadata and topics, the latest commit, open issues and pull
requests (the project manager's "Road to production" report among them), open milestones,
the latest finished workflow run per workflow on the default branch, and the file list of
the default branch (names only, for the pieces). Writes ``status.json`` (for dashboards)
and ``STATUS.md`` (readable on GitHub itself) into an output folder. Runs no project code.

All GitHub access goes through the ``gh`` CLI, so the token comes from ``GH_TOKEN``
and only public repositories are listed, because the output is published.

Usage::

    python status/sweep.py --owner Zeevmala --out out/
    python status/sweep.py --owner Zeevmala --out out/ --repo factory --repo solelot

The sweep counts and never judges. **Pieces** are arithmetic: which parts a repository
has and whether its numbers move, filed under the department that owns them. The one
judgement of a project is its project manager's release gate; the sweep copies that
report's verdict and gate table in as **release**, so the roll-up needs no second grader.
A project's **tier** comes from its topics: ``factory-active`` marks the few projects
where scheduled agents run, and ``brain/portfolio.json`` caps how many there may be.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 4
STALE_AFTER_DAYS = 45
COMMIT_PAGE_CAP = 100
OLD_PR_AFTER_DAYS = 14
TREND_WEEKS = 8
DELIVERY_WINDOW_DAYS = 30
DEPLOY_WORDS: tuple[str, ...] = ("pages", "deploy", "release")
QUIET_AFTER_DAYS = 14
FACTORY_ROOT = Path(__file__).resolve().parent.parent
DEPARTMENTS_FILE = FACTORY_ROOT / "evals" / "lib" / "departments.json"
PORTFOLIO_FILE = FACTORY_ROOT / "brain" / "portfolio.json"
DEFAULT_MAX_ACTIVE = 3
ACTIVE_TOPIC = "factory-active"
TIERS: tuple[str, ...] = ("active", "resting")
PM_REPORT_LABEL = "pm-report"
GATE_RESULTS: tuple[str, ...] = ("fail", "unknown", "pass", "n/a")
VERDICT_LINE = re.compile(r"^RELEASE: (READY|BLOCKED)\s*$")
EVIDENCE_LIMIT = 300

FACTORY_CALLER_PATH = ".github/workflows/factory.yml"
FACTORY_LABELS: tuple[str, ...] = (
    "proposal",
    "ready-for-agent",
    "ready-for-human",
    "needs-info",
    "review-pass",
    "review-block",
    "design-drift",
    "release-ready",
    "release-blocked",
)
NEEDS_OWNER_LABELS: tuple[str, ...] = ("ready-for-human", "review-block", "needs-info", "design-drift")
FAILED_CONCLUSIONS: frozenset[str] = frozenset({"failure", "timed_out", "startup_failure"})
DECIDED_CONCLUSIONS: frozenset[str] = FAILED_CONCLUSIONS | {"success"}

HEALTH_ORDER: tuple[str, ...] = ("failing", "attention", "stale", "ok", "unknown")


class GitHubError(RuntimeError):
    """A ``gh api`` call failed. Carries the endpoint and gh's own message."""


@dataclass(frozen=True)
class WorkflowState:
    """Latest finished run of one workflow on the default branch."""

    name: str
    conclusion: str
    finished_at: str
    url: str


@dataclass(frozen=True)
class Milestone:
    """One open milestone and how far along it is."""

    title: str
    open_issues: int
    closed_issues: int
    percent_done: int
    due_on: str | None
    url: str


@dataclass
class RepoStatus:
    """Everything the dashboard shows for one repository."""

    name: str
    full_name: str
    url: str
    visibility: str
    default_branch: str
    pushed_at: str | None = None
    days_since_push: int | None = None
    last_commit: dict[str, str] | None = None
    commits_7d: int | None = None
    commits_30d: int | None = None
    commits_30d_capped: bool = False
    open_issues: int | None = None
    open_prs: int | None = None
    factory_connected: bool | None = None
    factory_labels: dict[str, int] = field(default_factory=dict)
    needs_owner: list[dict[str, Any]] = field(default_factory=list)
    workflows: list[WorkflowState] = field(default_factory=list)
    ci: str = "unknown"
    milestones: list[Milestone] = field(default_factory=list)
    health: str = "unknown"
    reasons: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    homepage: str | None = None
    description: str | None = None
    live_url: str | None = None
    oldest_pr_days: int | None = None
    open_pr_list: list[dict[str, Any]] = field(default_factory=list)
    commits_weekly: list[int] = field(default_factory=list)
    delivery: dict[str, Any] = field(default_factory=dict)
    pieces: dict[str, Any] | None = None
    tier: str = "resting"
    release: dict[str, Any] | None = None


def gh_api(endpoint: str, *, paginate: bool = False) -> Any:
    """Call ``gh api`` and return the decoded JSON.

    With ``paginate`` the pages are merged into one list. Raises ``GitHubError``
    on any non-zero exit, including 404.
    """
    cmd = ["gh", "api", "-H", "Accept: application/vnd.github+json", endpoint]
    if paginate:
        cmd += ["--paginate", "--slurp"]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        message = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or ["no message"]
        raise GitHubError(f"{endpoint}: {message[0]}")
    data = json.loads(proc.stdout) if proc.stdout.strip() else None
    if paginate and isinstance(data, list):
        merged: list[Any] = []
        for page in data:
            if isinstance(page, list):
                merged.extend(page)
            else:
                merged.append(page)
        return merged
    return data


def gh_exists(endpoint: str) -> bool:
    """True if the endpoint answers, False on 404. Other failures raise."""
    proc = subprocess.run(["gh", "api", "--silent", endpoint], capture_output=True, text=True, check=False)
    if proc.returncode == 0:
        return True
    if "404" in proc.stderr:
        return False
    raise GitHubError(f"{endpoint}: {proc.stderr.strip().splitlines()[-1] if proc.stderr.strip() else 'failed'}")


def parse_time(value: str) -> datetime:
    """Parse a GitHub ISO-8601 timestamp as an aware UTC datetime."""
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def list_repositories(owner: str) -> list[dict[str, Any]]:
    """Public repositories the owner owns, minus forks and archives. This endpoint never returns private ones."""
    repos = gh_api(f"users/{owner}/repos?type=owner&per_page=100&sort=pushed", paginate=True)
    return [r for r in repos if not r.get("fork") and not r.get("archived")]


def started(run: dict[str, Any]) -> str:
    """When a run started. ``updated_at`` is no use for ordering: GitHub bumps it months later,
    for example when the run's logs expire, which once let a July success hide a November failure."""
    return str(run.get("run_started_at") or run.get("created_at") or run["updated_at"])


def latest_workflow_states(runs: list[dict[str, Any]]) -> list[WorkflowState]:
    """Keep the newest decided run per workflow. Skipped and cancelled runs decide nothing."""
    newest: dict[int, dict[str, Any]] = {}
    for run in runs:
        if run.get("conclusion") not in DECIDED_CONCLUSIONS:
            continue
        workflow_id = int(run["workflow_id"])
        kept = newest.get(workflow_id)
        if kept is None or parse_time(started(run)) > parse_time(started(kept)):
            newest[workflow_id] = run
    states = [
        WorkflowState(
            name=str(run.get("name") or run["workflow_id"]),
            conclusion=str(run["conclusion"]),
            finished_at=started(run),
            url=str(run["html_url"]),
        )
        for run in newest.values()
    ]
    return sorted(states, key=lambda s: s.name.lower())


def ci_verdict(workflows: list[WorkflowState]) -> str:
    """``failing`` if any workflow's latest run failed, ``passing`` if all passed, ``none`` if no runs."""
    if not workflows:
        return "none"
    if any(w.conclusion in FAILED_CONCLUSIONS for w in workflows):
        return "failing"
    return "passing"


def weekly_buckets(dates: list[datetime], now: datetime, weeks: int = TREND_WEEKS) -> list[int]:
    """Commits per 7-day window, oldest first; the last bucket is the 7 days ending now."""
    buckets = [0] * weeks
    for when in dates:
        age_weeks = (now - when).days // 7
        if 0 <= age_weeks < weeks:
            buckets[weeks - 1 - age_weeks] += 1
    return buckets


def is_deploy(name: str) -> bool:
    """True for a workflow whose name says it publishes the site or a release."""
    lowered = name.lower()
    return any(word in lowered for word in DEPLOY_WORDS)


def delivery_from_runs(runs: list[dict[str, Any]], now: datetime) -> dict[str, Any]:
    """How the default branch delivered in the window: deploys, when the last one was, and how often a run failed.

    A deploy is a successful run of a workflow named for deploying. The fail rate is
    over decided runs of every workflow, so it reads as "how often does main break".
    """
    since = now - timedelta(days=DELIVERY_WINDOW_DAYS)
    decided = [r for r in runs if r.get("conclusion") in DECIDED_CONCLUSIONS]
    recent = [r for r in decided if parse_time(started(r)) >= since]
    deploys = [r for r in decided if r["conclusion"] == "success" and is_deploy(str(r.get("name") or ""))]
    recent_deploys = [r for r in deploys if parse_time(started(r)) >= since]
    failed = sum(1 for r in recent if r["conclusion"] in FAILED_CONCLUSIONS)
    return {
        "window_days": DELIVERY_WINDOW_DAYS,
        # None, not 0, where no workflow is named for deploying: the repository may deploy
        # from a job inside another workflow, which this cannot see.
        "deploys": len(recent_deploys) if any(is_deploy(str(r.get("name") or "")) for r in runs) else None,
        "last_deploy_at": max((started(r) for r in deploys), default=None),
        "runs": len(recent),
        "run_fail_rate": round(failed / len(recent), 2) if recent else None,
    }


def lead_time_from_pulls(pulls: list[dict[str, Any]], now: datetime) -> dict[str, Any]:
    """Pull requests merged in the window and the median hours from opening to merge."""
    since = now - timedelta(days=DELIVERY_WINDOW_DAYS)
    hours = sorted(
        (parse_time(p["merged_at"]) - parse_time(p["created_at"])).total_seconds() / 3600
        for p in pulls
        if p.get("merged_at") and parse_time(p["merged_at"]) >= since
    )
    if not hours:
        return {"merged_prs": 0, "median_lead_hours": None}
    middle = len(hours) // 2
    median = hours[middle] if len(hours) % 2 else (hours[middle - 1] + hours[middle]) / 2
    return {"merged_prs": len(hours), "median_lead_hours": round(median, 1)}


def derive_health(status: RepoStatus) -> tuple[str, list[str]]:
    """Reduce one repository's facts to a health word and the reasons behind it.

    Order of severity: ``failing`` (CI red on the default branch), ``attention``
    (something is waiting for the owner), ``stale`` (no push for
    ``STALE_AFTER_DAYS``), ``ok``. ``unknown`` when the sweep could not read enough.
    """
    reasons: list[str] = []
    level = "ok"

    def raise_to(candidate: str) -> None:
        nonlocal level
        if HEALTH_ORDER.index(candidate) < HEALTH_ORDER.index(level):
            level = candidate

    for workflow in status.workflows:
        if workflow.conclusion in FAILED_CONCLUSIONS:
            reasons.append(f"workflow '{workflow.name}' last ended in {workflow.conclusion}")
            raise_to("failing")

    for label in NEEDS_OWNER_LABELS:
        count = status.factory_labels.get(label, 0)
        if count:
            reasons.append(f"{count} open with label {label}")
            raise_to("attention")

    if status.days_since_push is not None and status.days_since_push > STALE_AFTER_DAYS:
        reasons.append(f"no push for {status.days_since_push} days")
        raise_to("stale")

    if status.errors and level == "ok":
        return "unknown", [f"sweep incomplete: {e}" for e in status.errors]
    return level, reasons


def load_departments(path: Path = DEPARTMENTS_FILE) -> dict[str, str]:
    """Department ids and their names, from the one list every part of the factory reads."""
    listed = json.loads(path.read_text(encoding="utf-8"))["departments"]
    return {str(d["id"]): str(d["name"]) for d in listed}


def load_max_active(path: Path = PORTFOLIO_FILE) -> int:
    """How many projects may be active at once. The default when the file is missing or says nothing usable."""
    try:
        value = json.loads(path.read_text(encoding="utf-8")).get("max_active")
    except (OSError, ValueError, AttributeError):
        return DEFAULT_MAX_ACTIVE
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else DEFAULT_MAX_ACTIVE


def tier_of(topics: list[str] | None) -> str:
    """``active`` for a repository that carries the active topic, ``resting`` for every other."""
    return "active" if ACTIVE_TOPIC in (topics or []) else "resting"


def parse_pm_report(body: str, departments: dict[str, str]) -> dict[str, Any] | None:
    """The verdict and the gate table of a project manager's report, or None when it has no verdict line.

    The report is written by an agent, so nothing here trusts its shape: a row that does not
    have the four columns is skipped, a department that is not in the list is kept as None,
    and a result that is not one of the four words counts as ``unknown``.
    """
    lines = body.replace("\r\n", "\n").split("\n")
    verdict = VERDICT_LINE.match(lines[0]) if lines else None
    if verdict is None:
        return None
    by_name = {name.lower(): dept for dept, name in departments.items()} | {dept: dept for dept in departments}
    gate: list[dict[str, Any]] = []
    in_gate = False
    for line in lines[1:]:
        if line.startswith("## "):
            in_gate = line[3:].strip().lower() == "release gate"
            continue
        if not in_gate or not line.lstrip().startswith("|"):
            continue
        cells = [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
        if len(cells) >= 5 and cells[0].rstrip(".").isdigit():
            cells = cells[1:]
        if len(cells) < 4 or not cells[0].strip("-: ") or cells[0].lower() in {"item", "#"}:
            continue
        result = cells[2].lower().strip("*`_ ")
        gate.append(
            {
                "item": cells[0].strip("*`_ ")[:80],
                "department": by_name.get(cells[1].lower().strip("*`_ ")),
                "result": result if result in GATE_RESULTS else "unknown",
                "evidence": " | ".join(cells[3:])[:EVIDENCE_LIMIT],
            }
        )
    return {"verdict": verdict[1].lower(), "gate": gate}


def release_from_issue(issue: dict[str, Any], departments: dict[str, str], now: datetime) -> dict[str, Any]:
    """What the roll-up keeps of a "Road to production" issue: verdict, age, link and gate rows."""
    parsed = parse_pm_report(str(issue.get("body") or ""), departments)
    updated = issue.get("updated_at")
    return {
        "verdict": parsed["verdict"] if parsed else "unreadable",
        "updated_at": updated,
        "age_days": (now - parse_time(str(updated))).days if updated else None,
        "url": str(issue.get("html_url") or ""),
        "gate": parsed["gate"] if parsed else [],
    }


def _has(paths: frozenset[str], *suffixes: str) -> bool:
    """True if any path is, or ends with ``/`` plus, one of the given names."""
    return any(p == s or p.endswith("/" + s) for p in paths for s in suffixes)


def _is_test(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    if not name.endswith((".js", ".mjs", ".ts", ".tsx", ".jsx", ".py")):
        return False
    stem = name.rsplit(".", 1)[0]
    return (
        ".test" in name
        or ".spec" in name
        or stem.startswith(("test_", "test-"))
        or stem.endswith("_test")
    )


def build_pieces(status: RepoStatus, paths: frozenset[str], *, uses_factory: bool = True) -> dict[str, Any]:
    """Count what can be counted: yes/no checks, filed under the department that owns each piece.

    A check that does not apply to the repository (a design piece where there is no page)
    is left out, not failed, and a department with nothing countable is absent. The score
    of a department is the share of its pieces that are there; the overall score is the
    mean of the departments. ``uses_factory`` is False for the factory repository itself,
    which has no caller to install. This says a piece exists and a number moves. It does
    not say the piece is good: that is the project manager's release gate.
    """
    workflows = {p for p in paths if p.startswith(".github/workflows/") and p.endswith((".yml", ".yaml"))}
    own_workflows = workflows - {FACTORY_CALLER_PATH}
    has_page = any(p.endswith("index.html") and "/test" not in p and "node_modules" not in p for p in paths)
    has_manifest = _has(paths, "package.json", "pyproject.toml")
    deploy = any(
        word in w.rsplit("/", 1)[-1].lower() for w in own_workflows for word in ("pages", "deploy", "release")
    ) or _has(paths, "vercel.json", "firebase.json", "netlify.toml", ".nojekyll")

    factory_pieces: dict[str, list[tuple[str, bool]]] = {
        "qa": [
            ("caller workflow", FACTORY_CALLER_PATH in paths),
            ("gate .factory/check.sh", ".factory/check.sh" in paths),
            ("setup and tool list", {".factory/setup.sh", ".factory/allowed-tools.txt"} <= paths),
            ("review checklist", ".factory/review-checklist.md" in paths),
            ("evals .factory/evals.sh", ".factory/evals.sh" in paths),
        ],
        "pm": [
            ("project brain", "docs/brain/DECISIONS.md" in paths),
            ("design documents", any(p.startswith("docs/designs/") for p in paths)),
            ("CLAUDE.md", "CLAUDE.md" in paths),
        ],
    }
    departments: dict[str, list[tuple[str, bool]]] = {
        "pm": [
            ("README", "README.md" in paths),
            ("licence", _has(paths, "LICENSE", "LICENSE.md", "LICENSE.txt")),
            (f"pushed within {QUIET_AFTER_DAYS} days", status.days_since_push is not None and status.days_since_push <= QUIET_AFTER_DAYS),
            ("4 or more commits in 30 days", (status.commits_30d or 0) >= 4),
            (f"no pull request open over {OLD_PR_AFTER_DAYS} days", (status.oldest_pr_days or 0) <= OLD_PR_AFTER_DAYS),
            ("nothing waiting for the owner", not status.needs_owner),
        ],
        "dev": [
            ("tests", any(_is_test(p) for p in paths)),
        ],
        "qa": [],
        "site": [
            ("own CI workflow", bool(own_workflows)),
            ("CI passing on the default branch", status.ci == "passing"),
            ("deploy target configured", deploy),
            ("live URL on the repository", bool(status.live_url)),
            ("dependency updates automated", _has(paths, "dependabot.yml", "renovate.json")),
        ],
    }
    if uses_factory:
        for name, checks in factory_pieces.items():
            departments[name] = checks + departments[name]
    if has_manifest:
        departments["dev"] += [
            ("lockfile", _has(paths, "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "uv.lock", "poetry.lock")),
            ("lint or type configuration", any(
                p.rsplit("/", 1)[-1].startswith(("eslint.config", ".eslintrc", "tsconfig", "ruff.toml", "mypy.ini", "pyproject.toml"))
                for p in paths
            )),
        ]
    if has_page:
        departments["design"] = [
            ("Cartowolf tokens", any("cartowolf" in p.lower() or p.endswith("design/tokens.css") for p in paths)),
            ("web app manifest", any(p.rsplit("/", 1)[-1] in {"manifest.json", "manifest.webmanifest", "site.webmanifest"} for p in paths)),
            ("icons", any("/icons/" in "/" + p or "favicon" in p for p in paths)),
            ("self-hosted fonts", any(p.endswith((".woff2", ".pbf")) for p in paths)),
        ]

    result: dict[str, Any] = {}
    for name, checks in departments.items():
        if not checks:
            continue
        result[name] = {
            "score": round(100 * sum(ok for _, ok in checks) / len(checks)),
            "have": sum(ok for _, ok in checks),
            "of": len(checks),
            "missing": [label for label, ok in checks if not ok],
        }
    overall = round(sum(d["score"] for d in result.values()) / len(result))
    return {"score": overall, "departments": result}


URL_IN_TEXT = re.compile(r"https?://[^\s<>()\[\]\"']+")


def live_url_of(homepage: str | None, description: str | None, pages_url: str | None) -> str | None:
    """Where the project can be seen: the repository's website field, else the first URL in its
    description, else its GitHub Pages address. Many repositories put the site in the description."""
    if homepage:
        return homepage
    match = URL_IN_TEXT.search(description or "")
    if match:
        return match.group(0).rstrip(".,;:!?")
    return pages_url or None


def sweep_repository(
    repo: dict[str, Any], now: datetime, hub: str = "", departments: dict[str, str] | None = None
) -> RepoStatus:
    """Collect one repository. A failed call is recorded in ``errors``; the rest still runs."""
    full_name = str(repo["full_name"])
    branch = str(repo["default_branch"])
    status = RepoStatus(
        name=str(repo["name"]),
        full_name=full_name,
        url=str(repo["html_url"]),
        visibility=str(repo.get("visibility") or ("private" if repo.get("private") else "public")),
        default_branch=branch,
        pushed_at=repo.get("pushed_at"),
    )
    if status.pushed_at:
        status.days_since_push = (now - parse_time(status.pushed_at)).days
    status.homepage = str(repo.get("homepage") or "").strip() or None
    status.description = str(repo.get("description") or "").strip()[:200] or None
    pages_url = None
    if repo.get("has_pages") and not status.homepage:
        # The Pages API knows a custom domain. Where it cannot be read, the default project
        # address is the best guess; that is not a failed sweep, so nothing goes in errors.
        owner, _, name = full_name.partition("/")
        try:
            pages_url = str(gh_api(f"repos/{full_name}/pages").get("html_url") or "") or None
        except GitHubError:
            pages_url = f"https://{owner.lower()}.github.io/{name}/"
    status.live_url = live_url_of(status.homepage, status.description, pages_url)

    topics = repo.get("topics")
    if topics is None:
        try:
            topics = gh_api(f"repos/{full_name}").get("topics")
        except GitHubError as exc:
            status.errors.append(f"topics: {exc}")
    status.tier = tier_of(topics)

    try:
        since = (now - timedelta(days=7 * TREND_WEEKS)).strftime("%Y-%m-%dT%H:%M:%SZ")
        trend = gh_api(f"repos/{full_name}/commits?sha={branch}&since={since}&per_page={COMMIT_PAGE_CAP}")
        dates = [parse_time(c["commit"]["committer"]["date"]) for c in trend]
        status.commits_weekly = weekly_buckets(dates, now)
        month_ago = now - timedelta(days=30)
        commits = [c for c, when in zip(trend, dates) if when >= month_ago]
        week_ago = now - timedelta(days=7)
        status.commits_30d = len(commits)
        status.commits_30d_capped = len(trend) >= COMMIT_PAGE_CAP
        status.commits_7d = sum(1 for c in commits if parse_time(c["commit"]["committer"]["date"]) >= week_ago)
        head = commits[0] if commits else (gh_api(f"repos/{full_name}/commits?sha={branch}&per_page=1") or [None])[0]
        if head:
            status.last_commit = {
                "sha": str(head["sha"])[:7],
                "date": str(head["commit"]["committer"]["date"]),
                "message": str(head["commit"]["message"]).splitlines()[0][:120],
                "url": str(head["html_url"]),
            }
    except GitHubError as exc:
        status.errors.append(f"commits: {exc}")

    try:
        items = gh_api(f"repos/{full_name}/issues?state=open&per_page=100", paginate=True)
        status.open_prs = sum(1 for i in items if "pull_request" in i)
        status.open_issues = len(items) - status.open_prs
        pr_ages = [(now - parse_time(i["created_at"])).days for i in items if "pull_request" in i and i.get("created_at")]
        status.oldest_pr_days = max(pr_ages, default=None)
        status.open_pr_list = [
            {
                "number": int(i["number"]),
                "title": str(i["title"])[:120],
                "age_days": (now - parse_time(i["created_at"])).days,
                "draft": bool(i.get("draft")),
                "author": str((i.get("user") or {}).get("login") or ""),
                "url": str(i["html_url"]),
            }
            for i in items
            if "pull_request" in i and i.get("created_at")
        ]
        counts = {label: 0 for label in FACTORY_LABELS}
        for item in items:
            names = {str(label["name"]) for label in item.get("labels", [])}
            for label in FACTORY_LABELS:
                if label in names:
                    counts[label] += 1
            waiting = sorted(names.intersection(NEEDS_OWNER_LABELS))
            if waiting:
                status.needs_owner.append(
                    {
                        "number": int(item["number"]),
                        "title": str(item["title"])[:120],
                        "kind": "pr" if "pull_request" in item else "issue",
                        "labels": waiting,
                        "url": str(item["html_url"]),
                    }
                )
        status.factory_labels = {label: n for label, n in counts.items() if n}
        report = next(
            (
                i
                for i in items
                if "pull_request" not in i and PM_REPORT_LABEL in {str(label["name"]) for label in i.get("labels", [])}
            ),
            None,
        )
        if report is not None:
            status.release = release_from_issue(report, departments if departments is not None else load_departments(), now)
    except GitHubError as exc:
        status.errors.append(f"issues: {exc}")

    try:
        runs = gh_api(f"repos/{full_name}/actions/runs?branch={branch}&status=completed&per_page=100")
        all_runs = list(runs.get("workflow_runs", []))
        status.workflows = latest_workflow_states(all_runs)
        status.ci = ci_verdict(status.workflows)
        status.delivery.update(delivery_from_runs(all_runs, now))
    except GitHubError as exc:
        status.errors.append(f"actions: {exc}")

    try:
        pulls = gh_api(f"repos/{full_name}/pulls?state=closed&sort=updated&direction=desc&per_page=50")
        status.delivery.update(lead_time_from_pulls(pulls, now))
    except GitHubError as exc:
        status.errors.append(f"pulls: {exc}")

    try:
        for m in gh_api(f"repos/{full_name}/milestones?state=open&per_page=100"):
            total = int(m["open_issues"]) + int(m["closed_issues"])
            status.milestones.append(
                Milestone(
                    title=str(m["title"]),
                    open_issues=int(m["open_issues"]),
                    closed_issues=int(m["closed_issues"]),
                    percent_done=round(100 * int(m["closed_issues"]) / total) if total else 0,
                    due_on=m.get("due_on"),
                    url=str(m["html_url"]),
                )
            )
    except GitHubError as exc:
        status.errors.append(f"milestones: {exc}")

    try:
        status.factory_connected = gh_exists(f"repos/{full_name}/contents/{FACTORY_CALLER_PATH}?ref={branch}")
    except GitHubError as exc:
        status.errors.append(f"factory caller: {exc}")

    try:
        tree = gh_api(f"repos/{full_name}/git/trees/{branch}?recursive=1")
        paths = frozenset(str(e["path"]) for e in tree.get("tree", []) if e.get("type") == "blob")
        # The profile repository (owner/owner) is a README, not a project: no pieces.
        if status.name.lower() != full_name.split("/")[0].lower():
            status.pieces = build_pieces(status, paths, uses_factory=full_name.lower() != hub.lower())
        if tree.get("truncated"):
            status.errors.append("tree: file list truncated by GitHub; pieces may undercount")
    except GitHubError as exc:
        status.errors.append(f"tree: {exc}")

    status.health, status.reasons = derive_health(status)
    return status


def build_report(
    owner: str, statuses: list[RepoStatus], now: datetime, max_active: int = DEFAULT_MAX_ACTIVE
) -> dict[str, Any]:
    """Assemble the JSON document: metadata, totals, then repositories worst-first."""
    ordered = sorted(statuses, key=lambda s: (HEALTH_ORDER.index(s.health), s.name.lower()))
    active = sum(1 for s in ordered if s.tier == "active")
    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "owner": owner,
        "source": "GitHub REST API, read by status/sweep.py",
        "rules": {
            "stale_after_days": STALE_AFTER_DAYS,
            "needs_owner_labels": list(NEEDS_OWNER_LABELS),
            "failed_conclusions": sorted(FAILED_CONCLUSIONS),
            "active_topic": ACTIVE_TOPIC,
            "max_active": max_active,
        },
        "totals": {
            "repositories": len(ordered),
            "by_health": {h: sum(1 for s in ordered if s.health == h) for h in HEALTH_ORDER},
            "open_prs": sum(s.open_prs or 0 for s in ordered),
            "open_issues": sum(s.open_issues or 0 for s in ordered),
            "needs_owner": sum(len(s.needs_owner) for s in ordered),
            "commits_7d": sum(s.commits_7d or 0 for s in ordered),
            "active": active,
            "over_cap": active > max_active,
        },
        "repositories": [asdict(s) for s in ordered],
    }


def _cell(value: Any) -> str:
    """Render one table cell; a pipe would end the cell early."""
    return "–" if value is None else str(value).replace("|", "\\|")


def _pieces_cell(pieces: dict[str, Any] | None) -> str | None:
    return f"{pieces['score']}%" if pieces else None


def _release_cell(release: dict[str, Any] | None) -> str:
    if not release:
        return "no report"
    return f"{release['verdict']} ({str(release.get('updated_at') or '')[:10] or 'undated'})"


def render_markdown(report: dict[str, Any]) -> str:
    """Render the report as a Markdown page that reads well on GitHub mobile."""
    totals = report["totals"]
    cap = report["rules"]["max_active"]
    if totals["over_cap"]:
        active = f"**{totals['active']} projects are active and the cap is {cap}.** Rest one before anything new is proposed."
    else:
        active = f"{totals['active']} active of at most {cap}."
    lines = [
        "# Project status",
        "",
        f"Generated {report['generated_at']} by `status/sweep.py`. "
        f"{totals['repositories']} repositories, {totals['open_prs']} open pull requests, "
        f"{totals['needs_owner']} waiting for you. {active}",
        "",
        "| Repository | Tier | Health | Release | Pieces | CI | PRs | Issues | Waiting | Commits 7d / 30d | Last push |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for repo in report["repositories"]:
        commits_30d = repo["commits_30d"]
        if commits_30d is not None and repo["commits_30d_capped"]:
            commits_30d = f"{commits_30d}+"
        lines.append(
            "| "
            + " | ".join(
                [
                    f"[{_cell(repo['name'])}]({repo['url']})",
                    _cell(repo["tier"]),
                    _cell(repo["health"]),
                    _cell(_release_cell(repo.get("release"))),
                    _cell(_pieces_cell(repo.get("pieces"))),
                    _cell(repo["ci"]),
                    _cell(repo["open_prs"]),
                    _cell(repo["open_issues"]),
                    _cell(len(repo["needs_owner"])),
                    f"{_cell(repo['commits_7d'])} / {_cell(commits_30d)}",
                    _cell((repo["pushed_at"] or "")[:10] or None),
                ]
            )
            + " |"
        )
    judged = [r for r in report["repositories"] if r.get("release")]
    if judged:
        lines += ["", "## Release gate", "", "What each project manager's latest report says, copied, not judged again."]
        for repo in judged:
            release = repo["release"]
            open_rows = [row for row in release["gate"] if row["result"] in ("fail", "unknown")]
            passed = sum(1 for row in release["gate"] if row["result"] == "pass")
            lines += ["", f"**{repo['name']}**: [{release['verdict']}]({release['url']}), {passed} of {len(release['gate'])} items pass", ""]
            lines += [
                f"- {_cell(row['item'])} ({row['department'] or 'no department'}): {row['result']}. {_cell(row['evidence'])}"
                for row in open_rows
            ] or ["- nothing failing or unknown"]
    counted = [r for r in report["repositories"] if r.get("pieces")]
    if counted:
        lines += ["", "## Pieces"]
        for repo in counted:
            lines += ["", f"**{repo['name']}**", ""]
            for name, dept in repo["pieces"]["departments"].items():
                missing = f": missing {', '.join(dept['missing'])}" if dept["missing"] else ""
                lines.append(f"- {name}: {dept['have']} of {dept['of']}{missing}")
    flagged = [r for r in report["repositories"] if r["reasons"]]
    if flagged:
        lines += ["", "## Why"]
        for repo in flagged:
            lines += ["", f"**{repo['name']}** ({repo['health']})", ""]
            lines += [f"- {reason}" for reason in repo["reasons"]]
            lines += [f"- [{i['kind']} #{i['number']}]({i['url']}) {i['title']}" for i in repo["needs_owner"]]
    lines += [
        "",
        "Health: `failing` = a workflow's latest run on the default branch failed; "
        "`attention` = something carries a label that waits for you; "
        f"`stale` = no push for more than {report['rules']['stale_after_days']} days. "
        f"Tier: `active` = the repository carries the topic `{report['rules']['active_topic']}`, so scheduled agents run there; "
        "`resting` = every other, where only what you start runs. "
        "Release: the verdict of the project manager's latest report, with its date; the only judgement on this page. "
        "Pieces: counted by the sweep (parts present, numbers moving), by department; it says a piece exists, not that it is good. "
        "Public repositories only; private ones are left out on purpose.",
        "",
    ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    """Run the sweep. Exit 1 when no repository could be listed or every one failed."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--owner", required=True, help="GitHub user whose repositories are swept")
    parser.add_argument("--out", required=True, type=Path, help="folder for status.json and STATUS.md")
    parser.add_argument(
        "--repo",
        action="append",
        default=[],
        metavar="NAME",
        help="sweep only this repository of the owner (repeatable); default is every public one",
    )
    parser.add_argument(
        "--hub",
        default=os.environ.get("GITHUB_REPOSITORY", ""),
        metavar="OWNER/NAME",
        help="the factory repository itself, which has no caller to install (default: $GITHUB_REPOSITORY)",
    )
    args = parser.parse_args(argv)

    now = datetime.now(timezone.utc)
    try:
        if args.repo:
            repos = [gh_api(f"repos/{args.owner}/{name}") for name in args.repo]
        else:
            repos = list_repositories(args.owner)
    except GitHubError as exc:
        print(f"error: could not list repositories: {exc}", file=sys.stderr)
        return 1
    if not repos:
        print(f"error: no readable repositories for {args.owner}", file=sys.stderr)
        return 1

    departments = load_departments()
    # Each repository is a handful of independent API calls; four at a time keeps a run short
    # and well inside GitHub's secondary rate limits.
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(lambda repo: sweep_repository(repo, now, args.hub, departments), repos))
    for status in statuses:
        note = f" ({'; '.join(status.errors)})" if status.errors else ""
        print(f"{status.full_name}: {status.health}{note}")
    if all(s.health == "unknown" for s in statuses):
        print("error: every repository failed to sweep", file=sys.stderr)
        return 1

    report = build_report(args.owner, statuses, now, load_max_active())
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "status.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (args.out / "STATUS.md").write_text(render_markdown(report), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
