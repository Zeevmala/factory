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



NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)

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
        ".factory/evals.sh",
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


class Pieces(unittest.TestCase):
    def test_a_repository_with_every_piece_scores_100(self) -> None:
        pieces = sweep.build_pieces(active(), FULL)
        self.assertEqual(pieces["score"], 100)
        self.assertEqual(set(pieces["departments"]), {"pm", "dev", "qa", "site", "design"})
        self.assertNotIn("grade", pieces)

    def test_pieces_are_filed_under_departments_from_the_one_list(self) -> None:
        self.assertLessEqual(set(sweep.build_pieces(active(), FULL)["departments"]), set(sweep.load_departments()))

    def test_a_missing_piece_is_named_under_its_department(self) -> None:
        pieces = sweep.build_pieces(active(), FULL - {".github/workflows/factory.yml", ".factory/evals.sh"})
        self.assertEqual(pieces["departments"]["qa"]["missing"], ["caller workflow", "evals .factory/evals.sh"])
        self.assertEqual((pieces["departments"]["qa"]["have"], pieces["departments"]["qa"]["of"]), (3, 5))

    def test_the_factory_caller_is_not_the_projects_own_ci(self) -> None:
        paths = FULL - {".github/workflows/ci.yml", ".github/workflows/pages.yml"}
        self.assertIn("own CI workflow", sweep.build_pieces(active(), paths)["departments"]["site"]["missing"])

    def test_no_page_means_no_design_department_rather_than_a_failed_one(self) -> None:
        pieces = sweep.build_pieces(active(), frozenset({"README.md", "pyproject.toml", "tests/test_x.py"}))
        self.assertNotIn("design", pieces["departments"])

    def test_a_test_page_is_not_a_page(self) -> None:
        pieces = sweep.build_pieces(active(), frozenset({"README.md", "web/tests/index.html"}))
        self.assertNotIn("design", pieces["departments"])

    def test_no_manifest_means_no_lockfile_check(self) -> None:
        pieces = sweep.build_pieces(active(), frozenset({"README.md", "LICENSE", "test-x.js", "index.html"}))
        self.assertEqual(pieces["departments"]["dev"]["score"], 100)

    def test_an_old_pull_request_and_a_waiting_label_cost_project_management(self) -> None:
        repo = active(oldest_pr_days=26, needs_owner=[{"number": 1}])
        self.assertEqual(
            sweep.build_pieces(repo, FULL)["departments"]["pm"]["missing"],
            ["no pull request open over 14 days", "nothing waiting for the owner"],
        )

    def test_the_factory_itself_is_not_counted_on_adopting_the_factory(self) -> None:
        own = sweep.build_pieces(active(), FULL, uses_factory=False)["departments"]
        self.assertNotIn("qa", own)
        self.assertNotIn("project brain", [name for name in own["pm"]["missing"]])
        self.assertEqual(own["pm"]["of"], 6)

    def test_source_files_named_like_tests_only_count_when_they_are_tests(self) -> None:
        self.assertTrue(sweep._is_test("status/test_sweep.py"))
        self.assertTrue(sweep._is_test("test-smoke.js"))
        self.assertFalse(sweep._is_test("src/latest.ts"))
        self.assertFalse(sweep._is_test("test.html"))


REPORT = """RELEASE: BLOCKED

## In one line
Three depots are drawn in the wrong place.

## Release gate
| Item | Department | Result | Evidence |
| --- | --- | --- | --- |
| Gate | Development | pass | `bash .factory/check.sh` exits 0 |
| Spatial correctness | Spatial | **fail** | geo.depots: lat-lon-swapped 3 \\| of 41 |
| Design | design | PASS | design.home.a11y |
| Live | Platform | maybe | not checked |
| README | Somebody else | n/a | a library |
| not a row |

## Critical path
| Step | Owner | Result | Why |
| --- | --- | --- | --- |
| 1 | you | fail | this table is not the gate |
"""


