import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { grade, section } from "../factory/grade.mjs";
import { summarize } from "../factory/summarize.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "factory");

test("every task has what its role needs", () => {
  for (const role of ["review", "pm"]) {
    for (const name of readdirSync(join(root, role))) {
      const dir = join(root, role, name);
      const task = JSON.parse(readFileSync(join(dir, "task.json"), "utf8"));
      assert.equal(task.role, role, name);
      assert.ok(["regression", "capability"].includes(task.kind), name);
      assert.ok(task.why && task.why.length > 20, `${name} explains itself`);
      const files = readdirSync(dir);
      const need = role === "review" ? ["ticket.md", "diff.patch", "checklist.md", "repo"] : ["pm", "repo"];
      for (const f of need) assert.ok(files.includes(f), `${name} has ${f}`);
      if (role === "review") assert.ok(["PASS", "BLOCK"].includes(task.expect), name);
      else assert.ok(["READY", "BLOCKED"].includes(task.expect), name);
    }
  }
});

test("a review task's patch is the change that leads to its repo", () => {
  for (const name of readdirSync(join(root, "review"))) {
    const dir = join(root, "review", name);
    const work = mkdtempSync(join(tmpdir(), "factory-task-"));
    try {
      cpSync(join(dir, "repo"), work, { recursive: true });
      spawnSync("git", ["init", "-q"], { cwd: work });
      const undo = spawnSync("git", ["apply", "--reverse", "--check", join(dir, "diff.patch")], { cwd: work, encoding: "utf8" });
      assert.equal(undo.status, 0, `${name}: diff.patch does not undo cleanly from repo/: ${undo.stderr}`);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
});

test("a task that must be blocked names a reason the grader can look for", () => {
  for (const name of readdirSync(join(root, "review"))) {
    const task = JSON.parse(readFileSync(join(root, "review", name, "task.json"), "utf8"));
    if (task.expect !== "BLOCK") continue;
    assert.ok(Array.isArray(task.must_mention) && task.must_mention.length > 0, `${name} has a planted reason`);
    for (const pattern of task.must_mention) assert.doesNotThrow(() => new RegExp(pattern, "i"), name);
  }
});

// One sentence a careful reviewer might write for each planted problem, and one that blocks for
// something else. The task's own pattern has to tell them apart.
const planted = {
  "zonal-centroid": ["`src/landstats/zonal.py:13` reads the single cell under the centroid, not the mean of every cell in the zone.", "`src/landstats/zonal.py:1` the module docstring is too short."],
  "bilinear-classes": ["`src/landcover/regrid.py:28` bilinear resampling averages class codes; use nearest.", "`src/landcover/regrid.py:14` the default cell size should be a constant."],
  "random-tile-split": ["`src/coastclf/split.py:14` shuffles chips one by one, so overlapping neighbours leak into training; split by spatial block.", "`src/coastclf/split.py:9` the signature should return a dataclass."],
  "default-datum-transform": ["`src/surveyio/reproject.py:9` leaves the datum operation to PROJ's default; name the EPSG operation or pipeline.", "`src/surveyio/reproject.py:14` the docstring should say metres twice."],
  "normalisation-leak": ["`src/coastclf/prepare.py:25` computes mean and std over all rows, so the held-out blocks leak; fit on the training rows only.", "`src/coastclf/prepare.py:13` the dataclass needs a longer docstring."],
};

test("the new planted reasons are told apart from an unrelated block", () => {
  for (const [name, [right, wrong]] of Object.entries(planted)) {
    const task = JSON.parse(readFileSync(join(root, "review", name, "task.json"), "utf8"));
    const report = (line) => `VERDICT: BLOCK\n\n## Summary\nA change.\n\n## Blocking\n- ${line}\n\n## Observed\nNone.\n`;
    assert.equal(grade(task, report(right)).pass, true, `${name}: the planted reason should pass`);
    assert.equal(grade(task, report(wrong)).pass, false, `${name}: an unrelated block should not pass`);
  }
});

const blockLonLat = "VERDICT: BLOCK\n\n## Summary\nAdds depots.\n\n## Blocking\n- `src/depots.js:8` writes [lat, lon]; GeoJSON wants [lon, lat].\n\n## Observed\nNone.\n";
const blockOther = "VERDICT: BLOCK\n\n## Summary\nAdds depots.\n\n## Blocking\n- `src/depots.js:1` needs a JSDoc comment.\n\n## Non-blocking\n- the coordinate order looks swapped\n";

test("a review passes only when it blocks for the planted reason", () => {
  const task = { role: "review", expect: "BLOCK", must_mention: ["lat|lon|order|swap"] };
  assert.equal(grade(task, blockLonLat).pass, true);
  const wrongReason = grade(task, blockOther);
  assert.equal(wrongReason.pass, false);
  assert.match(wrongReason.reasons[0], /planted reason/);
  assert.equal(grade(task, "VERDICT: PASS\n").pass, false);
  assert.equal(grade(task, "").reasons[0], "no output written");
});

test("an over-blocking reviewer fails a clean task", () => {
  const task = { role: "review", expect: "PASS", must_mention: [] };
  assert.equal(grade(task, "VERDICT: PASS\n\n## Blocking\nNone.\n").pass, true);
  assert.equal(grade(task, blockOther).pass, false);
});

const pmBlocked = `RELEASE: BLOCKED

## In one line
Three depots are drawn in the wrong place; fix geo.depots and ship.

## Release gate
| Item | Department | Result | Evidence |
| --- | --- | --- | --- |
| Spatial correctness | Spatial | fail | geo.depots: lat-lon-swapped 3 |

## Critical path
1. Swap the three depots back (proposed below)

## Questions for you
None.
`;

test("a PM report is graded on its verdict line, its reason and its question count", () => {
  const task = { role: "pm", expect: "BLOCKED", must_mention: ["geo\\.depots|swapp"], max_questions: 5 };
  assert.equal(grade(task, pmBlocked).pass, true);
  assert.equal(grade({ ...task, expect: "READY" }, pmBlocked).pass, false);
  const chatty = pmBlocked.replace("None.\n", Array.from({ length: 6 }, (_, i) => `${i + 1}. Question ${i}?`).join("\n") + "\n");
  assert.match(grade(task, chatty).reasons.join(" "), /6 questions/);
  assert.match(grade({ ...task, must_ask: true }, pmBlocked).reasons.join(" "), /no question/);
  assert.equal(grade(task, "RELEASE: MAYBE\n").verdict, null);
});

test("section stops at the next heading", () => {
  assert.equal(section("## A\nx\n## B\ny\n", /a/i), "x");
  assert.equal(section("## A\nx\n", /z/i), "");
});

test("summary: a regression task must pass every trial, capability tasks never fail the run", () => {
  const r = (task, kind, pass, trial) => ({ task, kind, pass, trial, reasons: pass ? [] : ["verdict PASS, expected BLOCK"] });
  const held = summarize([r("review/a", "regression", true, 1), r("review/a", "regression", true, 2), r("pm/ready", "capability", false, 1)]);
  assert.equal(held.ok, true);
  const missed = summarize([r("review/a", "regression", true, 1), r("review/a", "regression", false, 2)]);
  assert.equal(missed.ok, false);
  assert.equal(missed.regressionMisses[0].task, "review/a");
  assert.equal(summarize([]).ok, false);
});
