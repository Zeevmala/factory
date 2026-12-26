"""Tests for the dashboard rows: the level ladder, the action queue and the pieces by department."""

from __future__ import annotations

import unittest
from datetime import datetime, timezone
from typing import Any

import dashboard

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)
def pieces(**missing: list[str]) -> dict[str, Any]:
    names = ("pm", "dev", "qa", "site")
    return {"score": 80, "departments": {n: {"score": 100, "have": 1, "of": 1, "missing": missing.get(n, [])} for n in names}}


def repo(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "name": "demo",
        "full_name": "o/demo",
        "url": "https://example.test/o/demo",
        "visibility": "public",
        "health": "ok",
        "ci": "passing",
        "pieces": pieces(),
        "delivery": {"deploys": 3, "last_deploy_at": "2026-12-10T00:00:00Z", "merged_prs": 2, "median_lead_hours": 5.0, "run_fail_rate": 0.1},
        "commits_weekly": [0, 2, 1],
        "open_pr_list": [],
        "needs_owner": [],
        "workflows": [],
        "factory_labels": {},
        "oldest_pr_days": None,
    }
    base.update(overrides)
    return base


def level(r: dict[str, Any]) -> tuple[int, list[str]]:
    return dashboard.level_of(dashboard.level_requirements(r, NOW))


class Levels(unittest.TestCase):
    def test_everything_in_place_is_maintained(self) -> None:
        self.assertEqual(level(repo()), (4, []))

    def test_red_ci_is_a_prototype_whatever_else_exists(self) -> None:
        self.assertEqual(level(repo(ci="failing")), (0, ["CI passing on the default branch"]))

    def test_a_gated_project_without_the_caller_is_told_so(self) -> None:
        got = level(repo(pieces=pieces(qa=["caller workflow"])))
        self.assertEqual(got, (1, ["the factory caller workflow"]))

    def test_connected_but_never_deployed_is_not_live(self) -> None:
        self.assertEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}))[0], 2)

    def test_a_website_url_counts_as_live_where_deploys_cannot_be_seen(self) -> None:
        self.assertGreaterEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}, homepage="https://x.test"))[0], 3)

    def test_a_url_found_by_the_sweep_counts_as_live(self) -> None:
        self.assertGreaterEqual(level(repo(delivery={"deploys": None, "last_deploy_at": None}, live_url="https://x.test"))[0], 3)

    def test_an_old_deploy_is_not_live(self) -> None:
        self.assertEqual(level(repo(delivery={"last_deploy_at": "2026-06-01T00:00:00Z"}))[0], 2)

    def test_an_old_pull_request_keeps_a_live_project_from_maintained(self) -> None:
        self.assertEqual(level(repo(oldest_pr_days=30)), (3, ["no pull request open over 14 days"]))

    def test_no_dependency_updates_keeps_a_live_project_from_maintained(self) -> None:
        got = level(repo(pieces=pieces(site=["dependency updates automated"])))
        self.assertEqual(got, (3, ["automated dependency updates"]))

    def test_a_release_report_is_not_asked_for(self) -> None:
        names = [name for rung in dashboard.level_requirements(repo(), NOW) for name, _ in rung]
        self.assertFalse([n for n in names if "report" in n or "release gate" in n])


class Rows(unittest.TestCase):
    def report(self, *repos: dict[str, Any]) -> dict[str, Any]:
        return {"generated_at": "2026-12-11T12:00:00Z", "owner": "o", "repositories": list(repos)}

    def test_red_ci_comes_first_then_what_waits_then_old_pull_requests(self) -> None:
        r = repo(
            ci="failing",
            workflows=[{"name": "CI", "conclusion": "failure", "url": "https://example.test/run"}],
            open_pr_list=[
                {"number": 1, "title": "new", "age_days": 2, "url": "u1"},
                {"number": 2, "title": "old", "age_days": 30, "url": "u2", "draft": True},
            ],
            needs_owner=[{"number": 9, "title": "blocked", "kind": "pr", "labels": ["review-block"], "url": "u9"}],
            factory_labels={"review-block": 1},
        )
        kinds = [(a["kind"], a["title"]) for a in dashboard.build(self.report(r))["actions"]]
        self.assertEqual([k for k, _ in kinds], ["Red CI", "Needs you", "Pull request", "Pull request"])
        self.assertEqual(kinds[2][1], "old (draft)")

    def test_the_sweeps_live_url_is_the_projects_link(self) -> None:
        rows = dashboard.build(self.report(repo(live_url="https://site.test/")))
        self.assertEqual(rows["projects"][0]["live_url"], "https://site.test/")

    def test_the_factory_and_the_profile_repository_are_not_projects(self) -> None:
        rows = dashboard.build(self.report(repo(name="factory", full_name="o/factory"), repo(name="o", pieces=None)))
        self.assertEqual(rows["projects"], [])

    def test_weeks_are_dated_oldest_first_ending_at_the_sweep(self) -> None:
        weeks = dashboard.build(self.report(repo()))["weekly"]
        self.assertEqual([(w["week_ending"], w["commits"]) for w in weeks], [("2026-11-27", 0), ("2026-12-04", 2), ("2026-12-11", 1)])

    def test_a_project_row_carries_each_departments_share_of_pieces(self) -> None:
        row = dashboard.build(self.report(repo()))["projects"][0]
        self.assertEqual({d: row[d] for d in dashboard.DEPARTMENTS}, {"pm": 100, "dev": 100, "qa": 100, "data": None, "geo": None, "design": None, "site": 100, "ml": None})
        for gone in ("tier", "release", "gate_items", "blockers", "proposals", "approved", "overall"):
            self.assertNotIn(gone, row)

    def test_every_counted_department_is_a_row_that_names_what_is_missing(self) -> None:
        card = pieces(qa=["caller workflow", "evals .factory/evals.sh"])
        card["departments"]["qa"].update(score=60, have=3, of=5)
        rows = dashboard.build(self.report(repo(pieces=card)))["departments"]
        self.assertEqual([r["department"] for r in rows], ["pm", "dev", "qa", "site"])
        self.assertEqual(rows[2], {"project": "demo", "department": "qa", "have": 3, "of": 5, "score": 60, "missing": "caller workflow | evals .factory/evals.sh"})


if __name__ == "__main__":
    unittest.main()
