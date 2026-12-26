import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DEPARTMENTS } from "../evals/lib/results.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const list = JSON.parse(read("evals/lib/departments.json")).departments;
const ids = list.map((d) => d.id);
const names = list.map((d) => d.name);

/** The rows of the first Markdown table under a heading, as arrays of trimmed cells. */
function table(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith("## ") && l.slice(3).trim() === heading);
  assert.ok(start >= 0, `heading "${heading}" exists`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end))
    .filter((l) => l.trim().startsWith("|"))
    .map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()))
    .filter((cells) => !/^-+$/.test(cells[0].replace(/[: ]/g, "")))
    .slice(1);
}
const plain = (cell) => cell.replace(/[*`]/g, "");

test("the list is well formed: unique lower-case ids, a name for each", () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const d of list) {
    assert.match(d.id, /^[a-z]+$/);
    assert.ok(d.name.length > 1);
  }
  assert.deepEqual([...DEPARTMENTS], ids, "the eval tools accept exactly these ids");
});

test("the playbook's department table is the list", () => {
  const rows = table(read("brain/playbooks/pm.md"), "Departments");
  assert.deepEqual(rows.map((r) => [plain(r[1]), plain(r[0])]), list.map((d) => [d.id, d.name]));
});

test("every release gate item belongs to a department on the list", () => {
  const rows = table(read("brain/playbooks/pm.md"), "The release gate");
  assert.ok(rows.length >= 11);
  for (const row of rows) assert.ok(names.includes(row[2]), `gate item "${row[1]}" names "${row[2]}"`);
});

test("the teams file every project gets lists the same departments", () => {
  const rows = read("caller/docs/teams.md").split("\n").filter((l) => /^\| \**[A-Z]/.test(l) && !l.startsWith("| Department"));
  assert.deepEqual(rows.map((l) => plain(l.split("|")[2].trim())), ids);
  assert.deepEqual(rows.map((l) => plain(l.split("|")[1].trim())), names);
  const note = read("caller/CLAUDE.factory.md");
  for (const id of ids) assert.ok(note.includes(`\`${id}\``), `CLAUDE.factory.md names ${id}`);
});

test("no prompt, playbook or status script names a department of the retired graders", () => {
  const retired = /cartography_ux|web_app|platform_delivery|data_pipeline|spatial_quality|factory_adoption|project_mgmt/;
  const files = [
    ...readdirSync(join(root, "prompts")).map((f) => `prompts/${f}`),
    ...readdirSync(join(root, "brain/playbooks")).map((f) => `brain/playbooks/${f}`),
    "status/sweep.py", "status/dashboard.py", "README.md", "evals/README.md",
  ];
  for (const file of files) assert.doesNotMatch(read(file), retired, file);
});

test("only the project manager is told to judge, on request, and it does not build", () => {
  const playbook = read("brain/playbooks/pm.md");
  assert.match(playbook, /The project manager is the only one who judges a project/);
  assert.match(playbook, /nothing judges on a schedule/);
  const agent = read("caller/.claude/agents/project-manager.md");
  assert.match(agent, /You judge; you do not build\./);
  assert.match(agent, /brain\/playbooks\/pm\.md/);
  assert.doesNotMatch(read("status/sweep.py") + read("status/dashboard.py"), /RELEASE: |parse_pm_report|release_from_issue/);
});

test("nothing that stays points at the removed build line", () => {
  const gone = /build\.yml|pm\.yml|drift\.yml|prompts\/(build|pm|drift|orchestrate)\.md|tier\.sh|portfolio\.json|factory-active|ready-for-agent|pm-report/;
  const workflows = readdirSync(join(root, ".github/workflows")).map((f) => `.github/workflows/${f}`);
  assert.deepEqual(workflows.sort(), ["brain", "curate", "design", "evals-tools", "evals", "lab", "review", "status"].map((n) => `.github/workflows/${n}.yml`).sort());
  const files = [
    ...workflows,
    ...readdirSync(join(root, "prompts")).map((f) => `prompts/${f}`),
    ...readdirSync(join(root, "brain/playbooks")).map((f) => `brain/playbooks/${f}`),
    "caller/.github/workflows/factory.yml", "caller/CLAUDE.factory.md", "caller/docs/teams.md", "caller/.claude/agents/project-manager.md",
    "status/sweep.py", "status/dashboard.py", "evals/README.md", "brain/README.md", "Add-FactoryRepo.ps1", "Deploy-Factory.ps1",
  ];
  for (const file of files) assert.doesNotMatch(read(file), gone, file);
  // The README names the old build workflow once, in the rollout note that says what breaks.
  assert.doesNotMatch(read("README.md").replace(/\*\*Rollout order[^\n]*/, ""), gone, "README.md");
  assert.doesNotMatch(read("caller/.github/workflows/factory.yml"), /schedule:|issues:\n\s+types|workflow_dispatch/);
});
