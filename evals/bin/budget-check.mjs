#!/usr/bin/env node
// Record a size budget: the gzip size of every file with the given extensions under a folder.
//   node budget-check.mjs --id site.js-budget --dir dist --ext .js,.css --max-kb 350
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { gzipSync } from "node:zlib";
import { outPath, parseArgs, record } from "../lib/results.mjs";

const { opts } = parseArgs(process.argv.slice(2));
if (typeof opts.id !== "string" || typeof opts.dir !== "string" || typeof opts["max-kb"] !== "string") {
  console.error("usage: budget-check.mjs --id site.<name> --dir <folder> --ext .js,.css --max-kb <n> [--kind regression|capability]");
  process.exit(2);
}
const exts = String(opts.ext ?? ".js,.css").split(",").map((e) => e.trim().toLowerCase());
const maxKb = Number(opts["max-kb"]);
/** @param {string} dir @returns {string[]} */
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
let check;
try {
  const files = walk(opts.dir).filter((p) => exts.includes(extname(p).toLowerCase()));
  const sizes = files.map((p) => ({ p, kb: gzipSync(readFileSync(p)).length / 1024 })).sort((a, b) => b.kb - a.kb);
  const total = Math.round(sizes.reduce((s, f) => s + f.kb, 0) * 10) / 10;
  const top = sizes.slice(0, 3).map((f) => `${f.p} ${f.kb.toFixed(1)} kB`).join(", ");
  check = { id: opts.id, kind: opts.kind, status: files.length && total <= maxKb ? "pass" : "fail", value: total, threshold: `<= ${maxKb} kB gzip`,
    evidence: files.length ? `${files.length} files, ${total} kB gzip; largest: ${top}` : `no ${exts.join("/")} files under ${opts.dir}` };
} catch (err) {
  check = { id: opts.id, kind: opts.kind, status: "fail", value: null, threshold: `<= ${maxKb} kB gzip`, evidence: `${opts.dir}: ${err.message}` };
}
record(outPath(opts), [check]);
console.log(`${check.status.toUpperCase()} ${check.id}: ${check.evidence}`);
