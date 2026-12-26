#!/usr/bin/env node
// Record a check whose result a project computed itself (a golden-route score, a population total).
//   node record.mjs --id geo.golden-routes --status pass --value 0.97 --threshold ">= 0.95" --evidence "38 of 39 routes" [--kind capability]
import { outPath, parseArgs, record } from "../lib/results.mjs";

const { opts } = parseArgs(process.argv.slice(2));
if (typeof opts.id !== "string" || typeof opts.status !== "string") {
  console.error("usage: record.mjs --id <department>.<name> --status pass|fail|skip [--value n] [--threshold text] [--evidence text] [--kind regression|capability]");
  process.exit(2);
}
const pick = (k) => (typeof opts[k] === "string" ? opts[k] : undefined);
const [check] = record(outPath(opts), [{ id: opts.id, status: opts.status, kind: pick("kind"), value: pick("value"), threshold: pick("threshold"), evidence: pick("evidence") }]).checks.filter((c) => c.id === opts.id);
console.log(`${check.status.toUpperCase()} ${check.id}`);
