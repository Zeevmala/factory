"""Tests for the Python eval tools: the results contract, the result check and the model record check.

Run from the repository root:  python3 -m unittest discover -s evals/py -p 'test_*.py'
"""

from __future__ import annotations

import copy
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import model_check
import result_check
import results

HERE = Path(__file__).resolve().parent

GOOD_RESULT = {
    "schema": "factory-result/1",
    "task": "water and land, 10 m",
    "question": "transfer",
    "dataset": {"name": "coast-chips-v2", "uri": "https://example.org/coast-chips-v2.parquet", "checksum": "sha256:abc"},
    "split": {"method": "spatial-block", "detail": "25 km blocks, 20 % held out", "test_samples": 1840},
    "metric": {"name": "f1", "higher_is_better": True, "margin": 0.01},
    "baseline": {"name": "NDWI threshold", "value": 0.871},
    "runs": [{"seed": 1, "value": 0.912}, {"seed": 2, "value": 0.909}, {"seed": 3, "value": 0.915}],
}

GOOD_MODEL = {
    "type": "Feature",
    "stac_version": "1.1.0",
    "stac_extensions": ["https://stac-extensions.github.io/mlm/v1.6.0/schema.json", "https://stac-extensions.github.io/file/v2.1.0/schema.json"],
    "id": "coast-classifier-v1",
    "properties": {
        "mlm:name": "coast-classifier",
        "mlm:architecture": "logistic regression on foundation-model embeddings",
        "mlm:tasks": ["semantic-segmentation"],
        "mlm:input": [
            {
                "name": "sentinel-2 l2a",
                "bands": ["B02", "B03", "B04", "B08"],
                "input": {"shape": [-1, 4, 256, 256], "dim_order": ["batch", "bands", "height", "width"], "data_type": "float32"},
                "value_scaling": [{"type": "z-score", "mean": 0.12, "stddev": 0.05}],
            }
        ],
        "mlm:output": [
            {
                "name": "water-land",
                "tasks": ["semantic-segmentation"],
                "result": {"shape": [-1, 256, 256], "dim_order": ["batch", "height", "width"], "data_type": "uint8"},
            }
        ],
    },
    "assets": {
        "weights": {
            "href": "https://example.org/models/coast-classifier-v1.joblib",
            "roles": ["mlm:model", "mlm:weights"],
            "mlm:artifact_type": "joblib",
            "file:checksum": "1220abc",
        }
    },
}


