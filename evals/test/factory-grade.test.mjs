import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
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
