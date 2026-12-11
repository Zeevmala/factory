"""Tests for the parts of the sweep that decide something: run selection, health, rendering."""

from __future__ import annotations

import unittest
from datetime import datetime, timezone
from typing import Any

import sweep


def run(workflow_id: int, conclusion: str, updated_at: str, name: str = "ci") -> dict[str, Any]:
    """A workflow run as the API returns it, cut down to the fields the sweep reads."""
    return {
        "workflow_id": workflow_id,
        "name": name,
        "conclusion": conclusion,
        "updated_at": updated_at,
        "html_url": f"https://example.test/runs/{workflow_id}/{updated_at}",
    }


def status(**overrides: Any) -> sweep.RepoStatus:
    """A healthy repository, with the given fields replaced."""
    base = sweep.RepoStatus(
        name="demo",
        full_name="o/demo",
        url="https://example.test/o/demo",
        visibility="public",
        default_branch="main",
        days_since_push=1,
    )
    for key, value in overrides.items():
        setattr(base, key, value)
    return base


class LatestWorkflowStates(unittest.TestCase):
    def test_newest_run_per_workflow_wins_whatever_the_order(self) -> None:
        runs = [
            run(1, "failure", "2026-11-01T00:00:00Z"),
            run(1, "success", "2026-11-03T00:00:00Z"),
            run(1, "failure", "2026-11-02T00:00:00Z"),
        ]
        states = sweep.latest_workflow_states(runs)
        self.assertEqual([s.conclusion for s in states], ["success"])

    def test_an_old_run_touched_later_does_not_hide_a_newer_failure(self) -> None:
        old = {**run(1, "success", "2026-12-09T09:12:50Z"), "run_started_at": "2026-07-16T22:16:14Z"}
        new = {**run(1, "failure", "2026-11-30T21:45:00Z"), "run_started_at": "2026-11-30T21:40:53Z"}
        self.assertEqual(sweep.ci_verdict(sweep.latest_workflow_states([old, new])), "failing")

    def test_cancelled_and_skipped_runs_do_not_hide_a_failure(self) -> None:
        runs = [
            run(1, "cancelled", "2026-11-05T00:00:00Z"),
            run(1, "skipped", "2026-11-04T00:00:00Z"),
            run(1, "failure", "2026-11-03T00:00:00Z"),
        ]
        self.assertEqual(sweep.ci_verdict(sweep.latest_workflow_states(runs)), "failing")

    def test_one_failing_workflow_among_passing_ones_is_failing(self) -> None:
        runs = [run(1, "success", "2026-11-03T00:00:00Z", "build"), run(2, "timed_out", "2026-11-03T00:00:00Z", "e2e")]
        self.assertEqual(sweep.ci_verdict(sweep.latest_workflow_states(runs)), "failing")

    def test_no_runs_is_none_not_passing(self) -> None:
        self.assertEqual(sweep.ci_verdict(sweep.latest_workflow_states([])), "none")


class DeriveHealth(unittest.TestCase):
    def test_quiet_recent_repository_is_ok(self) -> None:
        self.assertEqual(sweep.derive_health(status()), ("ok", []))

    def test_failing_ci_outranks_waiting_labels_and_keeps_both_reasons(self) -> None:
        failed = sweep.WorkflowState("ci", "failure", "2026-11-03T00:00:00Z", "u")
        health, reasons = sweep.derive_health(status(workflows=[failed], factory_labels={"review-block": 2}))
        self.assertEqual(health, "failing")
        self.assertEqual(len(reasons), 2)

    def test_label_waiting_for_owner_is_attention(self) -> None:
        health, reasons = sweep.derive_health(status(factory_labels={"needs-info": 1}))
        self.assertEqual(health, "attention")
        self.assertIn("needs-info", reasons[0])

    def test_ready_for_agent_alone_is_not_attention(self) -> None:
        self.assertEqual(sweep.derive_health(status(factory_labels={"ready-for-agent": 3}))[0], "ok")

    def test_stale_boundary_is_strictly_greater(self) -> None:
        self.assertEqual(sweep.derive_health(status(days_since_push=sweep.STALE_AFTER_DAYS))[0], "ok")
        self.assertEqual(sweep.derive_health(status(days_since_push=sweep.STALE_AFTER_DAYS + 1))[0], "stale")

    def test_incomplete_sweep_is_unknown_not_ok(self) -> None:
        health, reasons = sweep.derive_health(status(errors=["actions: HTTP 403"]))
        self.assertEqual(health, "unknown")
        self.assertIn("HTTP 403", reasons[0])

    def test_incomplete_sweep_does_not_mask_a_known_problem(self) -> None:
        health, _ = sweep.derive_health(status(errors=["milestones: HTTP 500"], factory_labels={"review-block": 1}))
        self.assertEqual(health, "attention")


