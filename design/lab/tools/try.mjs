#!/usr/bin/env node
/**
 * What an experiment run uses to see where its change stands. One command, no
 * arguments that name a file or a program:
 *
 *   node design/lab/tools/try.mjs             rebuild, run the design system's checks, and print what the gate says
 *   node design/lab/tools/try.mjs --restore   put the tokens back as they were at the start of the run, and rebuild
 *
 * The base is the copy of the tokens the workflow made in `.factory-run/base-tokens`
 * before the run began. The gate here is the token-level one; the cycle's own gate
 * also draws the candidate in a renderer.
 *
 * No dependencies.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { judge, report } from "../harness/gate.mjs";
import { loadThresholds, score } from "../harness/scorecard.mjs";

const DESIGN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = path.resolve(DESIGN, "..", ".factory-run/base-tokens");
const TOKEN_FILES = ["core.tokens.json", "theme.light.tokens.json", "theme.dark.tokens.json"];

/**
 * @param {string[]} args
 * @returns {{ ok: boolean, output: string }}
 */
function node(args) {
  try {
    return { ok: true, output: execFileSync(process.execPath, args, { cwd: path.resolve(DESIGN, ".."), stdio: ["ignore", "pipe", "pipe"] }).toString() };
  } catch (error) {
    const failed = /** @type {{ stdout?: Buffer, stderr?: Buffer }} */ (error);
    return { ok: false, output: `${failed.stdout ?? ""}${failed.stderr ?? ""}` };
  }
}

if (!TOKEN_FILES.every((file) => fs.existsSync(path.join(BASE, file)))) {
  console.error(`No base tokens in ${BASE}. This command is for a lab cycle; by hand, use harness/gate.mjs with --base and --candidate.`);
  process.exit(1);
}

if (process.argv.includes("--restore")) {
  for (const file of TOKEN_FILES) fs.copyFileSync(path.join(BASE, file), path.join(DESIGN, "tokens", file));
  const built = node(["design/scripts/build.mjs"]);
  console.log(built.ok ? "Tokens restored to the start of the run; outputs rebuilt." : `Tokens restored, but the build failed:\n${built.output}`);
  process.exit(built.ok ? 0 : 1);
}

const built = node(["design/scripts/build.mjs", "--fix-components"]);
if (!built.ok) {
  console.log(`The build failed. The token files are not valid as they stand:\n${built.output.split("\n").slice(-12).join("\n")}`);
  process.exit(1);
}
const tests = fs.readdirSync(path.join(DESIGN, "test")).filter((file) => file.endsWith(".test.mjs")).sort().map((file) => `design/test/${file}`);
const tested = node(["--test", ...tests]);
const failing = tested.output.split("\n").filter((line) => line.startsWith("not ok"));
console.log(tested.ok ? "Design system checks: all pass." : `Design system checks: ${failing.length} fail. A change that fails them is discarded.\n${failing.join("\n")}`);
if (!tested.ok) console.log(tested.output.split("\n").filter((line) => /^\s+(error|message):|^\s+'/.test(line)).slice(0, 30).join("\n"));
console.log("");
console.log(report(judge(score(BASE), score(), loadThresholds())));
