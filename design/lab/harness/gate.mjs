/**
 * The gate: decides whether a candidate set of tokens is kept. It scores the
 * base and the candidate with the same harness and applies thresholds.json.
 *
 *   node design/lab/harness/gate.mjs --base <tokens dir> --candidate <tokens dir> [--render [--require-tiles]] [--json]
 *   node design/lab/harness/gate.mjs --report <verdict.json>      a stored verdict as Markdown
 *
 * Keep, when all of these hold:
 *   1. The candidate misses no gate the base holds, is no further from any gate the base misses,
 *      and leaves the parameters the measures are taken at (smallest mark, fill opacities) alone.
 *   2. At least one judged metric that was short of its target moves toward it by more than epsilon.
 *   3. No judged metric moves away from its target by more than epsilon, unless it stays at or past the target.
 * Otherwise discard. A change that moves nothing is a discard: it cost a review and bought nothing.
 *
 * `--render` adds the rendered scenes, held-out ones included. The numbers a
 * proposer reports are never used; only what this file measures counts.
 *
 * Exit code 0 for keep, 3 for discard, 1 for an error.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadThresholds, ruleFor, score } from "./scorecard.mjs";

/**
 * @typedef {{ id: string, base: number, candidate: number, why: string }} Change
 * @typedef {{ verdict: "keep" | "discard", reasons: string[], improved: Change[], regressed: Change[], gateFailures: string[], judged: number, notes?: string[], base: Record<string, number>, candidate: Record<string, number> }} Verdict
 */

/**
 * Compare two scorecards.
 * @param {Record<string, number>} base
 * @param {Record<string, number>} candidate
 * @param {Record<string, any>} thresholds
 * @returns {Verdict}
 */
export function judge(base, candidate, thresholds) {
  /** @type {Change[]} */
  const improved = [];
  /** @type {Change[]} */
  const regressed = [];
  const gateFailures = [];
  let judged = 0;

  for (const [id, after] of Object.entries(candidate)) {
    if (id.startsWith("param.")) {
      // A measurement parameter: the size and opacities the other measures are taken at.
      if (base[id] !== undefined && base[id] !== after) gateFailures.push(`${id.slice(6)} changed from ${base[id]} to ${after}: the measures are taken at this value, so a person changes it, with the thresholds`);
      continue;
    }
    const rule = ruleFor(thresholds, id);
    if (!rule) continue;
    judged += 1;
    const sign = rule.better === "higher" ? 1 : -1;
    const before = base[id];
    // How far a value is on the good side of a line; negative means short of it.
    const past = (/** @type {number} */ value, /** @type {number} */ line) => sign * (value - line);

    if (rule.gate !== undefined && past(after, rule.gate) < 0 && (before === undefined || past(before, rule.gate) >= 0 || past(after, rule.gate) < past(before, rule.gate))) {
      gateFailures.push(`${id} = ${after}, must be ${rule.better === "higher" ? "at least" : "at most"} ${rule.gate}${before === undefined ? "" : ` (was ${before})`}`);
    }
    if (before === undefined) continue;

    const epsilon = Math.max(thresholds.epsilon.absolute, thresholds.epsilon.relative * Math.abs(before));
    const gain = sign * (after - before);
    const enough = rule.target === undefined ? Infinity : rule.target;
    const shortBefore = rule.target === undefined || past(before, enough) < 0;
    const shortAfter = rule.target === undefined || past(after, enough) < 0;
    if (gain > epsilon && shortBefore) improved.push({ id, base: before, candidate: after, why: rule.why });
    if (gain < -epsilon && shortAfter) regressed.push({ id, base: before, candidate: after, why: rule.why });
  }
  for (const id of Object.keys(base)) {
    if (!(id in candidate) && (id.startsWith("param.") || ruleFor(thresholds, id))) gateFailures.push(`${id} is no longer measured: the candidate removed what it measures`);
  }

  const reasons = [];
  if (gateFailures.length) reasons.push(`${gateFailures.length} gate(s) missed`);
  if (regressed.length) reasons.push(`${regressed.length} metric(s) moved away from target`);
  if (!improved.length) reasons.push("nothing short of its target improved");
  return { verdict: reasons.length ? "discard" : "keep", reasons, improved, regressed, gateFailures, judged, base, candidate };
}

/**
 * A verdict as the Markdown a pull request shows.
 * @param {Verdict} verdict
 * @returns {string}
 */
export function report(verdict) {
  const row = (/** @type {Change} */ c) => `| \`${c.id}\` | ${c.base} | ${c.candidate} | ${c.why} |`;
  const table = (/** @type {Change[]} */ changes) => ["| Metric | Base | Candidate | What it measures |", "| --- | --- | --- | --- |", ...changes.map(row)].join("\n");
  const lines = [`**Verdict: ${verdict.verdict}**${verdict.reasons.length ? ` (${verdict.reasons.join("; ")})` : ""}. ${verdict.judged} metrics judged.`];
  if (verdict.notes?.length) lines.push("", ...verdict.notes);
  if (verdict.gateFailures.length) lines.push("", "Gates missed:", ...verdict.gateFailures.map((f) => `- ${f}`));
  if (verdict.improved.length) lines.push("", "Improved:", "", table(verdict.improved));
  if (verdict.regressed.length) lines.push("", "Moved away from target:", "", table(verdict.regressed));
  return lines.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dir = (/** @type {string} */ name) => {
    const at = args.indexOf(`--${name}`);
    if (at < 0 || !args[at + 1]) throw new Error(`Missing --${name} <tokens dir>`);
    return path.resolve(args[at + 1]);
  };
  /** @type {string[]} */
  const notes = [];
  if (args.includes("--report")) {
    const stored = JSON.parse(fs.readFileSync(path.resolve(args[args.indexOf("--report") + 1]), "utf8"));
    console.log(report({ reasons: [], improved: [], regressed: [], gateFailures: [], judged: 0, ...stored }));
    process.exit(0);
  }
  try {
    const cards = { base: score(dir("base")), candidate: score(dir("candidate")) };
    if (args.includes("--render")) {
      const { render } = await import("./render.mjs");
      const requireTiles = args.includes("--require-tiles");
      Object.assign(cards.candidate, await render({ tokens: dir("candidate"), requireTiles }));
      try {
        Object.assign(cards.base, await render({ tokens: dir("base"), requireTiles }));
      } catch (error) {
        // A base from before a token the recipes need cannot be drawn. The candidate's
        // rendered metrics are then held to their gates and compared with nothing.
        notes.push(`The base could not be rendered (${error instanceof Error ? error.message : error}); rendered metrics are held to their gates only.`);
      }
    }
    const verdict = judge(cards.base, cards.candidate, loadThresholds());
    verdict.notes = notes;
    console.log(args.includes("--json") ? JSON.stringify(verdict, null, 2) : report(verdict));
    process.exitCode = verdict.verdict === "keep" ? 0 : 3;
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error));
    process.exitCode = 1;
  }
}