class Report(unittest.TestCase):
    def test_worst_first_and_markdown_escapes_pipes(self) -> None:
        now = datetime(2026, 11, 30, tzinfo=timezone.utc)
        good = status(name="a|b", health="ok", open_prs=1, open_issues=2)
        bad = status(name="zzz", health="failing", reasons=["workflow 'ci' last ended in failure"])
        report = sweep.build_report("o", [good, bad], now)
        self.assertEqual([r["name"] for r in report["repositories"]], ["zzz", "a|b"])
        self.assertEqual(report["totals"]["by_health"]["failing"], 1)
        markdown = sweep.render_markdown(report)
        self.assertIn("a\\|b", markdown)
        self.assertIn("## Why", markdown)



FULL = frozenset(
    {
        ".github/workflows/factory.yml",
        ".github/workflows/ci.yml",
        ".github/workflows/pages.yml",
        ".github/dependabot.yml",
        ".factory/check.sh",
        ".factory/setup.sh",
        ".factory/allowed-tools.txt",
        ".factory/review-checklist.md",
        "docs/brain/DECISIONS.md",
        "docs/designs/SITEMAP.md",
        "CLAUDE.md",
        "README.md",
        "LICENSE",
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        "index.html",
        "src/map.test.ts",
        "design/cartowolf/tokens.css",
        "public/manifest.webmanifest",
        "public/icons/icon-192.png",
        "public/fonts/plex.woff2",
    }
)


def active(**overrides: Any) -> sweep.RepoStatus:
    return status(ci="passing", commits_30d=10, homepage="https://example.test", live_url="https://example.test", **overrides)


class LiveUrl(unittest.TestCase):
    def test_the_website_field_wins(self) -> None:
        self.assertEqual(sweep.live_url_of("https://a.test", "see https://b.test", "https://c.test"), "https://a.test")

    def test_a_url_in_the_description_is_used_without_trailing_punctuation(self) -> None:
        self.assertEqual(sweep.live_url_of(None, "Live map (https://b.test/app/).", None), "https://b.test/app/")

    def test_github_pages_is_the_last_resort(self) -> None:
        self.assertEqual(sweep.live_url_of(None, "A map of things", "https://o.github.io/r/"), "https://o.github.io/r/")

    def test_nothing_known_is_none(self) -> None:
        self.assertIsNone(sweep.live_url_of(None, None, None))


class Scorecard(unittest.TestCase):
    def test_a_repository_with_every_piece_scores_100(self) -> None:
        card = sweep.build_scorecard(active(), FULL)
        self.assertEqual((card["score"], card["grade"]), (100, "A"))
        self.assertEqual(set(card["departments"]), {"factory", "delivery", "quality", "momentum", "design"})

    def test_a_missing_piece_is_named(self) -> None:
        card = sweep.build_scorecard(active(), FULL - {".github/workflows/factory.yml"})
        self.assertEqual(card["departments"]["factory"]["missing"], ["caller workflow"])

    def test_the_factory_caller_is_not_the_projects_own_ci(self) -> None:
        paths = FULL - {".github/workflows/ci.yml", ".github/workflows/pages.yml"}
        self.assertIn("own CI workflow", sweep.build_scorecard(active(), paths)["departments"]["delivery"]["missing"])

    def test_no_page_means_no_design_department_rather_than_a_failed_one(self) -> None:
        card = sweep.build_scorecard(active(), frozenset({"README.md", "pyproject.toml", "tests/test_x.py"}))
        self.assertNotIn("design", card["departments"])

    def test_a_test_page_is_not_a_page(self) -> None:
        card = sweep.build_scorecard(active(), frozenset({"README.md", "web/tests/index.html"}))
        self.assertNotIn("design", card["departments"])

    def test_no_manifest_means_no_lockfile_check(self) -> None:
        card = sweep.build_scorecard(active(), frozenset({"README.md", "LICENSE", "test-x.js", "index.html"}))
        self.assertEqual(card["departments"]["quality"]["score"], 100)

    def test_an_old_pull_request_and_a_waiting_label_cost_momentum(self) -> None:
        repo = active(oldest_pr_days=26, needs_owner=[{"number": 1}])
        self.assertEqual(sweep.build_scorecard(repo, FULL)["departments"]["momentum"]["score"], 50)

    def test_the_factory_itself_is_not_graded_on_adopting_the_factory(self) -> None:
        self.assertNotIn("factory", sweep.build_scorecard(active(), FULL, uses_factory=False)["departments"])

    def test_grade_floors(self) -> None:
        self.assertEqual([sweep.grade_for(n) for n in (100, 90, 89, 75, 60, 40, 39, 0)], list("AABBCDFF"))

    def test_source_files_named_like_tests_only_count_when_they_are_tests(self) -> None:
        self.assertTrue(sweep._is_test("status/test_sweep.py"))
        self.assertTrue(sweep._is_test("test-smoke.js"))
        self.assertFalse(sweep._is_test("src/latest.ts"))
        self.assertFalse(sweep._is_test("test.html"))


