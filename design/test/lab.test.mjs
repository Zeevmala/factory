/**
 * The lab's memory: the committed ledger is in order, the tool that writes it
 * takes its numbers from the gate and its words at arm's length, and its checks
 * catch what they are there to catch.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DESIGN_ROOT } from "../lib/tokens.mjs";
import { frontier, harnessHash, index, load, problems, record } from "../lab/tools/ledger.mjs";

const LAB = path.join(DESIGN_ROOT, "lab");

/** A throwaway copy of the lab's ledger, findings and evaluator files. */
function copyOfLab() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cw-lab-"));
  for (const dir of ["ledger", "findings"]) fs.cpSync(path.join(LAB, dir), path.join(root, dir), { recursive: true });
  fs.mkdirSync(path.join(root, "harness"));
  for (const file of ["scorecard.mjs", "render.mjs", "gate.mjs", "thresholds.json", "package-lock.json"]) fs.copyFileSync(path.join(LAB, "harness", file), path.join(root, "harness", file));
  fs.copyFileSync(path.join(LAB, "baseline.scorecard.json"), path.join(root, "baseline.scorecard.json"));
  return root;
}

test("the committed ledger is in order and its index is current", () => {
  assert.deepEqual(problems(load(LAB)), []);
  assert.equal(fs.readFileSync(path.join(LAB, "INDEX.md"), "utf8"), index(LAB), "INDEX.md is stale. Run: node design/lab/tools/ledger.mjs index");
});

test("every experiment was judged by the evaluator as it is now, or says which one judged it", () => {
  const current = harnessHash(LAB);
  const ledger = load(LAB);
  assert.ok(ledger.experiments.length >= 7);
  // The first cycle's rows were measured in the session that built the evaluator and must match it.
  for (const experiment of ledger.experiments.filter((e) => e.base_sha === "f9682fc")) assert.equal(experiment.harness_hash, current, `${experiment.id} was measured by another version of the harness`);
});

test("the frontier lists exactly the measures short of their target", () => {
  const short = frontier(LAB);
  assert.ok(short.length > 0, "nothing is short of its target: the thresholds need raising, or the lab has nothing to do");
  assert.ok(short.some((m) => m.id === "cat.min-ucs.dark"));
  assert.ok(!short.some((m) => m.id.startsWith("ramp.grounded")));
  for (const m of short) assert.ok(m.better === "higher" ? m.value < m.target : m.value > m.target);
});

test("recording a cycle takes numbers from the verdict and cuts the proposal's words to length", () => {
  const root = copyOfLab();
  const before = load(root);
  const result = record(root, {
    proposal: { hypothesis_id: "H-0012", change: `darker water label\n${"x".repeat(2000)}`, prediction: "about 62", statement: "ignored for a known hypothesis" },
    verdict: { verdict: "keep", reasons: [], improved: [{ id: "label.water-lc.light.default", base: 57.519, candidate: 62.9, why: "dropped" }], regressed: [], gateFailures: [], judged: 149 },
    scout: { sources: [{ url: "https://example.org/a", title: "A" }, { url: "http://example.org/insecure" }, { url: before.sources[0].url, title: "known" }] },
    baseSha: "abc1234", runUrl: "https://github.com/x/y/actions/runs/1", costCents: 189, date: "2026-12-01",
  });
  const after = load(root);
  assert.equal(after.experiments.length, before.experiments.length + 1);
  const row = after.experiments.at(-1);
  assert.equal(row.id, result.experiment);
  assert.equal(row.verdict, "keep");
  assert.equal(row.by, "lab");
  assert.ok(row.change.length <= 600 && !row.change.includes("\n"));
  assert.deepEqual(row.improved, [{ id: "label.water-lc.light.default", base: 57.519, candidate: 62.9 }]);
  assert.equal(row.harness_hash, harnessHash(root));
  assert.equal(after.hypotheses.find((h) => h.id === "H-0012").status, "kept");
  assert.equal(after.sources.length, before.sources.length + 1, "only the new https source is added");
  assert.equal(after.sources.at(-1).use, "principle-only");
  assert.deepEqual(problems(after), []);
  assert.equal(fs.readFileSync(path.join(root, "INDEX.md"), "utf8"), index(root));
  fs.rmSync(root, { recursive: true });
});

test("a discard leaves the hypothesis open; an unknown verdict is a crash; a proposal with no hypothesis is refused", () => {
  const root = copyOfLab();
  record(root, { proposal: { hypothesis_id: "H-0010", change: "moved an end colour" }, verdict: { verdict: "discard", reasons: ["1 metric(s) moved away from target"] }, date: "2026-12-01" });
  assert.equal(load(root).hypotheses.find((h) => h.id === "H-0010").status, "open");
  record(root, { proposal: { statement: "A new idea.", metric: "cat.min-ucs", source_ids: ["S-0002", "S-9999"], change: "tried it" }, verdict: { verdict: "approved by the model" }, date: "2026-12-01" });
  const ledger = load(root);
  assert.equal(ledger.experiments.at(-1).verdict, "crash");
  assert.deepEqual(ledger.hypotheses.at(-1).source_ids, ["S-0002"]);
  assert.throws(() => record(root, { proposal: { change: "no hypothesis named" }, verdict: { verdict: "keep" }, date: "2026-12-01" }), /names no known hypothesis/);
  assert.deepEqual(problems(load(root)), []);
  fs.rmSync(root, { recursive: true });
});

test("the checks catch a dangling reference, a duplicate claim, an ungrounded grade and a licence breach", () => {
  const ledger = load(LAB);
  const broken = structuredClone(ledger);
  broken.hypotheses[0].source_ids = ["S-9999"];
  broken.sources[1] = { ...broken.sources[1], use: "values-ok", licence: "unknown" };
  broken.findings.push({ file: "F-0099-copy.md", meta: { ...broken.findings[0].meta, id: "F-0099" }, body: "x" });
  broken.findings.push({ file: "F-0098-measured.md", meta: { id: "F-0098", date: "2026-12-01", review_by: "2027-06-01", claim: "Measured with nothing to show for it.", evidence: "E2", experiment_ids: [], source_ids: [] }, body: "x" });
  broken.experiments.push({ ...broken.experiments[0], id: "E-0099", hypothesis_id: "H-9999" });
  const found = problems(broken).join("\n");
  for (const expected of ["cites S-9999", "values may not be taken", "the same claim is already a finding", "graded E2 and names no experiment", "tests H-9999"]) {
    assert.ok(found.includes(expected), `not caught: ${expected}\n${found}`);
  }
});

test("the evaluator's hash changes when a threshold does", () => {
  const root = copyOfLab();
  const before = harnessHash(root);
  fs.appendFileSync(path.join(root, "harness/thresholds.json"), "\n");
  assert.notEqual(harnessHash(root), before);
  fs.rmSync(root, { recursive: true });
});
