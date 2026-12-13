#!/usr/bin/env node
// Aggregate graded trials. Per task: trials passed, pass@k (any trial passed) and pass^k (every
// trial passed). A regression task must pass every trial; capability tasks are reported only.
//   node summarize.mjs <folder of result JSON files>   -> Markdown on stdout, exit 1 on a regression miss
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** @param {string} dir @returns {string[]} */
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith(".json") ? [join(dir, n)] : []));

/**
 * @param {Array<{ task: string, kind: string, pass: boolean, reasons: string[], trial: number }>} results
 */
export function summarize(results) {
  const tasks = new Map();
  for (const r of results) {
    const t = tasks.get(r.task) ?? { task: r.task, kind: r.kind, trials: 0, passed: 0, reasons: [] };
    t.trials++; if (r.pass) t.passed++; else t.reasons.push(...r.reasons);
    tasks.set(r.task, t);
  }
  const rows = [...tasks.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.task.localeCompare(b.task));
  const regressionMisses = rows.filter((t) => t.kind === "regression" && t.passed < t.trials);
  return { rows, regressionMisses, ok: rows.length > 0 && regressionMisses.length === 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = walk(process.argv[2] ?? "results");
  const { rows, regressionMisses, ok } = summarize(files.map((f) => JSON.parse(readFileSync(f, "utf8"))));
  const lines = [
    `## Factory evals: ${ok ? "regression suite holds" : rows.length ? `${regressionMisses.length} regression task(s) missed` : "no results"}`,
    "",
    "| Task | Kind | Trials passed | pass@k | pass^k | Why it failed |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((t) => `| \`${t.task}\` | ${t.kind} | ${t.passed}/${t.trials} | ${t.passed > 0 ? "yes" : "no"} | ${t.passed === t.trials ? "yes" : "no"} | ${[...new Set(t.reasons)].join("; ").replace(/\|/g, "\\|").slice(0, 200)} |`),
    "",
    "Regression tasks must pass every trial (pass^k). Capability tasks are the hill to climb and never fail the job.",
  ];
  process.stdout.write(lines.join("\n") + "\n");
  process.exit(ok ? 0 : 1);
}
