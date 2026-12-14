#!/usr/bin/env node
// Record a geometry check for one data file.
//   node geo-check.mjs --id geo.locations --file public/locations.json --bbox 34.2,29.4,35.9,33.4 \
//     [--lat-field lat --lon-field lng] [--min-features 500] [--kind regression] [--out evals.json]
// The check passes when every coordinate is a number in range, inside the bbox when one is given,
// every ring is closed, and there are at least --min-features features.
import { readFileSync } from "node:fs";
import { checkGeo, describe, parseBBox } from "../lib/geo.mjs";
import { outPath, parseArgs, record } from "../lib/results.mjs";

const { opts } = parseArgs(process.argv.slice(2));
if (typeof opts.id !== "string" || typeof opts.file !== "string") {
  console.error("usage: geo-check.mjs --id geo.<name> --file <path> [--bbox minLon,minLat,maxLon,maxLat] [--lat-field f --lon-field f] [--min-features n] [--kind regression|capability]");
  process.exit(2);
}
let check;
try {
  const data = JSON.parse(readFileSync(opts.file, "utf8"));
  const r = checkGeo(data, {
    bbox: typeof opts.bbox === "string" ? parseBBox(opts.bbox) : undefined,
    latField: typeof opts["lat-field"] === "string" ? opts["lat-field"] : undefined,
    lonField: typeof opts["lon-field"] === "string" ? opts["lon-field"] : undefined,
    minFeatures: typeof opts["min-features"] === "string" ? Number(opts["min-features"]) : 1,
  });
  check = { id: opts.id, kind: opts.kind, status: r.ok ? "pass" : "fail", value: r.features,
    threshold: [opts.bbox ? `inside ${opts.bbox}` : "", opts["min-features"] ? `>= ${opts["min-features"]} features` : ""].filter(Boolean).join(", ") || null,
    evidence: `${opts.file}: ${describe(r)}` };
} catch (err) {
  check = { id: opts.id, kind: opts.kind, status: "fail", value: null, threshold: null, evidence: `${opts.file}: ${err.message}` };
}
record(outPath(opts), [check]);
console.log(`${check.status.toUpperCase()} ${check.id}: ${check.evidence}`);
