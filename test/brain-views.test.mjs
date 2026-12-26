import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  main,
  parseDecisions,
  parseLesson,
  renderDecisions,
  renderLessonsIndex,
  resolveDecisions,
} from "../scripts/brain-views.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const LESSON = `---
date: 2026-11-20
ticket: 12
tags: [gate, CRS]
---
# Run the gate from the app folder, not the repo root

**What happened:** it failed.

**Rule:** cd first.
`;

test("a lesson's frontmatter and first heading become its index line", () => {
  const l = parseLesson("2026-11-20-issue-12.md", LESSON);
  assert.deepEqual(
    { date: l.date, ticket: l.ticket, tags: l.tags, title: l.title, frontmatter: l.frontmatter },
    {
      date: "2026-11-20",
      ticket: "12",
      tags: ["gate", "crs"],
      title: "Run the gate from the app folder, not the repo root",
      frontmatter: true,
    },
  );
});

test("a lesson without frontmatter is still indexed, from its file name, and flagged", () => {
  const l = parseLesson("2026-11-21-issue-7.md", "# Pin the tile schema\n\nBody.\n");
  assert.equal(l.date, "2026-11-21");
  assert.equal(l.ticket, "7");
  assert.equal(l.frontmatter, false);
  const index = renderLessonsIndex([l], "docs/brain/lessons");
  assert.match(index, /- 2026-11-21 · #7 · untagged · Pin the tile schema \(no frontmatter\) · `docs\/brain\/lessons\/2026-11-21-issue-7\.md`/);
});

test("a lesson with CRLF line endings parses the same", () => {
  const l = parseLesson("2026-11-20-issue-12.md", LESSON.replace(/\n/g, "\r\n"));
  assert.equal(l.title, "Run the gate from the app folder, not the repo root");
  assert.deepEqual(l.tags, ["gate", "crs"]);
});

test("a title is kept to one bounded line", () => {
  const l = parseLesson("x.md", "# " + "word ".repeat(100) + "\n");
  assert.ok(l.title.length <= 200);
  assert.ok(!l.title.includes("\n"));
});

test("the index lists newest first and counts tags", () => {
  const index = renderLessonsIndex(
    [
      parseLesson("2026-11-20-issue-12.md", LESSON),
      parseLesson("2026-11-25-issue-15.md", LESSON.replace("2026-11-20", "2026-11-25").replace("[gate, CRS]", "[gate]")),
    ],
    "docs/brain/lessons",
  );
  assert.match(index, /Tags: gate \(2\), crs \(1\)/);
  assert.ok(index.indexOf("2026-11-25-issue-15.md") < index.indexOf("2026-11-20-issue-12.md"));
});

test("an empty lessons folder says so", () => {
  assert.match(renderLessonsIndex([], "docs/brain/lessons"), /No lessons yet\./);
});

const view = (shared, project = "") =>
  renderDecisions(resolveDecisions(parseDecisions(shared, "shared"), parseDecisions(project, "project")), {
    shared: "brain/DECISIONS.md",
    project: "docs/brain/DECISIONS.md",
  });

test("only dated list items are entries; the header and placeholder are not", () => {
  const entries = parseDecisions(
    "# Decisions\n\nFormat: `YYYY-MM-DD — decision. Why. (replaces YYYY-MM-DD, if it does)`\n\n- _None yet._\n- 2026-11-12 — Use tabs.\n  Because.\n",
    "shared",
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].text, "Use tabs. Because.");
});

test("a full replacement moves the old entry out of force", () => {
  const out = view("- 2026-11-12 — Use tabs. Habit.\n- 2026-11-20 — Use spaces. Linter. (replaces 2026-11-12)\n");
  const [inForce, replaced] = out.split("## Replaced");
  assert.ok(!inForce.includes("Use tabs"));
  assert.match(replaced, /~~2026-11-12 — Use tabs\. Habit\.~~ Replaced by the shared entry 2026-11-20 "Use spaces/);
  assert.ok(!out.includes("Needs a human"));
});

test("a partial replacement keeps the old entry in force and points at the amendment", () => {
  const out = view(
    "- 2026-11-12 — Use tabs everywhere. Habit.\n- 2026-11-20 — Spaces in YAML. Parser. (replaces the YAML part of 2026-11-12)\n",
  );
  const [inForce] = out.split("## Replaced");
  assert.match(inForce, /Use tabs everywhere\. Habit\. \*\*Amended by the shared entry 2026-11-20 "Spaces in YAML/);
});

test("several entries on one date: the opening words in the clause pick the entry", () => {
  const out = view(
    "- 2026-11-16 — Lesson files have frontmatter.\n- 2026-11-16 — No GCP. Neutral.\n- 2026-11-30 — Use GCP. Credits. (replaces 2026-11-16 No GCP)\n",
  );
  const [inForce, replaced] = out.split("## Replaced");
  assert.ok(inForce.includes("Lesson files have frontmatter."));
  assert.ok(!inForce.includes("No GCP. Neutral."));
  assert.match(replaced, /~~2026-11-16 — No GCP\. Neutral\.~~/);
});

test("several entries on one date and no usable hint: nothing is dropped, a human is asked", () => {
  const out = view("- 2026-11-16 — Alpha rule.\n- 2026-11-16 — Beta rule.\n- 2026-11-30 — Gamma rule. (replaces 2026-11-16)\n");
  const [inForce, rest] = out.split("## Replaced");
  assert.match(inForce, /Alpha rule\. \*\*May be replaced or amended by/);
  assert.match(inForce, /Beta rule\. \*\*May be replaced or amended by/);
  assert.match(rest, /- None\./);
  assert.match(rest, /## Needs a human/);
  assert.match(rest, /2 earlier entries are dated 2026-11-16/);
});

test("a replacement that names a date with no entry is reported, not applied", () => {
  const out = view("- 2026-11-30 — Gamma rule. (replaces 2026-01-01)\n");
  assert.match(out, /no earlier entry is dated 2026-01-01/);
});

test("an entry never replaces itself or a later entry", () => {
  const out = view("- 2026-11-16 — First. (replaces 2026-11-16)\n- 2026-11-16 — Second.\n");
  const [inForce] = out.split("## Replaced");
  assert.ok(inForce.includes("First."));
  assert.ok(inForce.includes("- 2026-11-16 — Second.\n"));
  assert.match(out, /no earlier entry is dated 2026-11-16/);
});

test("a project entry may replace a shared one; a shared entry cannot replace a project one", () => {
  const out = view(
    "- 2026-11-12 — One build at a time.\n- 2026-11-25 — Shared rule. (replaces 2026-11-20)\n",
    "- 2026-11-20 — Project rule.\n- 2026-11-22 — Two builds here. Isolated dirs. (replaces 2026-11-12)\n",
  );
  const [inForce, rest] = out.split("## Replaced");
  assert.ok(!inForce.includes("One build at a time."));
  assert.ok(inForce.includes("- 2026-11-20 — Project rule.\n"));
  assert.match(rest, /~~2026-11-12 — One build at a time\.~~ Replaced by the project entry 2026-11-22/);
  assert.match(rest, /no earlier entry is dated 2026-11-20/);
});

test("the factory's own decision log resolves with nothing left for a human", () => {
  const out = view(readFileSync(join(root, "brain/DECISIONS.md"), "utf8"));
  assert.ok(!out.includes("Needs a human"));
  assert.match(out, /- 2026-11-16 — No GCP\..*\*\*Amended by the shared entry 2026-11-16 "GitHub is the platform/);
  // The 2026-12-26 cut replaces two entries outright and amends five in part; nothing else is amended.
  const [inForce, replaced] = out.split("## Replaced");
  const cut = /\*\*Amended by the shared entry 2026-12-26 "/;
  for (const opening of ["The building agent's token is read-only", "Every run records its cost", "Build and review runs receive", "Runs get two compiled views", "One set of departments and one grader"]) {
    const line = inForce.split("\n").find((l) => l.includes(`— ${opening}`));
    assert.ok(line && cut.test(line), `"${opening}" is amended by the cut, and still in force`);
  }
  assert.match(replaced, /~~2026-11-12 — One build at a time per repository\..*Replaced by the shared entry 2026-12-26/);
  assert.match(replaced, /~~2026-12-22 — Scheduled agents run only in active projects.*Replaced by the shared entry 2026-12-26/);
  const amended = out.split("\n").filter((l) => l.includes("**Amended by"));
  assert.equal(amended.length, 6);
});

test("the command writes both views and tolerates missing inputs", () => {
  const dir = mkdtempSync(join(tmpdir(), "brain-views-"));
  const lessons = join(dir, "docs/brain/lessons");
  mkdirSync(lessons, { recursive: true });
  writeFileSync(join(lessons, "2026-11-20-issue-12.md"), LESSON);
  writeFileSync(join(lessons, ".gitkeep"), "");
  const out = join(dir, ".factory-run");

  const r = main(["--out", out, "--lessons", lessons, "--shared", join(root, "brain/DECISIONS.md"), "--project", join(dir, "absent.md")]);
  assert.equal(r.lessons, 1);
  assert.equal(r.unresolved, 0);
  assert.match(readFileSync(join(out, "lessons-index.md"), "utf8"), /#12 · gate, crs/);
  assert.match(readFileSync(join(out, "decisions-current.md"), "utf8"), /## This project[^\n]*\n\n- None\./);

  const empty = main(["--out", join(dir, "empty"), "--lessons", join(dir, "nowhere")]);
  assert.deepEqual(empty, { lessons: 0, decisions: 0, unresolved: 0 });
  assert.throws(() => main(["--lessons", lessons]), /--out/);
});
