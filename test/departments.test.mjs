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

test("only the project manager is told to judge; the portfolio check is told not to", () => {
  const portfolio = read("prompts/orchestrate.md");
  assert.match(portfolio, /You grade nothing/);
  assert.doesNotMatch(portfolio, /Grade the|A to F|Run the gate\./);
  assert.match(read("prompts/pm.md"), /You are the only one who judges this project/);
});
