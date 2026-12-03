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


if __name__ == "__main__":
    unittest.main()
