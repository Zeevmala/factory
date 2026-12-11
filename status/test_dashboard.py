"""Tests for the dashboard rows: the level ladder, the action queue and carried audits."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import dashboard

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)
AUDIT = {
    "audited_at": "2026-12-08T21:45:00Z",
    "audited_sha": "abc1234",
    "overall": "B+",
    "departments": {"web_app": {"grade": "A-", "evidence": "gate passes"}, "data_pipeline": {"grade": "n/a", "evidence": "none"}},
    "release": {"verdict": "ready", "blockers": []},
    "next": ["one", "two"],
}


def card(**missing: list[str]) -> dict[str, Any]:
    names = ("factory", "delivery", "quality", "momentum")
    return {"score": 80, "grade": "B", "departments": {n: {"score": 100, "grade": "A", "missing": missing.get(n, [])} for n in names}}


def repo(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "name": "demo",
        "full_name": "o/demo",
        "url": "https://example.test/o/demo",
        "visibility": "public",
        "health": "ok",
        "ci": "passing",
        "scorecard": card(),
        "delivery": {"deploys": 3, "last_deploy_at": "2026-12-10T00:00:00Z", "merged_prs": 2, "median_lead_hours": 5.0, "run_fail_rate": 0.1},
        "commits_weekly": [0, 2, 1],
        "open_pr_list": [],
        "needs_owner": [],
        "workflows": [],
        "factory_labels": {},
        "oldest_pr_days": None,
        "audit": {**AUDIT, "stale": False},
    }
    base.update(overrides)
    return base


def level(r: dict[str, Any]) -> tuple[int, list[str]]:
    return dashboard.level_of(dashboard.level_requirements(r, r.get("audit"), NOW))


class Levels(unittest.TestCase):
    def test_everything_in_place_is_maintained(self) -> None:
        self.assertEqual(level(repo()), (4, []))

    def test_red_ci_is_a_prototype_whatever_else_exists(self) -> None:
        self.assertEqual(level(repo(ci="failing")), (0, ["CI passing on the default branch"]))

    def test_a_gated_project_without_the_caller_is_told_so(self) -> None:
        got = level(repo(scorecard=card(factory=["caller workflow"])))
        self.assertEqual(got, (1, ["the factory caller workflow"]))

    def test_connected_but_never_deployed_is_not_live(self) -> None:
        self.assertEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}))[0], 2)

    def test_a_website_url_counts_as_live_where_deploys_cannot_be_seen(self) -> None:
        self.assertGreaterEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}, homepage="https://x.test"))[0], 3)

    def test_a_url_found_by_the_sweep_counts_as_live(self) -> None:
        self.assertGreaterEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}, live_url="https://x.test"))[0], 3)

    def test_an_old_deploy_is_not_live(self) -> None:
        self.assertEqual(level(repo(delivery={"last_deploy_at": "2026-06-01T00:00:00Z"}))[0], 2)

    def test_a_weak_department_keeps_a_live_project_from_maintained(self) -> None:
        audit = {**AUDIT, "departments": {"platform_delivery": {"grade": "D", "evidence": "x"}}}
        self.assertEqual(level(repo(audit=audit)), (3, ["no audited department below C"]))

    def test_no_audit_cannot_be_maintained(self) -> None:
        self.assertEqual(level(repo(audit=None))[0], 3)


class Rows(unittest.TestCase):
    def report(self, *repos: dict[str, Any]) -> dict[str, Any]:
        return {"generated_at": "2026-12-11T12:00:00Z", "owner": "o", "repositories": list(repos)}

    def test_red_ci_comes_first_then_old_pull_requests_then_proposals(self) -> None:
        r = repo(
            ci="failing",
            workflows=[{"name": "CI", "conclusion": "failure", "url": "https://example.test/run"}],
            open_pr_list=[
                {"number": 1, "title": "new", "age_days": 2, "url": "u1"},
                {"number": 2, "title": "old", "age_days": 30, "url": "u2", "draft": True},
            ],
            factory_labels={"proposal": 3},
        )
        kinds = [(a["kind"], a["title"]) for a in dashboard.build(self.report(r), {})["actions"]]
        self.assertEqual(kinds[0][0], "Red CI")
        self.assertEqual([k for k, _ in kinds[1:]], ["Pull request", "Pull request", "Proposals"])
        self.assertEqual(kinds[1][1], "old (draft)")

    def test_the_sweeps_live_url_is_the_projects_link(self) -> None:
        rows = dashboard.build(self.report(repo(live_url="https://site.test/")), {})
        self.assertEqual(rows["projects"][0]["live_url"], "https://site.test/")

    def test_the_factory_and_the_profile_repository_are_not_projects(self) -> None:
        rows = dashboard.build(self.report(repo(name="factory", full_name="o/factory"), repo(name="o", scorecard=None)), {})
        self.assertEqual(rows["projects"], [])

    def test_weeks_are_dated_oldest_first_ending_at_the_sweep(self) -> None:
        weeks = dashboard.build(self.report(repo()), {})["weekly"]
        self.assertEqual([(w["week_ending"], w["commits"]) for w in weeks], [("2026-11-27", 0), ("2026-12-04", 2), ("2026-12-11", 1)])

    def test_an_audit_missing_from_the_sweep_is_carried_from_the_previous_files(self) -> None:
        first = dashboard.build(self.report(repo()), {})
        with tempfile.TemporaryDirectory() as folder:
            for name in ("projects", "departments"):
                Path(folder, f"{name}.json").write_text(json.dumps(first[name]), encoding="utf-8")
            carried = dashboard.carried_audits(Path(folder))
        second = dashboard.build(self.report(repo(audit=None)), carried)
        self.assertEqual(second["projects"][0]["overall"], "B+")
        self.assertEqual(second["projects"][0]["next"], "one | two")
        self.assertEqual(second["departments"], first["departments"])
        self.assertEqual(second["projects"][0]["audit_stale"], "")


if __name__ == "__main__":
    unittest.main()
