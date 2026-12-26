import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkGeo, parseBBox, describe as describeGeo } from "../lib/geo.mjs";
import { makeCheck, record, load, summarize, toMarkdown } from "../lib/results.mjs";

const bin = (name) => join(dirname(fileURLToPath(import.meta.url)), "..", "bin", name);
const ISRAEL = parseBBox("34.2,29.4,35.95,33.4");
const point = (lon, lat, id) => ({ type: "Feature", id, properties: {}, geometry: { type: "Point", coordinates: [lon, lat] } });
const fc = (...features) => ({ type: "FeatureCollection", features });
const square = (ring) => fc({ type: "Feature", id: "sq", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });

test("a clean collection inside its area passes", () => {
  const r = checkGeo(fc(point(34.78, 32.08, "tlv"), point(35.21, 31.77, "jlm")), { bbox: ISRAEL });
  assert.equal(r.ok, true);
  assert.equal(r.features, 2);
});

test("swapped latitude and longitude are named as such, not just out of the box", () => {
  const r = checkGeo(fc(point(32.08, 34.78, "tlv")), { bbox: ISRAEL });
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, { "lat-lon-swapped": 1 });
  assert.match(describeGeo(r), /lat-lon-swapped 1 \(e\.g\. tlv\)/);
});

test("projected metres are told apart from a plain out-of-range degree", () => {
  const r = checkGeo(fc(point(3871000, 3770000, "itm"), point(181, 10, "bad")));
  assert.equal(r.errors["projected-coordinates"], 1);
  assert.equal(r.errors["out-of-range"], 1);
});

test("a point outside the project's area fails", () => {
  const r = checkGeo(fc(point(2.35, 48.85, "paris")), { bbox: ISRAEL });
  assert.deepEqual(r.errors, { "outside-bbox": 1 });
});

test("NaN and null geometries fail", () => {
  const r = checkGeo(fc(point(Number.NaN, 32, "nan"), { type: "Feature", id: "nogeom", properties: {}, geometry: null }));
  assert.equal(r.errors["not-a-number"], 1);
  assert.equal(r.errors["null-geometry"], 1);
});

test("rings: unclosed fails, clockwise exterior only warns (RFC 7946 says should)", () => {
  const open = checkGeo(square([[34.5, 31], [34.6, 31], [34.6, 31.1], [34.5, 31.1]]));
  assert.equal(open.errors["ring-not-closed"] ?? open.errors["ring-too-short"], 1);
  const cw = checkGeo(square([[34.5, 31], [34.5, 31.1], [34.6, 31.1], [34.6, 31], [34.5, 31]]));
  assert.equal(cw.ok, true);
  assert.equal(cw.warnings["ring-winding"], 1);
  const ccw = checkGeo(square([[34.5, 31], [34.6, 31], [34.6, 31.1], [34.5, 31.1], [34.5, 31]]));
  assert.deepEqual(ccw.warnings, {});
});

test("a CRS member naming a projected system fails; WGS84 only warns", () => {
  const projected = { ...fc(point(34.8, 32, 1)), crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::2039" } } };
  assert.equal(checkGeo(projected).errors["non-wgs84-crs"], 1);
  const wgs = { ...fc(point(34.8, 32, 1)), crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } } };
  assert.equal(checkGeo(wgs).ok, true);
});

test("plain point records with named fields are read, and a shrunken dataset fails", () => {
  const rows = [{ id: "a", lat: 32.08, lng: 34.78 }, { id: "b", lat: 31.77, lng: 35.21 }];
  assert.equal(checkGeo(rows, { latField: "lat", lonField: "lng", bbox: ISRAEL }).ok, true);
  const few = checkGeo(rows, { latField: "lat", lonField: "lng", minFeatures: 500 });
  assert.equal(few.errors["too-few-features"], 1);
});

test("parseBBox refuses an inverted or out-of-range box", () => {
  assert.throws(() => parseBBox("35,30,34,31"));
  assert.throws(() => parseBBox("34,30,200,31"));
  assert.throws(() => parseBBox("34,30,35"));
});

test("check ids must name a known department", () => {
  assert.equal(makeCheck({ id: "geo.locations", status: "pass" }).department, "geo");
  assert.equal(makeCheck({ id: "ml.result", status: "fail" }).department, "ml");
  assert.throws(() => makeCheck({ id: "Geo.locations", status: "pass" }));
  assert.throws(() => makeCheck({ id: "maps.locations", status: "pass" }));
  assert.throws(() => makeCheck({ id: "geo.locations", status: "ok" }));
  assert.throws(() => makeCheck({ id: "geo.locations", status: "pass", kind: "smoke" }));
});

