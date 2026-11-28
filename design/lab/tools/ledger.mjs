#!/usr/bin/env node
/**
 * Keeps the lab's memory in order. The ledger is three append-only JSON Lines
 * files and a folder of findings; this tool checks them, indexes them and is the
 * only thing that writes experiment rows.
 *
 *   node design/lab/tools/ledger.mjs check            fail on a broken row, a dangling reference or a stale INDEX.md
 *   node design/lab/tools/ledger.mjs index            rewrite INDEX.md
 *   node design/lab/tools/ledger.mjs harness-hash     print the hash of the evaluator's files
 *   node design/lab/tools/ledger.mjs record --proposal <experiment.json> --verdict <verdict.json>
 *        [--scout <scout.json>] [--base-sha <sha>] [--run-url <url>] [--cost-cents <n>] [--date YYYY-MM-DD] [--by lab|person]
 *                                                     append the rows of one cycle, then rewrite INDEX.md
 *   --root <dir>                                      a lab folder other than this one (tests)
 *
 * What an agent proposes (a hypothesis, sources, a description of its change)
 * reaches the ledger only through `record`, which checks every field, cuts
 * every string to length and takes the verdict and the numbers from the gate's
 * own output. Text from a proposal is stored as data and is never an instruction.
 *
 * No dependencies.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HARNESS_FILES = ["scorecard.mjs", "render.mjs", "gate.mjs", "thresholds.json", "package-lock.json"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const USES = ["principle-only", "values-ok", "attribution-required"];
const GRADES = {
  E0: "Stated by a source seen only in an excerpt, or recalled. Not yet checked.",
  E1: "Read at the primary source.",
  E2: "Measured here by the harness. Names the experiment.",
  E3: "Measured here and confirmed by a person on a drawn map, or in use in a project.",
};
const CAPS = { sources: 400, hypotheses: 300, findings: 150 };

/** @typedef {{ sources: any[], hypotheses: any[], experiments: any[], findings: { file: string, meta: Record<string, any>, body: string }[] }} Ledger */

/**
 * @param {string} file
 * @returns {any[]}
 */
function readLines(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`${path.basename(file)} line ${i + 1} is not JSON`);
      }
    });
}

/**
 * Frontmatter of a finding: flat `key: value` lines, lists as `[a, b]`.
 * @param {string} text
 * @returns {{ meta: Record<string, any>, body: string }}
 */
function parseFinding(text) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error("no frontmatter");
  /** @type {Record<string, any>} */
  const meta = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!pair) throw new Error(`frontmatter line not understood: ${line}`);
    const value = pair[2].trim();
    meta[pair[1]] = /^\[.*\]$/.test(value) ? value.slice(1, -1).split(",").map((item) => item.trim()).filter(Boolean) : value.replace(/^"(.*)"$/, "$1");
  }
  return { meta, body: match[2].trim() };
}

/**
 * @param {string} root lab folder
 * @returns {Ledger}
 */
export function load(root) {
  const dir = path.join(root, "findings");
  const findings = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((file) => file.endsWith(".md")).sort().map((file) => {
        try {
          return { file, ...parseFinding(fs.readFileSync(path.join(dir, file), "utf8")) };
        } catch (error) {
          throw new Error(`findings/${file}: ${error instanceof Error ? error.message : error}`);
        }
      })
    : [];
  return {
    sources: readLines(path.join(root, "ledger/sources.jsonl")),
    hypotheses: readLines(path.join(root, "ledger/hypotheses.jsonl")),
    experiments: readLines(path.join(root, "ledger/experiments.jsonl")),
    findings,
  };
}

/**
 * Hash of the files that judge a change. An experiment row carries it, so a
 * result can be tied to the evaluator that produced it.
 * @param {string} root lab folder
 * @returns {string}
 */
export function harnessHash(root) {
  const hash = crypto.createHash("sha256");
  for (const file of HARNESS_FILES) {
    const target = path.join(root, "harness", file);
    hash.update(file);
    hash.update(fs.existsSync(target) ? fs.readFileSync(target) : "");
  }
  return hash.digest("hex").slice(0, 16);
}

/**
 * Every problem in the ledger, as sentences.
 * @param {Ledger} ledger
 * @returns {string[]}
 */