class Release(unittest.TestCase):
    DEPARTMENTS = sweep.load_departments()

    def test_the_verdict_and_the_gate_rows_are_read(self) -> None:
        parsed = sweep.parse_pm_report(REPORT, self.DEPARTMENTS)
        self.assertEqual(parsed["verdict"], "blocked")
        self.assertEqual(
            [(g["item"], g["department"], g["result"]) for g in parsed["gate"]],
            [
                ("Gate", "dev", "pass"),
                ("Spatial correctness", "geo", "fail"),
                ("Design", "design", "pass"),
                ("Live", "site", "unknown"),
                ("README", None, "n/a"),
            ],
        )
        self.assertIn("lat-lon-swapped 3", parsed["gate"][1]["evidence"])

    def test_a_numbered_table_and_windows_line_endings_read_the_same(self) -> None:
        numbered = "RELEASE: READY\r\n\r\n## Release gate\r\n| # | Item | Department | Result | Evidence |\r\n| --- | --- | --- | --- | --- |\r\n| 1 | Gate | dev | pass | exit 0 |\r\n"
        parsed = sweep.parse_pm_report(numbered, self.DEPARTMENTS)
        self.assertEqual((parsed["verdict"], parsed["gate"]), ("ready", [{"item": "Gate", "department": "dev", "result": "pass", "evidence": "exit 0"}]))

    def test_a_report_without_a_verdict_line_is_not_a_report(self) -> None:
        self.assertIsNone(sweep.parse_pm_report("Road to production\n\nRELEASE: READY\n", self.DEPARTMENTS))
        self.assertIsNone(sweep.parse_pm_report("", self.DEPARTMENTS))

    def test_long_evidence_is_cut(self) -> None:
        body = "RELEASE: BLOCKED\n## Release gate\n| Gate | dev | fail | " + "x" * 900 + " |\n"
        self.assertEqual(len(sweep.parse_pm_report(body, self.DEPARTMENTS)["gate"][0]["evidence"]), sweep.EVIDENCE_LIMIT)

    def test_the_issue_gives_the_age_and_the_link(self) -> None:
        issue = {"body": REPORT, "updated_at": "2026-12-09T05:45:00Z", "html_url": "https://example.test/o/demo/issues/7"}
        release = sweep.release_from_issue(issue, self.DEPARTMENTS, NOW)
        self.assertEqual((release["verdict"], release["age_days"], release["url"]), ("blocked", 2, "https://example.test/o/demo/issues/7"))
        self.assertEqual(sweep.release_from_issue({"body": "hello"}, self.DEPARTMENTS, NOW)["verdict"], "unreadable")

    def test_the_report_reaches_the_page_and_nothing_is_graded(self) -> None:
        repo = active(tier="active")
        repo.pieces = sweep.build_pieces(repo, FULL)
        repo.release = sweep.release_from_issue({"body": REPORT, "updated_at": "2026-12-09T05:45:00Z", "html_url": "https://example.test/7"}, self.DEPARTMENTS, NOW)
        repo.health, repo.reasons = sweep.derive_health(repo)
        page = sweep.render_markdown(sweep.build_report("o", [repo], NOW))
        self.assertIn("| active | ok | blocked (2026-12-09) | 100% |", page)
        self.assertIn("**demo**: [blocked](https://example.test/7), 2 of 5 items pass", page)
        self.assertIn("- Spatial correctness (geo): fail. geo.depots: lat-lon-swapped 3", page)
        self.assertIn("- Live (site): unknown. not checked", page)
        self.assertNotIn("this table is not the gate", page)
        self.assertNotIn("Audit", page)

    def test_a_project_without_a_report_says_so(self) -> None:
        page = sweep.render_markdown(sweep.build_report("o", [active()], NOW))
        self.assertIn("| resting | unknown | no report |", page)


class Tiers(unittest.TestCase):
    def test_the_topic_decides_the_tier(self) -> None:
        self.assertEqual(sweep.tier_of(["maps", "factory-active"]), "active")
        self.assertEqual(sweep.tier_of(["maps"]), "resting")
        self.assertEqual(sweep.tier_of(None), "resting")

    def test_the_cap_comes_from_the_portfolio_file(self) -> None:
        import tempfile
        from pathlib import Path

        self.assertEqual(sweep.load_max_active(), 3)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "portfolio.json")
            path.write_text('{"max_active": 5}', encoding="utf-8")
            self.assertEqual(sweep.load_max_active(path), 5)
            path.write_text('{"max_active": "many"}', encoding="utf-8")
            self.assertEqual(sweep.load_max_active(path), sweep.DEFAULT_MAX_ACTIVE)
            self.assertEqual(sweep.load_max_active(Path(folder, "missing.json")), sweep.DEFAULT_MAX_ACTIVE)

    def test_under_the_cap_is_a_plain_count(self) -> None:
        report = sweep.build_report("o", [status(name="a", tier="active"), status(name="b")], NOW, max_active=3)
        self.assertEqual((report["totals"]["active"], report["totals"]["over_cap"]), (1, False))
        self.assertIn("1 active of at most 3.", sweep.render_markdown(report))

    def test_over_the_cap_is_said_first_and_plainly(self) -> None:
        repos = [status(name=n, tier="active") for n in "abcd"]
        report = sweep.build_report("o", repos, NOW, max_active=3)
        self.assertTrue(report["totals"]["over_cap"])
        self.assertIn("**4 projects are active and the cap is 3.**", sweep.render_markdown(report).splitlines()[2])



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
