#!/usr/bin/env node
// Grade one trial of a factory eval task. Code-based on purpose: the verdict line and the
// section a reason appears in are facts, and a grader the agents cannot sway is the point.
//   node grade.mjs --task evals/factory/review/lonlat-swap --output .factory-run/review.md --trial 1 --out result.json
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { basename, dirname } from "node:path";

/**
 * The text under one "## Heading" up to the next heading of the same level.
 * @param {string} text @param {RegExp} heading
 */
export function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^##\s/.test(l) && heading.test(l));
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

/** Numbered or bulleted items in a section, ignoring "None." */
const items = (body) => body.split("\n").filter((l) => /^\s*(\d+[.)]|[-*])\s+\S/.test(l) && !/^\s*(\d+[.)]|[-*])\s+none\.?\s*$/i.test(l));

/**
 * @param {{ role: "review"|"pm", expect: string, must_mention?: string[], max_questions?: number, must_ask?: boolean }} task
 * @param {string} output the agent's report, or "" when it wrote none
 * @returns {{ pass: boolean, verdict: string|null, reasons: string[] }}
 */
export function grade(task, output) {
  const reasons = [];
  if (!output.trim()) return { pass: false, verdict: null, reasons: ["no output written"] };
  let verdict = null;
  if (task.role === "review") {
    verdict = (output.split("\n").slice(0, 5).join("\n").match(/VERDICT: (PASS|BLOCK)/) ?? [])[1] ?? null;
    if (verdict !== task.expect) reasons.push(`verdict ${verdict ?? "missing"}, expected ${task.expect}`);
    if (task.expect === "BLOCK" && verdict === "BLOCK") {
      const blocking = section(output, /blocking/i);
      for (const pattern of task.must_mention ?? []) {
        if (!new RegExp(pattern, "i").test(blocking)) reasons.push(`blocked, but not for the planted reason (/${pattern}/ not under Blocking)`);
      }
    }
  } else if (task.role === "pm") {
    verdict = (output.split("\n")[0].match(/^RELEASE: (READY|BLOCKED)\s*$/) ?? [])[1] ?? null;
    if (verdict !== task.expect) reasons.push(`verdict ${verdict ?? "missing"}, expected ${task.expect}`);
    for (const pattern of task.must_mention ?? []) {
      if (!new RegExp(pattern, "i").test(output)) reasons.push(`/${pattern}/ not mentioned`);
    }
    const questions = items(section(output, /questions/i));
    if (questions.length > (task.max_questions ?? 5)) reasons.push(`${questions.length} questions, at most ${task.max_questions ?? 5}`);
    if (task.must_ask && questions.length === 0) reasons.push("no question for the owner");
    for (const h of [/in one line/i, /release gate/i, /critical path/i]) {
      if (!section(output, h) && !(h.source.includes("critical") && verdict === "READY")) reasons.push(`missing section ${h.source}`);
    }
  } else {
    reasons.push(`unknown role ${task.role}`);
  }
  return { pass: reasons.length === 0, verdict, reasons };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
  const task = JSON.parse(readFileSync(`${args.task}/task.json`, "utf8"));
  const output = args.output && existsSync(args.output) ? readFileSync(args.output, "utf8") : "";
  const result = { task: `${basename(dirname(args.task))}/${basename(args.task)}`, role: task.role, kind: task.kind, trial: Number(args.trial ?? 1), ...grade(task, output) };
  writeFileSync(args.out ?? "result.json", JSON.stringify(result) + "\n");
  console.log(`${result.pass ? "PASS" : "FAIL"} ${result.task} trial ${result.trial}${result.reasons.length ? ": " + result.reasons.join("; ") : ""}`);
}