export function problems(ledger) {
  const out = [];
  const text = (/** @type {any} */ v, /** @type {number} */ max) => typeof v === "string" && v.length > 0 && v.length <= max;
  const unique = (/** @type {any[]} */ rows, /** @type {string} */ name, /** @type {RegExp} */ shape) => {
    const seen = new Set();
    for (const row of rows) {
      if (!shape.test(row.id ?? "")) out.push(`${name}: id "${row.id}" does not look like ${shape}`);
      if (seen.has(row.id)) out.push(`${name}: ${row.id} appears twice`);
      seen.add(row.id);
    }
    return seen;
  };

  const sources = unique(ledger.sources, "sources", /^S-\d{4}$/);
  const urls = new Set();
  for (const s of ledger.sources) {
    if (!text(s.title, 200)) out.push(`${s.id}: title missing or over 200 characters`);
    if (!/^https:\/\/[^\s]+$/.test(s.url ?? "")) out.push(`${s.id}: url must be https`);
    if (urls.has(s.url)) out.push(`${s.id}: url already registered`);
    urls.add(s.url);
    if (!USES.includes(s.use)) out.push(`${s.id}: use must be one of ${USES.join(", ")}`);
    if (!text(s.licence, 80)) out.push(`${s.id}: licence missing. Write "unknown" and use principle-only if it is not stated.`);
    if (![1, 2, 3].includes(s.tier)) out.push(`${s.id}: tier must be 1 (read at the source), 2 (excerpt only) or 3 (recalled)`);
    if (!DATE.test(s.first_seen ?? "") || !DATE.test(s.last_checked ?? "")) out.push(`${s.id}: first_seen and last_checked must be dates`);
    if (s.use === "values-ok" && /unknown|all rights/i.test(s.licence ?? "")) out.push(`${s.id}: values may not be taken from a source with licence "${s.licence}"`);
  }

  const hypotheses = unique(ledger.hypotheses, "hypotheses", /^H-\d{4}$/);
  for (const h of ledger.hypotheses) {
    if (!text(h.statement, 400)) out.push(`${h.id}: statement missing or over 400 characters`);
    if (!text(h.metric, 80)) out.push(`${h.id}: names no metric. A hypothesis the harness cannot measure is a question; put it in PROGRAM.md.`);
    if (!["open", "kept", "discarded", "parked"].includes(h.status)) out.push(`${h.id}: status must be open, kept, discarded or parked`);
    if (!DATE.test(h.date ?? "")) out.push(`${h.id}: date missing`);
    for (const id of h.source_ids ?? []) if (!sources.has(id)) out.push(`${h.id}: cites ${id}, which is not in sources`);
  }

  const experiments = unique(ledger.experiments, "experiments", /^E-\d{4}$/);
  for (const e of ledger.experiments) {
    if (!hypotheses.has(e.hypothesis_id)) out.push(`${e.id}: tests ${e.hypothesis_id}, which is not in hypotheses`);
    if (!["keep", "discard", "inconclusive", "crash"].includes(e.verdict)) out.push(`${e.id}: verdict must be keep, discard, inconclusive or crash`);
    if (!text(e.change, 600)) out.push(`${e.id}: change missing or over 600 characters`);
    if (!DATE.test(e.date ?? "")) out.push(`${e.id}: date missing`);
    if (!/^[0-9a-f]{16}$/.test(e.harness_hash ?? "")) out.push(`${e.id}: harness_hash missing`);
    if (!Array.isArray(e.improved) || !Array.isArray(e.regressed) || !Array.isArray(e.gate_failures)) out.push(`${e.id}: improved, regressed and gate_failures must be lists`);
  }
  for (const h of ledger.hypotheses) {
    const verdicts = ledger.experiments.filter((e) => e.hypothesis_id === h.id).map((e) => e.verdict);
    if (h.status === "kept" && !verdicts.includes("keep")) out.push(`${h.id}: marked kept with no kept experiment`);
  }

  const findings = new Set();
  const claims = new Set();
  for (const { file, meta, body } of ledger.findings) {
    const where = `findings/${file}`;
    if (!/^F-\d{4}$/.test(meta.id ?? "") || !file.startsWith(`${meta.id}-`)) out.push(`${where}: id must be F-nnnn and start the file name`);
    if (findings.has(meta.id)) out.push(`${where}: ${meta.id} appears twice`);
    findings.add(meta.id);
    if (!text(meta.claim, 300)) out.push(`${where}: claim missing or over 300 characters. One finding, one sentence.`);
    if (claims.has(meta.claim)) out.push(`${where}: the same claim is already a finding`);
    claims.add(meta.claim);
    if (!Object.hasOwn(GRADES, meta.evidence ?? "")) out.push(`${where}: evidence must be one of ${Object.keys(GRADES).join(", ")}`);
    if (!DATE.test(meta.date ?? "") || !DATE.test(meta.review_by ?? "")) out.push(`${where}: date and review_by must be dates`);
    for (const id of meta.source_ids ?? []) if (!sources.has(id)) out.push(`${where}: cites ${id}, which is not in sources`);
    for (const id of meta.experiment_ids ?? []) if (!experiments.has(id)) out.push(`${where}: cites ${id}, which is not in experiments`);
    if ((meta.evidence === "E2" || meta.evidence === "E3") && !(meta.experiment_ids ?? []).length) out.push(`${where}: graded ${meta.evidence} and names no experiment`);
    if ((meta.evidence === "E0" || meta.evidence === "E1") && !(meta.source_ids ?? []).length) out.push(`${where}: graded ${meta.evidence} and names no source`);
    if (body.length > 1600) out.push(`${where}: over 1600 characters. Split it.`);
  }
  for (const { file, meta } of ledger.findings) {
    if (meta.superseded_by && !findings.has(meta.superseded_by)) out.push(`findings/${file}: superseded_by ${meta.superseded_by}, which does not exist`);
  }

  if (ledger.sources.length > CAPS.sources) out.push(`sources: over ${CAPS.sources} rows. Mark dead ones and prune.`);
  if (ledger.hypotheses.length > CAPS.hypotheses) out.push(`hypotheses: over ${CAPS.hypotheses} rows.`);
  if (ledger.findings.length > CAPS.findings) out.push(`findings: over ${CAPS.findings} files. Merge or supersede before adding.`);
  return out;
}

