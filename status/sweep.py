"""Sweep every repository an owner has on GitHub and write one status file.

Reads only: repository metadata, the latest commit, open issues and pull requests,
open milestones and the latest finished workflow run per workflow on the default
branch. Writes ``status.json`` (for dashboards) and ``STATUS.md`` (readable on
GitHub itself) into an output folder. Runs no project code.

All GitHub access goes through the ``gh`` CLI, so the token comes from ``GH_TOKEN``
and only public repositories are listed, because the output is published.

Usage::

    python status/sweep.py --owner Zeevmala --out out/
    python status/sweep.py --owner Zeevmala --out out/ --repo factory --repo solelot
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1
STALE_AFTER_DAYS = 45
COMMIT_PAGE_CAP = 100

FACTORY_CALLER_PATH = ".github/workflows/factory.yml"
FACTORY_LABELS: tuple[str, ...] = (
    "ready-for-agent",
    "ready-for-human",
    "needs-info",
    "review-pass",
    "review-block",
    "design-drift",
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


def latest_workflow_states(runs: list[dict[str, Any]]) -> list[WorkflowState]:
    """Keep the newest decided run per workflow. Skipped and cancelled runs decide nothing."""
    newest: dict[int, dict[str, Any]] = {}
    for run in runs:
        if run.get("conclusion") not in DECIDED_CONCLUSIONS:
            continue
        workflow_id = int(run["workflow_id"])
        kept = newest.get(workflow_id)
        if kept is None or parse_time(run["updated_at"]) > parse_time(kept["updated_at"]):
            newest[workflow_id] = run
    states = [
        WorkflowState(
            name=str(run.get("name") or run["workflow_id"]),
            conclusion=str(run["conclusion"]),
            finished_at=str(run["updated_at"]),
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


def sweep_repository(repo: dict[str, Any], now: datetime) -> RepoStatus:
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

    try:
        since = (now - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
        commits = gh_api(f"repos/{full_name}/commits?sha={branch}&since={since}&per_page={COMMIT_PAGE_CAP}")
        week_ago = now - timedelta(days=7)
        status.commits_30d = len(commits)
        status.commits_30d_capped = len(commits) >= COMMIT_PAGE_CAP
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
    except GitHubError as exc:
        status.errors.append(f"issues: {exc}")

    try:
        runs = gh_api(f"repos/{full_name}/actions/runs?branch={branch}&status=completed&per_page=50")
        status.workflows = latest_workflow_states(list(runs.get("workflow_runs", [])))
        status.ci = ci_verdict(status.workflows)
    except GitHubError as exc:
        status.errors.append(f"actions: {exc}")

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

    status.health, status.reasons = derive_health(status)
    return status


def build_report(owner: str, statuses: list[RepoStatus], now: datetime) -> dict[str, Any]:
    """Assemble the JSON document: metadata, totals, then repositories worst-first."""
    ordered = sorted(statuses, key=lambda s: (HEALTH_ORDER.index(s.health), s.name.lower()))
    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "owner": owner,
        "source": "GitHub REST API, read by status/sweep.py",
        "rules": {
            "stale_after_days": STALE_AFTER_DAYS,
            "needs_owner_labels": list(NEEDS_OWNER_LABELS),
            "failed_conclusions": sorted(FAILED_CONCLUSIONS),
        },
        "totals": {
            "repositories": len(ordered),
            "by_health": {h: sum(1 for s in ordered if s.health == h) for h in HEALTH_ORDER},
            "open_prs": sum(s.open_prs or 0 for s in ordered),
            "open_issues": sum(s.open_issues or 0 for s in ordered),
            "needs_owner": sum(len(s.needs_owner) for s in ordered),
            "commits_7d": sum(s.commits_7d or 0 for s in ordered),
        },
        "repositories": [asdict(s) for s in ordered],
    }


def _cell(value: Any) -> str:
    """Render one table cell; a pipe would end the cell early."""
    return "–" if value is None else str(value).replace("|", "\\|")


def render_markdown(report: dict[str, Any]) -> str:
    """Render the report as a Markdown page that reads well on GitHub mobile."""
    totals = report["totals"]
    lines = [
        "# Project status",
        "",
        f"Generated {report['generated_at']} by `status/sweep.py`. "
        f"{totals['repositories']} repositories, {totals['open_prs']} open pull requests, "
        f"{totals['needs_owner']} waiting for you.",
        "",
        "| Repository | Health | CI | PRs | Issues | Waiting | Commits 7d / 30d | Last push |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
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
                    _cell(repo["health"]),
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

    statuses = [sweep_repository(repo, now) for repo in repos]
    for status in statuses:
        note = f" ({'; '.join(status.errors)})" if status.errors else ""
        print(f"{status.full_name}: {status.health}{note}")
    if all(s.health == "unknown" for s in statuses):
        print("error: every repository failed to sweep", file=sys.stderr)
        return 1

    report = build_report(args.owner, statuses, now)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "status.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (args.out / "STATUS.md").write_text(render_markdown(report), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