class ResultsContract(unittest.TestCase):
    def test_a_check_has_the_shape_the_node_tools_write(self) -> None:
        check = results.make_check("ml.result", "pass", value=0.91, threshold="beats baseline", evidence="x")
        self.assertEqual(list(check), ["id", "department", "kind", "status", "value", "threshold", "evidence"])
        self.assertEqual((check["department"], check["kind"]), ("ml", "regression"))

    def test_a_malformed_check_is_refused(self) -> None:
        for bad in (("result", "pass"), ("xx.result", "pass"), ("ml.result", "maybe"), ("ML.Result", "pass")):
            with self.assertRaises(ValueError):
                results.make_check(*bad)
        with self.assertRaises(ValueError):
            results.make_check("ml.result", "pass", value=float("nan"))
        with self.assertRaises(ValueError):
            results.make_check("ml.result", "pass", kind="sometimes")

    def test_the_departments_are_the_ones_the_node_tools_accept(self) -> None:
        source = (HERE.parent / "lib" / "results.mjs").read_text(encoding="utf-8")
        listed = re.search(r"DEPARTMENTS = Object\.freeze\(\[(.*?)\]\)", source)
        if listed is None:
            self.skipTest("results.mjs no longer lists the departments inline")
        self.assertEqual(tuple(re.findall(r'"([a-z]+)"', listed.group(1))), results.DEPARTMENTS)

    def test_record_replaces_a_check_with_the_same_id(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "nested" / "evals.json"
            results.record(out, [results.make_check("ml.result", "fail", evidence="first")])
            written = results.record(out, [results.make_check("ml.result", "pass", evidence="second"), results.make_check("geo.mask", "skip")])
            self.assertEqual([(c["id"], c["status"]) for c in written["checks"]], [("ml.result", "pass"), ("geo.mask", "skip")])
            self.assertRegex(written["generated_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
            self.assertFalse(out.with_name("evals.json.tmp").exists())

    def test_a_file_of_another_shape_is_refused(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "evals.json"
            out.write_text('{"schema": "something-else", "checks": []}', encoding="utf-8")
            with self.assertRaises(ValueError):
                results.load(out)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_the_node_report_reads_what_python_wrote(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "evals.json"
            results.record(out, [results.make_check("ml.result", "fail", value=0.8, threshold="beats baseline", evidence="gain too small")])
            subprocess.run(["node", str(HERE.parent / "bin" / "record.mjs"), "--id", "geo.total", "--status", "pass", "--out", str(out)], check=True, capture_output=True)
            report = subprocess.run(["node", str(HERE.parent / "bin" / "evals-report.mjs"), str(out), "--strict"], capture_output=True, text=True)
            self.assertEqual(report.returncode, 1)
            self.assertIn("`ml.result` | regression | **FAIL**", report.stdout)
            self.assertIn("`geo.total` | regression | pass", report.stdout)


class ResultCheck(unittest.TestCase):
    def judge(self, **changes: object) -> tuple[bool, str]:
        record_data = copy.deepcopy(GOOD_RESULT)
        for path, value in changes.items():
            target = record_data
            *parents, leaf = path.split("__")
            for key in parents:
                target = target[key]
            target[leaf] = value
        ok, _, _, evidence = result_check.judge(record_data)
        return ok, evidence

    def test_a_result_that_beats_its_baseline_on_held_out_blocks_passes(self) -> None:
        ok, mean, threshold, evidence = result_check.judge(GOOD_RESULT)
        self.assertTrue(ok, evidence)
        self.assertAlmostEqual(mean, 0.912)
        self.assertIn("NDWI threshold", threshold)
        self.assertIn("spatial-block split, 1840 test samples, question: transfer", evidence)

    def test_a_random_split_never_passes(self) -> None:
        ok, evidence = self.judge(split__method="random")
        self.assertFalse(ok)
        self.assertIn("memory of a place", evidence)

    def test_the_split_has_to_answer_the_question(self) -> None:
        self.assertFalse(self.judge(question="map-accuracy")[0])
        self.assertTrue(self.judge(question="map-accuracy", split__method="probability-sample")[0])
        self.assertFalse(self.judge(question="change")[0])
        self.assertTrue(self.judge(question="change", split__method="spatial-temporal")[0])
        self.assertIn("question must be one of", self.judge(question="how good is it")[1])

    def test_one_run_is_not_a_result(self) -> None:
        ok, evidence = self.judge(runs=[{"seed": 1, "value": 0.95}])
        self.assertFalse(ok)
        self.assertIn("at least 3 seeds", evidence)

    def test_repeated_seeds_are_not_repeats(self) -> None:
        ok, evidence = self.judge(runs=[{"seed": 1, "value": 0.91}, {"seed": 1, "value": 0.91}, {"seed": 1, "value": 0.91}])
        self.assertFalse(ok)
        self.assertIn("seeds repeat", evidence)

    def test_a_gain_below_the_margin_fails(self) -> None:
        ok, evidence = self.judge(baseline__value=0.91)
        self.assertFalse(ok)
        self.assertIn("does not beat the baseline", evidence)

    def test_a_gain_inside_the_noise_fails(self) -> None:
        ok, evidence = self.judge(metric__margin=0.0, runs=[{"seed": 1, "value": 0.80}, {"seed": 2, "value": 0.95}, {"seed": 3, "value": 0.89}])
        self.assertFalse(ok)
        self.assertIn("not told apart from noise", evidence)

    def test_lower_is_better_is_read_the_right_way_round(self) -> None:
        rmse = {"metric": {"name": "rmse_m", "higher_is_better": False, "margin": 0.5}, "baseline__value": 12.0,
                "runs": [{"seed": 1, "value": 8.1}, {"seed": 2, "value": 8.4}, {"seed": 3, "value": 7.9}]}
        self.assertTrue(self.judge(**rmse)[0])
        self.assertFalse(self.judge(**{**rmse, "baseline__value": 6.0})[0])

    def test_a_trained_baseline_brings_its_own_spread(self) -> None:
        noisy = {"baseline": {"name": "random forest", "runs": [{"seed": 1, "value": 0.80}, {"seed": 2, "value": 0.99}, {"seed": 3, "value": 0.85}]}}
        ok, evidence = self.judge(**noisy)
        self.assertFalse(ok)
        self.assertIn("noise", evidence)

    def test_missing_pieces_are_named(self) -> None:
        self.assertIn("test_samples", self.judge(split__test_samples=0)[1])
        self.assertIn("dataset.name", self.judge(dataset={})[1])
        self.assertIn("baseline needs a name", self.judge(baseline={})[1])
        self.assertIn("schema is", self.judge(schema="other/1")[1])

    def test_the_tool_records_a_check_and_fails_on_an_unreadable_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            record_file = Path(tmp) / "result.json"
            out = Path(tmp) / "evals.json"
            record_file.write_text(json.dumps(GOOD_RESULT), encoding="utf-8")
            self.assertEqual(result_check.main(["--id", "ml.result", "--file", str(record_file), "--out", str(out)]), 0)
            self.assertEqual(result_check.main(["--id", "ml.other", "--file", str(Path(tmp) / "missing.json"), "--out", str(out)]), 0)
            written = {c["id"]: c for c in json.loads(out.read_text(encoding="utf-8"))["checks"]}
            self.assertEqual((written["ml.result"]["status"], written["ml.other"]["status"]), ("pass", "fail"))
            self.assertAlmostEqual(written["ml.result"]["value"], 0.912)


class ModelCheck(unittest.TestCase):
    def problems(self, mutate) -> list[str]:  # noqa: ANN001 - a small callable that edits the record in place
        item = copy.deepcopy(GOOD_MODEL)
        mutate(item)
        return model_check.inspect(item)[0]

    def test_a_complete_record_has_no_problems(self) -> None:
        problems, summary = model_check.inspect(GOOD_MODEL)
        self.assertEqual(problems, [])
        self.assertIn("coast-classifier", summary)
        self.assertIn("4 input band(s), 1 model asset(s)", summary)

    def test_the_extension_has_to_be_declared(self) -> None:
        self.assertIn("stac_extensions does not name an MLM schema", self.problems(lambda i: i.update(stac_extensions=[])))
        self.assertEqual(self.problems(lambda i: i.update(stac_extensions=["https://crim-ca.github.io/mlm-extension/v1.3.0/schema.json"])), [])

    def test_required_fields_are_named_when_missing(self) -> None:
        self.assertIn("mlm:architecture is missing", self.problems(lambda i: i["properties"].pop("mlm:architecture")))
        self.assertIn("mlm:tasks is empty", self.problems(lambda i: i["properties"].update({"mlm:tasks": []})))
        self.assertIn("mlm:output is empty", self.problems(lambda i: i["properties"].pop("mlm:output")))

    def test_an_input_has_to_list_its_bands_structure_and_scaling(self) -> None:
        self.assertIn("mlm:input[0] lists no bands or variables", self.problems(lambda i: i["properties"]["mlm:input"][0].pop("bands")))
        self.assertIn("mlm:input[0].input.dim_order is missing", self.problems(lambda i: i["properties"]["mlm:input"][0]["input"].pop("dim_order")))
        self.assertTrue(any("how values are scaled" in p for p in self.problems(lambda i: i["properties"]["mlm:input"][0].pop("value_scaling"))))
        self.assertEqual(self.problems(lambda i: i["properties"]["mlm:input"][0].update(value_scaling=None)), [])

    def test_weights_are_an_address_with_a_checksum(self) -> None:
        self.assertTrue(any("not a file in the repository" in p for p in self.problems(lambda i: i["assets"]["weights"].update(href="models/weights.joblib"))))
        self.assertIn("asset weights: file:checksum is missing", self.problems(lambda i: i["assets"]["weights"].pop("file:checksum")))
        self.assertIn("no asset has the role mlm:model", self.problems(lambda i: i["assets"]["weights"].update(roles=["data"])))

    def test_the_tool_records_the_number_of_problems(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            good, bad, out = Path(tmp) / "good.json", Path(tmp) / "bad.json", Path(tmp) / "evals.json"
            good.write_text(json.dumps(GOOD_MODEL), encoding="utf-8")
            bad.write_text("[]", encoding="utf-8")
            model_check.main(["--id", "ml.model", "--file", str(good), "--out", str(out)])
            model_check.main(["--id", "ml.model-bad", "--file", str(bad), "--out", str(out)])
            written = {c["id"]: c for c in json.loads(out.read_text(encoding="utf-8"))["checks"]}
            self.assertEqual((written["ml.model"]["status"], written["ml.model"]["value"]), ("pass", 0))
            self.assertEqual(written["ml.model-bad"]["status"], "fail")


if __name__ == "__main__":
    unittest.main()
