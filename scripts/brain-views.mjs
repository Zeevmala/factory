#!/usr/bin/env node
// Compiles two read-only views of the brain for one run. Nothing here is committed:
// the append-only logs and the lesson files stay the authority, and the views are
// rebuilt from them at the start of every build and review run.
//
//   lessons-index.md      one line per lesson: date, ticket, tags, the rule, the path
//   decisions-current.md  decisions in force, with replaced entries moved out and
//                         partly replaced entries pointing at what amends them
//
// Usage:
//   node scripts/brain-views.mjs --out <dir> [--shared <DECISIONS.md>]
//                                [--project <DECISIONS.md>] [--lessons <dir>]
//
// Plain Node, no dependencies, and nothing newer than Node 14 needs: a project's own
// `.factory/node-version` decides which Node the build runner has.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";
import { pathToFileURL } from "url";

const DATE = /\d{4}-\d{2}-\d{2}/;
const TITLE_MAX = 200;
const QUOTE_MAX = 80;

function oneLine(text, max) {
  const flat = String(text).replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "…" : flat;
}

function words(text) {
  return String(text)
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
}

// ---------------------------------------------------------------- lessons

/** Reads one lesson file's text into { date, ticket, tags, title, frontmatter }. */
export function parseLesson(name, text) {
  const lines = String(text).replace(/\r/g, "").split("\n");
  const meta = { date: "", ticket: "", tags: [] };
  let body = lines;
  let frontmatter = false;

  if (lines[0] !== undefined && lines[0].trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) {
      frontmatter = true;
      body = lines.slice(end + 1);
      for (const line of lines.slice(1, end)) {
        const m = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(line);
        if (!m) continue;
        const value = m[2].trim().replace(/^["']|["']$/g, "");
        if (m[1] === "date") meta.date = (DATE.exec(value) || [""])[0];
        if (m[1] === "ticket") meta.ticket = value.replace(/[^0-9]/g, "");
        if (m[1] === "tags") {
          meta.tags = value
            .replace(/^\[|\]$/g, "")
            .split(",")
            .map((t) => t.trim().replace(/^["']|["']$/g, "").toLowerCase())
            .filter(Boolean);
        }
      }
    }
  }

  // The file name carries the date and ticket too; use it where the frontmatter is silent.
  if (!meta.date) meta.date = (DATE.exec(name) || [""])[0];
  if (!meta.ticket) meta.ticket = (/issue-(\d+)/.exec(name) || ["", ""])[1];

  const heading = body.find((l) => /^#\s+\S/.test(l));
  const firstText = body.find((l) => l.trim() !== "");
  const title = heading ? heading.replace(/^#\s+/, "") : firstText || "(empty file)";

  return {
    name,
    date: meta.date,
    ticket: meta.ticket,
    tags: meta.tags,
    title: oneLine(title, TITLE_MAX),
    frontmatter,
  };
}

/** Renders the index. `lessons` is a list of parseLesson results; `dir` is shown in paths. */
export function renderLessonsIndex(lessons, dir) {
  const sorted = lessons
    .slice()
    .sort((a, b) => (a.date === b.date ? b.name.localeCompare(a.name) : b.date.localeCompare(a.date)));

  const out = [
    "# Lessons index",
    "",
    `Generated for this run from \`${dir}/\`. Not committed; the lesson files are the authority.`,
    "One line per lesson, newest first: date, ticket, tags, the rule, the file. Open the file before you rely on a rule.",
    "",
  ];

  if (sorted.length === 0) {
    out.push("No lessons yet.", "");
    return out.join("\n");
  }

  const counts = new Map();
  for (const l of sorted) for (const t of l.tags) counts.set(t, (counts.get(t) || 0) + 1);
  const tags = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (tags.length) out.push("Tags: " + tags.map(([t, n]) => `${t} (${n})`).join(", "), "");

  for (const l of sorted) {
    const parts = [
      l.date || "undated",
      l.ticket ? `#${l.ticket}` : "no ticket",
      l.tags.length ? l.tags.join(", ") : "untagged",
      l.title + (l.frontmatter ? "" : " (no frontmatter)"),
      `\`${dir}/${l.name}\``,
    ];
    out.push("- " + parts.join(" · "));
  }
  out.push("");
  return out.join("\n");
}

// -------------------------------------------------------------- decisions

/** Reads a decisions log into entries. An entry is a list item that starts with a date. */
export function parseDecisions(text, scope) {
  const entries = [];
  let current = null;
  for (const raw of String(text).replace(/\r/g, "").split("\n")) {
    const m = /^- (\d{4}-\d{2}-\d{2})\s*(?:—|–|:|-)\s*(.*)$/.exec(raw);
    if (m) {
      current = { scope, date: m[1], text: m[2].trim(), amendedBy: [], replacedBy: null };
      entries.push(current);
    } else if (current && /^\s+\S/.test(raw)) {
      current.text += " " + raw.trim();
    } else {
      current = null;
    }
  }
  entries.forEach((e, i) => {
    e.order = i;
    e.refs = replaceRefs(e.text);
  });
  return entries;
}

// "(replaces 2026-11-16)", "(replaces the X part of the 2026-11-16 No GCP entry)".
// One ref per date named; the words after the date say which entry of that date is meant.
function replaceRefs(text) {
  const refs = [];
  const clauses = String(text).match(/\(replaces\b[^)]*\)/gi) || [];
  for (const clause of clauses) {
    const inner = clause.slice(1, -1);
    const partial = /\b(part|parts|partly|partially)\b/i.test(inner);
    const pieces = inner.split(/(\d{4}-\d{2}-\d{2})/);
    for (let i = 1; i < pieces.length; i += 2) {
      refs.push({ date: pieces[i], hint: words(pieces[i + 1] || ""), partial, clause });
    }
  }
  return refs;
}

function prefixMatch(hint, text) {
  const target = words(text);
  let n = 0;
  while (n < hint.length && n < target.length && hint[n] === target[n]) n += 1;
  return n;
}

// Earlier entries a ref could mean: the only one of that date, or the one whose
// opening words the ref repeats. Anything else is left for a human.
function pick(ref, candidates) {
  if (candidates.length === 1) return candidates[0];
  const scored = candidates.map((c) => ({ c, n: prefixMatch(ref.hint, c.text) }));
  const best = Math.max(0, ...scored.map((s) => s.n));
  const winners = scored.filter((s) => s.n === best && best > 0);
  return winners.length === 1 ? winners[0].c : null;
}

/**
 * Applies every "(replaces …)" clause. A project entry may replace a shared one;
 * a shared entry never replaces a project one. Returns { shared, project, unresolved }.
 */
export function resolveDecisions(shared, project) {
  const unresolved = [];
  const apply = (entry, pools) => {
    for (const ref of entry.refs) {
      let target = null;
      let seen = [];
      for (const pool of pools) {
        const candidates = pool.filter(
          (c) => c.date === ref.date && c !== entry && (c.scope !== entry.scope || c.order < entry.order),
        );
        if (candidates.length === 0) continue;
        seen = candidates;
        target = pick(ref, candidates);
        break;
      }
      if (!target) {
        unresolved.push({ entry, ref, candidates: seen });
        for (const c of seen) c.amendedBy.push({ by: entry, unsure: true });
      } else if (ref.partial) {
        target.amendedBy.push({ by: entry, unsure: false });
      } else {
        target.replacedBy = entry;
      }
    }
  };
  for (const e of shared) apply(e, [shared]);
  for (const e of project) apply(e, [project, shared]);
  return { shared, project, unresolved };
}

function label(entry) {
  return `${entry.date} — ${entry.text}`;
}

function cite(entry) {
  const where = entry.scope === "project" ? "project" : "shared";
  return `the ${where} entry ${entry.date} "${oneLine(entry.text, QUOTE_MAX)}"`;
}

/** Renders the view. `sources` names the two logs for the reader. */
export function renderDecisions(resolved, sources) {
  const out = [
    "# Decisions in force",
    "",
    "Generated for this run from the append-only decision logs. Not committed; the logs are the authority.",
    "An entry that a later one replaced is listed under \"Replaced\" and no longer binds.",
    "An entry that a later one replaced in part still binds, and names the entry to read with it.",
    "",
  ];

  const section = (title, entries) => {
    out.push(`## ${title}`, "");
    const live = entries.filter((e) => !e.replacedBy);
    if (live.length === 0) out.push("- None.");
    for (const e of live) {
      let line = `- ${label(e)}`;
      for (const a of e.amendedBy) {
        line += a.unsure
          ? ` **May be replaced or amended by ${cite(a.by)}; read both.**`
          : ` **Amended by ${cite(a.by)}; read both.**`;
      }
      out.push(line);
    }
    out.push("");
  };

  section(`Shared (\`${sources.shared}\`)`, resolved.shared);
  section(`This project (\`${sources.project}\`)`, resolved.project);

  const replaced = resolved.shared.concat(resolved.project).filter((e) => e.replacedBy);
  out.push("## Replaced", "");
  if (replaced.length === 0) out.push("- None.");
  for (const e of replaced) out.push(`- ~~${label(e)}~~ Replaced by ${cite(e.replacedBy)}.`);
  out.push("");

  if (resolved.unresolved.length) {
    out.push("## Needs a human", "");
    out.push(
      "These entries say they replace something, and the log does not show which entry they mean. " +
        "Do not guess: if your work depends on one, ask.",
      "",
    );
    for (const u of resolved.unresolved) {
      const why =
        u.candidates.length === 0
          ? `no earlier entry is dated ${u.ref.date}`
          : `${u.candidates.length} earlier entries are dated ${u.ref.date} and the clause does not repeat the opening words of exactly one`;
      out.push(`- ${cite(u.entry)} says \`${oneLine(u.ref.clause, 160)}\`, but ${why}.`);
    }
    out.push("");
  }
  return out.join("\n");
}

// -------------------------------------------------------------------- cli

function readIfPresent(path) {
  return path && existsSync(path) ? readFileSync(path, "utf8") : "";
}

export function main(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!/^--(out|shared|project|lessons)$/.test(key) || argv[i + 1] === undefined) {
      throw new Error(`usage: brain-views.mjs --out <dir> [--shared <file>] [--project <file>] [--lessons <dir>]`);
    }
    args[key.slice(2)] = argv[i + 1];
  }
  if (!args.out) throw new Error("--out <dir> is required");
  mkdirSync(args.out, { recursive: true });

  const lessonsDir = (args.lessons || "docs/brain/lessons").replace(/\\/g, "/").replace(/\/+$/, "");
  const files = existsSync(lessonsDir)
    ? readdirSync(lessonsDir, { withFileTypes: true })
        .filter((f) => f.isFile() && f.name.endsWith(".md"))
        .map((f) => f.name)
    : [];
  const lessons = files.map((name) => parseLesson(name, readFileSync(join(lessonsDir, name), "utf8")));
  writeFileSync(join(args.out, "lessons-index.md"), renderLessonsIndex(lessons, lessonsDir));

  const resolved = resolveDecisions(
    parseDecisions(readIfPresent(args.shared), "shared"),
    parseDecisions(readIfPresent(args.project), "project"),
  );
  writeFileSync(
    join(args.out, "decisions-current.md"),
    renderDecisions(resolved, {
      shared: args.shared || "none given",
      project: args.project || "none given",
    }),
  );

  return {
    lessons: lessons.length,
    decisions: resolved.shared.length + resolved.project.length,
    unresolved: resolved.unresolved.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const r = main(process.argv.slice(2));
    console.log(`brain views: ${r.lessons} lesson(s), ${r.decisions} decision(s), ${r.unresolved} unresolved replacement(s)`);
  } catch (err) {
    console.error(String(err && err.message ? err.message : err));
    process.exit(1);
  }
}
