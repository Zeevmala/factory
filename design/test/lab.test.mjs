/**
 * The lab's memory: the committed ledger is in order, the tool that writes it
 * takes its numbers from the gate and its words at arm's length, and its checks
 * catch what they are there to catch.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DESIGN_ROOT } from "../lib/tokens.mjs";
import { checkPatch } from "../lab/tools/check-patch.mjs";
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

test("every experiment says which evaluator judged it", () => {
  const ledger = load(LAB);
  assert.ok(ledger.experiments.length >= 7);
  for (const experiment of ledger.experiments) assert.match(experiment.harness_hash, /^[0-9a-f]{16}$/, experiment.id);
  assert.match(harnessHash(LAB), /^[0-9a-f]{16}$/);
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

test("recorded words survive hostile shapes: half a character, an object, a grade named after a built-in", () => {
  const root = copyOfLab();
  record(root, { proposal: { hypothesis_id: "H-0010", change: `${"x".repeat(599)}\u{1F5FA}`, prediction: { toString: 1 } }, verdict: { verdict: "discard" }, date: "2026-12-01" });
  const row = load(root).experiments.at(-1);
  assert.equal(Array.from(row.change).length, 600);
  assert.equal(row.change.isWellFormed(), true);
  assert.equal(row.prediction, '{"toString":1}');
  assert.equal(fs.readFileSync(path.join(root, "INDEX.md"), "utf8"), index(root));
  const broken = load(LAB);
  broken.findings[0].meta.evidence = "constructor";
  assert.ok(problems(broken).some((problem) => problem.includes("evidence must be one of")));
  fs.rmSync(root, { recursive: true });
});

test("a patch is judged by what it does: only token edits, only new findings, only regular files", () => {
  // A small repository with the paths the checker knows, so the cases cannot touch this one.
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "cw-repo-"));
  const git = (...args) => execFileSync("git", args, { cwd: repo, stdio: ["ignore", "pipe", "pipe"] }).toString();
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  };
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.org");
  git("config", "user.name", "t");
  write("design/tokens/core.tokens.json", '{\n  "a": 1\n}\n');
  write("design/test/keep.test.mjs", "// a check\n");
  write("design/lab/findings/F-0001-first.md", "---\nid: F-0001\n---\n\nbody\n");
  git("add", "-A");
  git("commit", "-q", "-m", "base");

  /** Make a patch from an edit to the working tree, then put the tree back. */
  const patchOf = (name, edit) => {
    edit();
    git("add", "-A");
    const file = path.join(repo, `../${path.basename(repo)}-${name}.patch`);
    fs.writeFileSync(file, git("diff", "--cached", "--binary", "--no-renames"));
    git("reset", "-q", "--hard", "HEAD");
    return file;
  };
  const check = (kind, file) => checkPatch(kind, file, repo);

  const edit = patchOf("edit", () => write("design/tokens/core.tokens.json", '{\n  "a": 2\n}\n'));
  assert.deepEqual(check("tokens", edit), { ok: true, paths: ["design/tokens/core.tokens.json"] });
  assert.equal(check("findings", edit).ok, false, "a token edit is not a finding");

  const finding = patchOf("finding", () => write("design/lab/findings/F-0002-second.md", "---\nid: F-0002\n---\n\nbody\n"));
  assert.deepEqual(check("findings", finding), { ok: true, paths: ["design/lab/findings/F-0002-second.md"] });

  const refused = {
    "deletes a test": ["tokens", patchOf("delete", () => { write("design/tokens/core.tokens.json", '{\n  "a": 2\n}\n'); fs.rmSync(path.join(repo, "design/test/keep.test.mjs")); })],
    "adds a token file": ["tokens", patchOf("add", () => write("design/tokens/theme.light.tokens.json", "{}\n"))],
    "touches the harness": ["tokens", patchOf("harness", () => write("design/lab/harness/thresholds.json", "{}\n"))],
    "edits an existing finding": ["findings", patchOf("rewrite", () => write("design/lab/findings/F-0001-first.md", "---\nid: F-0001\n---\n\nrewritten\n"))],
    "adds a finding outside the folder": ["findings", patchOf("outside", () => write("design/lab/PROGRAM.md", "mine now\n"))],
    "adds an executable": ["findings", patchOf("exec", () => { write("design/lab/findings/F-0003-run.md", "x\n"); fs.chmodSync(path.join(repo, "design/lab/findings/F-0003-run.md"), 0o755); })],
    "adds a symlink": ["findings", patchOf("link", () => fs.symlinkSync("../../../.git/config", path.join(repo, "design/lab/findings/F-0004-link.md")))],
  };
  for (const [what, [kind, file]] of Object.entries(refused)) assert.equal(check(kind, file).ok, false, `a patch that ${what} was accepted`);

  // A header that names one file as the old side and another as the new: git deletes the first.
  const text = fs.readFileSync(edit, "utf8").replace("diff --git a/design/tokens/core.tokens.json", "diff --git a/design/test/keep.test.mjs").replace("--- a/design/tokens/core.tokens.json", "--- a/design/test/keep.test.mjs");
  const forged = path.join(repo, `../${path.basename(repo)}-forged.patch`);
  fs.writeFileSync(forged, text);
  assert.equal(check("tokens", forged).ok, false, "a mismatched header was accepted");
  // Lines that only look like patch headers do not change the answer.
  const padded = path.join(repo, `../${path.basename(repo)}-padded.patch`);
  fs.writeFileSync(padded, `new file mode 100644\n${fs.readFileSync(refused["edits an existing finding"][1], "utf8")}`);
  assert.equal(check("findings", padded).ok, false, "a junk header line hid an edit");

  assert.equal(git("status", "--porcelain").trim(), "", "checking a patch changed the repository");
  assert.equal(git("worktree", "list").trim().split("\n").length, 1, "a scratch worktree was left behind");
  fs.rmSync(repo, { recursive: true });
  for (const file of fs.readdirSync(path.dirname(repo))) if (file.startsWith(`${path.basename(repo)}-`)) fs.rmSync(path.join(path.dirname(repo), file));
});
