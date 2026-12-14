#!/usr/bin/env node
// Record a check that passes when a command exits 0. The evidence is the command and its last lines.
//   node run-check.mjs --id dev.unit-tests [--kind regression] -- npm test
import { spawnSync } from "node:child_process";
import { outPath, parseArgs, record } from "../lib/results.mjs";

const { opts, rest } = parseArgs(process.argv.slice(2));
if (typeof opts.id !== "string" || rest.length === 0) {
  console.error("usage: run-check.mjs --id <department>.<name> [--kind regression|capability] -- <command> [args...]");
  process.exit(2);
}
const started = Date.now();
const run = spawnSync(rest[0], rest.slice(1), { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, shell: false });
const seconds = Math.round((Date.now() - started) / 100) / 10;
const output = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim().split("\n").slice(-6).join(" / ");
const ok = run.status === 0;
const check = { id: opts.id, kind: opts.kind, status: ok ? "pass" : "fail", value: seconds, threshold: "exit 0",
  evidence: `$ ${rest.join(" ")} -> ${run.error ? run.error.message : `exit ${run.status}`} in ${seconds}s${output ? `: ${output}` : ""}` };
record(outPath(opts), [check]);
console.log(`${check.status.toUpperCase()} ${check.id}`);