/**
 * Metrics of the committed scorecard that are short of their target: where the lab should look.
 * @param {string} root lab folder
 * @param {Record<string, number>} [scorecard] the scorecard to read instead of the committed one (the build passes the one it just computed)
 * @returns {{ id: string, value: number, target: number, better: string }[]}
 */
export function frontier(root, scorecard) {
  const cardFile = path.join(root, "baseline.scorecard.json");
  const rulesFile = path.join(root, "harness/thresholds.json");
  if ((!scorecard && !fs.existsSync(cardFile)) || !fs.existsSync(rulesFile)) return [];
  const card = scorecard ?? JSON.parse(fs.readFileSync(cardFile, "utf8"));
  const rules = JSON.parse(fs.readFileSync(rulesFile, "utf8")).metrics;
  const out = [];
  for (const [id, value] of Object.entries(card)) {
    const parts = id.split(".");
    let rule;
    for (let n = parts.length; n > 0 && !rule; n -= 1) rule = rules[parts.slice(0, n).join(".")];
    if (!rule || rule.target === undefined) continue;
    const short = rule.better === "higher" ? value < rule.target : value > rule.target;
    if (short) out.push({ id, value: /** @type {number} */ (value), target: rule.target, better: rule.better });
  }
  return out;
}

/**
 * INDEX.md: the page a run reads first.
 * @param {string} root lab folder
 * @param {Record<string, number>} [scorecard] see `frontier`
 * @returns {string}
 */
