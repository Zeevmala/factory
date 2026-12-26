// The evals results file: one JSON document per run, written by the check tools in
// evals/bin and read by the project-manager agent, the dashboard and people.
// Shape (schema "factory-evals/1"):
//   { schema, project, commit, generated_at, checks: [Check] }
//   Check = { id, department, kind, status, value, threshold, evidence }
// No dependencies, so a project can call the tools without installing anything.

import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";

export const SCHEMA = "factory-evals/1";

/**
 * Departments a check id may start with. The list is departments.json, beside this file: the one
 * list the eval tools, the sweep, the dashboard rows and the playbook all read.
 */
export const DEPARTMENTS = Object.freeze(
  JSON.parse(readFileSync(new URL("./departments.json", import.meta.url), "utf8")).departments.map((d) => d.id),
);
export const KINDS = Object.freeze(["regression", "capability"]);
export const STATUSES = Object.freeze(["pass", "fail", "skip"]);

/**
 * @typedef {{ id: string, department: string, kind: "regression"|"capability",
 *   status: "pass"|"fail"|"skip", value: number|null, threshold: string|null, evidence: string }} Check
 * @typedef {{ schema: string, project: string, commit: string, generated_at: string, checks: Check[] }} Results
 */

/**
 * Validate and normalise one check. Throws on a malformed id, kind or status so a typo in a
 * project's evals.sh fails loudly instead of producing a check nobody reads.
 * @param {Partial<Check> & { id: string, status: string }} raw
 * @returns {Check}
 */
export function makeCheck(raw) {
  const id = String(raw.id ?? "");
  if (!/^[a-z]+(\.[a-z0-9][a-z0-9_-]*)+$/.test(id)) {
    throw new Error(`check id "${id}" must look like <department>.<name>, lower case, e.g. geo.locations-valid`);
  }
  const department = id.split(".")[0];
  if (!DEPARTMENTS.includes(department)) {
    throw new Error(`check id "${id}" starts with "${department}"; use one of ${DEPARTMENTS.join(", ")}`);
  }
  const kind = raw.kind ?? "regression";
  if (!KINDS.includes(kind)) throw new Error(`check "${id}": kind must be ${KINDS.join(" or ")}`);
  const status = raw.status;
  if (!STATUSES.includes(status)) throw new Error(`check "${id}": status must be ${STATUSES.join(", ")}`);
  const value = raw.value === undefined || raw.value === null || raw.value === "" ? null : Number(raw.value);
  if (value !== null && !Number.isFinite(value)) throw new Error(`check "${id}": value must be a number`);
  return {
    id,
    department,
    kind,
    status,
    value,
    threshold: raw.threshold === undefined || raw.threshold === null || raw.threshold === "" ? null : String(raw.threshold),
    evidence: String(raw.evidence ?? "").slice(0, 2000),
  };
}

/**
 * Read a results file, or start a fresh one when it does not exist.
 * @param {string} path
 * @returns {Results}
 */
export function load(path) {
  if (!existsSync(path)) {
    return { schema: SCHEMA, project: process.env.GITHUB_REPOSITORY ?? "", commit: process.env.GITHUB_SHA ?? "", generated_at: "", checks: [] };
  }
  const data = JSON.parse(readFileSync(path, "utf8"));
  if (data.schema !== SCHEMA || !Array.isArray(data.checks)) throw new Error(`${path} is not a ${SCHEMA} file`);
  return data;
}

/**
 * Add checks, replacing any earlier check with the same id, and write the file atomically.
 * @param {string} path
 * @param {Array<Parameters<typeof makeCheck>[0]>} raws
 * @returns {Results}
 */
export function record(path, raws) {
  const results = load(path);
  for (const raw of raws) {
    const check = makeCheck(raw);
    const at = results.checks.findIndex((c) => c.id === check.id);
    if (at >= 0) results.checks[at] = check;
    else results.checks.push(check);
  }
  results.generated_at = new Date().toISOString();
  mkdirSync(dirname(path) || ".", { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(results, null, 2) + "\n");
  renameSync(tmp, path);
  return results;
}

/**
 * Counts per kind and status, and whether the regression suite passes as a whole.
 * A skipped regression check does not pass: the release gate treats it as unknown.
 * @param {Results} results
 */
export function summarize(results) {
  const count = (kind, status) => results.checks.filter((c) => c.kind === kind && c.status === status).length;
  const regression = { pass: count("regression", "pass"), fail: count("regression", "fail"), skip: count("regression", "skip") };
  const capability = { pass: count("capability", "pass"), fail: count("capability", "fail"), skip: count("capability", "skip") };
  const total = regression.pass + regression.fail + regression.skip;
  return {
    regression,
    capability,
    regression_passes: total > 0 && regression.fail === 0 && regression.skip === 0,
  };
}

/**
 * A short Markdown table for a job summary or a report.
 * @param {Results} results
 * @returns {string}
 */
export function toMarkdown(results) {
  const s = summarize(results);
  const mark = { pass: "pass", fail: "**FAIL**", skip: "skip" };
  const lines = [
    `### Evals: regression ${s.regression.pass}/${s.regression.pass + s.regression.fail + s.regression.skip} pass` +
      (s.capability.pass + s.capability.fail ? `, capability ${s.capability.pass}/${s.capability.pass + s.capability.fail}` : ""),
    "",
    "| Check | Kind | Result | Value | Threshold | Evidence |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  const order = { fail: 0, skip: 1, pass: 2 };
  for (const c of [...results.checks].sort((a, b) => order[a.status] - order[b.status] || a.id.localeCompare(b.id))) {
    const cell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`| \`${c.id}\` | ${c.kind} | ${mark[c.status]} | ${cell(c.value)} | ${cell(c.threshold)} | ${cell(c.evidence)} |`);
  }
  return lines.join("\n") + "\n";
}

/**
 * Parse `--key value` and `--flag` arguments; everything after `--` is returned as `rest`.
 * @param {string[]} argv
 * @returns {{ opts: Record<string, string|true>, rest: string[] }}
 */
export function parseArgs(argv) {
  const opts = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { rest.push(...argv.slice(i + 1)); break; }
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) opts[key] = true;
      else { opts[key] = next; i++; }
    } else rest.push(a);
  }
  return { opts, rest };
}

/** The results path: --out, else $EVALS_OUT, else .factory-run/evals.json. */
export function outPath(opts) {
  return typeof opts.out === "string" ? opts.out : process.env.EVALS_OUT || ".factory-run/evals.json";
}