test("record replaces a check with the same id and the summary treats skip as not passing", () => {
  const out = join(mkdtempSync(join(tmpdir(), "evals-")), "evals.json");
  record(out, [{ id: "dev.unit", status: "fail" }, { id: "design.home.a11y", status: "pass", kind: "capability" }]);
  record(out, [{ id: "dev.unit", status: "pass", value: 3.2 }]);
  const r = load(out);
  assert.equal(r.checks.length, 2);
  assert.equal(r.checks[0].status, "pass");
  assert.equal(summarize(r).regression_passes, true);
  record(out, [{ id: "geo.data", status: "skip" }]);
  assert.equal(summarize(load(out)).regression_passes, false);
  assert.match(toMarkdown(load(out)), /\| `geo\.data` \| regression \| skip \|/);
});

test("an empty results file does not count as a passing suite", () => {
  const out = join(mkdtempSync(join(tmpdir(), "evals-")), "none.json");
  assert.equal(summarize(load(out)).regression_passes, false);
});

test("the command-line tools write one results file together", () => {
  const dir = mkdtempSync(join(tmpdir(), "evals-cli-"));
  const out = join(dir, "evals.json");
  const data = join(dir, "points.json");
  writeFileSync(data, JSON.stringify(fc(point(34.78, 32.08, "tlv"), point(32.08, 34.78, "swapped"))));
  mkdirSync(join(dir, "dist"));
  writeFileSync(join(dir, "dist", "app.js"), "x".repeat(5000));
  const run = (name, ...args) => spawnSync(process.execPath, [bin(name), ...args, "--out", out], { encoding: "utf8" });
  assert.equal(run("geo-check.mjs", "--id", "geo.points", "--file", data, "--bbox", "34.2,29.4,35.95,33.4").status, 0);
  assert.equal(run("budget-check.mjs", "--id", "site.js-budget", "--dir", join(dir, "dist"), "--ext", ".js", "--max-kb", "1").status, 0);
  assert.equal(run("record.mjs", "--id", "geo.golden", "--status", "pass", "--value", "0.97", "--kind", "capability").status, 0);
  assert.equal(spawnSync(process.execPath, [bin("run-check.mjs"), "--id", "dev.false", "--out", out, "--", "false"]).status, 0);
  const r = JSON.parse(readFileSync(out, "utf8"));
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  assert.equal(by["geo.points"].status, "fail");
  assert.match(by["geo.points"].evidence, /lat-lon-swapped 1/);
  assert.equal(by["site.js-budget"].status, "pass");
  assert.equal(by["geo.golden"].kind, "capability");
  assert.equal(by["dev.false"].status, "fail");
  const strict = spawnSync(process.execPath, [bin("evals-report.mjs"), out, "--strict"], { encoding: "utf8" });
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /FAIL/);
});

test("page-check records skip, not pass, when the browser is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "evals-page-"));
  const out = join(dir, "evals.json");
  const run = spawnSync(process.execPath, [bin("page-check.mjs"), "--dir", dir, "--prefix", "design.home", "--out", out],
    { encoding: "utf8", env: { ...process.env, EVALS_TOOLS: join(dir, "nowhere") } });
  assert.equal(run.status, 0);
  const r = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(r.checks.map((c) => c.status), ["skip", "skip", "skip"]);
});

test("page-check records skip when Playwright is installed but its browser will not launch", () => {
  const dir = mkdtempSync(join(tmpdir(), "evals-page-"));
  const tools = join(dir, "tools");
  const pkg = (name, body) => {
    const p = join(tools, "node_modules", name);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, "package.json"), JSON.stringify({ name, main: "index.js" }));
    writeFileSync(join(p, "index.js"), body);
  };
  writeFileSync(join(dir, "index.html"), "<canvas></canvas>");
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, "package.json"), "{}");
  pkg("playwright", "exports.chromium = { launch: async () => { throw new Error(\"Executable doesn't exist\"); } };");
  pkg("@axe-core/playwright", "exports.default = class {}; exports.AxeBuilder = exports.default;");
  const out = join(dir, "evals.json");
  const run = spawnSync(process.execPath, [bin("page-check.mjs"), "--dir", dir, "--prefix", "design.home", "--out", out],
    { encoding: "utf8", env: { ...process.env, EVALS_TOOLS: tools } });
  assert.equal(run.status, 0, run.stderr);
  const r = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(r.checks.map((c) => c.status), ["skip", "skip", "skip"]);
  assert.match(r.checks[0].evidence, /would not launch/);
});