export function index(root, scorecard) {
  const ledger = load(root);
  const today = new Date().toISOString().slice(0, 10);
  const live = ledger.findings.filter((f) => !f.meta.superseded_by);
  const lines = [
    "# Lab index",
    "",
    "Generated by `node design/lab/tools/ledger.mjs index`. Do not edit. Read this first, then `PROGRAM.md`.",
    "",
    `${ledger.sources.length} sources, ${ledger.hypotheses.length} hypotheses, ${ledger.experiments.length} experiments, ${live.length} findings in force. Evaluator \`${harnessHash(root)}\`.`,
    "",
    "## Frontier",
    "",
    "Metrics of the committed tokens that are short of their target. A kept experiment moves at least one of these.",
    "",
    "| Metric | Now | Target |",
    "| --- | --- | --- |",
    ...frontier(root, scorecard).map((m) => `| \`${m.id}\` | ${m.value} | ${m.better === "higher" ? "at least" : "at most"} ${m.target} |`),
    "",
    "## Open hypotheses",
    "",
    ...ledger.hypotheses.filter((h) => h.status === "open").map((h) => `- **${h.id}** (\`${h.metric}\`) ${h.statement}`),
    "",
    "## Parked: need a person or a change to the evaluator",
    "",
    ...ledger.hypotheses.filter((h) => h.status === "parked").map((h) => `- **${h.id}** ${h.statement}${h.why ? ` _${h.why}_` : ""}`),
    "",
    "## Findings in force",
    "",
    ...live.map((f) => `- **${f.meta.id}** [${f.meta.evidence}] ${f.meta.claim} ([file](findings/${f.file}))${f.meta.review_by < today ? " _review overdue_" : ""}`),
    "",
    "## Experiments",
    "",
    "| Id | Date | Hypothesis | Verdict | Change |",
    "| --- | --- | --- | --- | --- |",
    ...ledger.experiments.map((e) => `| ${e.id} | ${e.date} | ${e.hypothesis_id} | ${e.verdict} | ${String(e.change).replaceAll("|", "/").replaceAll("\n", " ")} |`),
    "",
    "## Evidence grades",
    "",
    ...Object.entries(GRADES).map(([grade, meaning]) => `- **${grade}** ${meaning}`),
    "",
  ];
  return `${lines.join("\n")}`;
}

/**
 * Cut a proposed string to a safe single line.
 * @param {unknown} value
 * @param {number} max
 * @returns {string}
 */
function clean(value, max) {
  // Anything but a string or a number is stored as its JSON, never asked to describe itself.
  const text = typeof value === "string" ? value : typeof value === "number" ? String(value) : value == null ? "" : JSON.stringify(value) ?? "";
  // eslint-disable-next-line no-control-regex
  const line = text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  // Cut by code point, so a cut never leaves half a character behind.
  return Array.from(line.toWellFormed()).slice(0, max).join("");
}

/**
 * @param {any[]} rows
 * @param {string} prefix
 * @returns {string}
 */
function nextId(rows, prefix) {
  const top = Math.max(0, ...rows.map((row) => Number(String(row.id).slice(2)) || 0));
  return `${prefix}-${String(top + 1).padStart(4, "0")}`;
}

/**
 * Append the rows of one cycle. The verdict and every number come from the
 * gate's output; the proposal supplies only words, which are cut to length.
 * @param {string} root lab folder
 * @param {{ proposal: any, verdict: any, scout?: any, baseSha?: string, runUrl?: string, costCents?: number, date?: string, by?: string }} input
 * @returns {{ experiment: string, hypothesis: string, sources: string[] }}
 */