class Audits(unittest.TestCase):
    AUDIT = {
        "audited_at": "2026-12-08T00:00:00Z",
        "audited_sha": "abc1234def",
        "overall": "B",
        "departments": {"web_app": {"grade": "A", "evidence": "gate passes"}},
    }

    def write(self, folder: str, name: str, data: Any) -> None:
        import json
        from pathlib import Path

        Path(folder, name).write_text(json.dumps(data), encoding="utf-8")

    def test_a_well_formed_audit_loads_and_a_malformed_one_is_skipped(self) -> None:
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as folder:
            self.write(folder, "Demo.json", self.AUDIT)
            self.write(folder, "bad.json", {**self.AUDIT, "overall": "Z"})
            self.write(folder, "worse.json", ["not", "an", "audit"])
            self.assertEqual(list(sweep.load_audits(Path(folder))), ["demo"])

    def test_no_folder_is_no_audits(self) -> None:
        self.assertEqual(sweep.load_audits(None), {})

    def test_an_audit_of_the_current_head_is_fresh(self) -> None:
        repo = status(last_commit={"sha": "abc1234"})
        sweep.attach_audit(repo, self.AUDIT)
        self.assertFalse(repo.audit["stale"])

    def test_an_audit_of_an_older_commit_is_stale(self) -> None:
        repo = status(last_commit={"sha": "fff0000"})
        sweep.attach_audit(repo, self.AUDIT)
        self.assertTrue(repo.audit["stale"])

    def test_grades_and_audit_reach_the_page(self) -> None:
        repo = active(last_commit={"sha": "fff0000"})
        repo.scorecard = sweep.build_scorecard(repo, FULL)
        sweep.attach_audit(repo, self.AUDIT)
        repo.health, repo.reasons = sweep.derive_health(repo)
        page = sweep.render_markdown(sweep.build_report("o", [repo], datetime(2026, 12, 8, tzinfo=timezone.utc)))
        self.assertIn("| A (100) | B* (2026-12-08) |", page)
        self.assertIn("web_app: A. gate passes", page)



NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)


class Trend(unittest.TestCase):
    def test_commits_fall_into_weeks_oldest_first(self) -> None:
        dates = [
            datetime(2026, 12, 11, 9, 0, tzinfo=timezone.utc),
            datetime(2026, 12, 5, 9, 0, tzinfo=timezone.utc),
            datetime(2026, 12, 4, 9, 0, tzinfo=timezone.utc),
            datetime(2026, 10, 1, 9, 0, tzinfo=timezone.utc),
        ]
        self.assertEqual(sweep.weekly_buckets(dates, NOW, weeks=3), [0, 1, 2])

    def test_no_commits_is_a_flat_line_of_the_right_length(self) -> None:
        self.assertEqual(sweep.weekly_buckets([], NOW), [0] * sweep.TREND_WEEKS)


class Delivery(unittest.TestCase):
    def test_deploys_and_fail_rate_count_only_the_window(self) -> None:
        runs = [
            run(1, "success", "2026-12-10T00:00:00Z", "Deploy to Pages"),
            run(1, "success", "2026-10-01T00:00:00Z", "Deploy to Pages"),
            run(2, "failure", "2026-12-09T00:00:00Z", "CI"),
            run(2, "success", "2026-12-08T00:00:00Z", "CI"),
            run(2, "cancelled", "2026-12-07T00:00:00Z", "CI"),
        ]
        got = sweep.delivery_from_runs(runs, NOW)
        self.assertEqual((got["deploys"], got["runs"], got["run_fail_rate"]), (1, 3, 0.33))
        self.assertEqual(got["last_deploy_at"], "2026-12-10T00:00:00Z")

    def test_a_failed_deploy_is_not_a_deploy(self) -> None:
        got = sweep.delivery_from_runs([run(1, "failure", "2026-12-10T00:00:00Z", "pages build")], NOW)
        self.assertEqual((got["deploys"], got["last_deploy_at"]), (0, None))

    def test_no_runs_has_no_fail_rate(self) -> None:
        self.assertIsNone(sweep.delivery_from_runs([], NOW)["run_fail_rate"])

    def test_no_workflow_named_for_deploying_is_unknown_not_zero(self) -> None:
        self.assertIsNone(sweep.delivery_from_runs([run(2, "success", "2026-12-08T00:00:00Z", "Web CI")], NOW)["deploys"])

    def test_median_lead_time_of_recently_merged_pull_requests(self) -> None:
        pulls = [
            {"created_at": "2026-12-09T00:00:00Z", "merged_at": "2026-12-09T02:00:00Z"},
            {"created_at": "2026-12-01T00:00:00Z", "merged_at": "2026-12-02T00:00:00Z"},
            {"created_at": "2026-12-01T00:00:00Z", "merged_at": None},
            {"created_at": "2026-09-01T00:00:00Z", "merged_at": "2026-09-02T00:00:00Z"},
        ]
        self.assertEqual(sweep.lead_time_from_pulls(pulls, NOW), {"merged_prs": 2, "median_lead_hours": 13.0})

    def test_nothing_merged_has_no_lead_time(self) -> None:
        self.assertEqual(sweep.lead_time_from_pulls([], NOW), {"merged_prs": 0, "median_lead_hours": None})

if __name__ == "__main__":
    unittest.main()