export function record(root, input) {
  const ledger = load(root);
  const date = input.date ?? new Date().toISOString().slice(0, 10);
  if (!DATE.test(date)) throw new Error("date must be YYYY-MM-DD");
  const append = (/** @type {string} */ file, /** @type {object} */ row) => fs.appendFileSync(path.join(root, "ledger", file), `${JSON.stringify(row)}\n`);

  // Sources the scout found, if any: new URLs only, principle-only unless a person later says otherwise.
  const added = [];
  const known = new Set(ledger.sources.map((s) => s.url));
  for (const s of Array.isArray(input.scout?.sources) ? input.scout.sources.slice(0, 8) : []) {
    const url = clean(s.url, 300);
    if (!/^https:\/\/[^\s]+$/.test(url) || known.has(url)) continue;
    const row = {
      id: nextId(ledger.sources, "S"), url, title: clean(s.title, 200) || url, kind: clean(s.kind, 20) || "unknown",
      licence: clean(s.licence, 80) || "unknown", use: "principle-only", tier: 2, first_seen: date, last_checked: date, status: "active",
      watch: clean(s.watch, 200),
    };
    ledger.sources.push(row);
    known.add(url);
    append("sources.jsonl", row);
    added.push(row.id);
  }

  const sourceIds = new Set(ledger.sources.map((s) => s.id));
  const proposal = input.proposal ?? {};
  let hypothesis = ledger.hypotheses.find((h) => h.id === proposal.hypothesis_id);
  if (!hypothesis) {
    const statement = clean(proposal.statement, 400);
    const metric = clean(proposal.metric, 80);
    if (!statement || !metric) throw new Error("The proposal names no known hypothesis and gives no statement and metric for a new one.");
    hypothesis = {
      id: nextId(ledger.hypotheses, "H"), date, statement, metric,
      source_ids: (Array.isArray(proposal.source_ids) ? proposal.source_ids : []).map((id) => clean(id, 6)).filter((id) => sourceIds.has(id)),
      status: "open",
    };
    ledger.hypotheses.push(hypothesis);
    append("hypotheses.jsonl", hypothesis);
  }

  const verdict = input.verdict ?? {};
  const outcome = ["keep", "discard"].includes(verdict.verdict) ? verdict.verdict : "crash";
  const changes = (/** @type {any} */ list) => (Array.isArray(list) ? list.slice(0, 60).map((c) => ({ id: clean(c.id, 80), base: Number(c.base), candidate: Number(c.candidate) })) : []);
  const experiment = {
    id: nextId(ledger.experiments, "E"), date, hypothesis_id: hypothesis.id, by: input.by === "person" ? "person" : "lab",
    change: clean(proposal.change, 600) || "(no description given)",
    prediction: clean(proposal.prediction, 300),
    verdict: outcome,
    reasons: (Array.isArray(verdict.reasons) ? verdict.reasons : []).map((r) => clean(r, 200)).slice(0, 6),
    improved: changes(verdict.improved), regressed: changes(verdict.regressed),
    gate_failures: (Array.isArray(verdict.gateFailures) ? verdict.gateFailures : []).map((f) => clean(f, 200)).slice(0, 20),
    judged: Number(verdict.judged) || 0,
    base_sha: /^[0-9a-f]{7,40}$/.test(input.baseSha ?? "") ? input.baseSha : "",
    harness_hash: harnessHash(root),
    cost_cents: Number.isFinite(input.costCents) ? input.costCents : null,
    run_url: /^https:\/\/github\.com\/[^\s]+$/.test(input.runUrl ?? "") ? input.runUrl : "",
  };
  append("experiments.jsonl", experiment);

  // A hypothesis is settled by a kept experiment. A discard leaves it open: one failed attempt is not a refutation.
  if (outcome === "keep" && hypothesis.status === "open") {
    const file = path.join(root, "ledger/hypotheses.jsonl");
    const rows = readLines(file).map((h) => (h.id === hypothesis.id ? { ...h, status: "kept" } : h));
    fs.writeFileSync(file, `${rows.map((h) => JSON.stringify(h)).join("\n")}\n`);
  }
  fs.writeFileSync(path.join(root, "INDEX.md"), index(root));
  return { experiment: experiment.id, hypothesis: hypothesis.id, sources: added };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const value = (/** @type {string} */ name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const root = path.resolve(value("root") ?? path.join(HERE, ".."));
  const json = (/** @type {string | undefined} */ file) => (file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined);
  try {
    if (command === "check") {
      const found = problems(load(root));
      const current = fs.existsSync(path.join(root, "INDEX.md")) ? fs.readFileSync(path.join(root, "INDEX.md"), "utf8") : "";
      if (current !== index(root)) found.push("INDEX.md is stale. Run: node design/lab/tools/ledger.mjs index");
      for (const problem of found) console.error(problem);
      console.log(found.length ? `ledger: ${found.length} problem(s)` : "ledger: in order");
      process.exitCode = found.length ? 1 : 0;
    } else if (command === "index") {
      fs.writeFileSync(path.join(root, "INDEX.md"), index(root));
      console.log("wrote INDEX.md");
    } else if (command === "harness-hash") {
      console.log(harnessHash(root));
    } else if (command === "record") {
      const cost = Number(value("cost-cents"));
      const result = record(root, {
        proposal: json(value("proposal")), verdict: json(value("verdict")), scout: json(value("scout")),
        baseSha: value("base-sha"), runUrl: value("run-url"), costCents: Number.isFinite(cost) && value("cost-cents") !== undefined ? cost : undefined,
        date: value("date"), by: value("by"),
      });
      console.log(JSON.stringify(result));
    } else {
      console.error("Usage: ledger.mjs check | index | harness-hash | record --proposal <file> --verdict <file>");
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error));
    process.exitCode = 1;
  }
}
