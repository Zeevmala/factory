import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import {
  firstDifference, getPath, globToRegExp, haversineM, initScript, matchState, matchValue, mulberry32, parseScenario, stableStringify,
} from "../lib/drive.mjs";
import { fileFor, normaliseBase, serve } from "../lib/serve.mjs";

const bin = (name) => join(dirname(fileURLToPath(import.meta.url)), "..", "bin", name);
const minimal = (extra = {}) => ({ name: "home", steps: [{ wait: "canvas" }], ...extra });

test("the seeded generator repeats exactly and differs by seed", () => {
  const a = mulberry32(42); const b = mulberry32(42); const c = mulberry32(43);
  const xs = Array.from({ length: 5 }, a);
  assert.deepEqual(xs, Array.from({ length: 5 }, b));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, c));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test("the init script seeds Math.random and crypto in the page, and marks the run", () => {
  const sandbox = { window: {}, Math: Object.create(Math), crypto: { getRandomValues: null, randomUUID: null }, Uint8Array, Object, JSON };
  sandbox.window = sandbox;
  runInNewContext(initScript({ seed: 7, cryptoSeed: true, scenario: "home", clock: null }), sandbox);
  const expected = mulberry32(7);
  assert.equal(sandbox.Math.random(), expected());
  assert.equal(sandbox.window.__FACTORY__.seed, 7);
  assert.equal(sandbox.window.__FACTORY__.scenario, "home");
  const uuid = sandbox.crypto.randomUUID();
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const again = { window: {}, Math: Object.create(Math), crypto: {}, Uint8Array, Object, JSON };
  again.window = again;
  runInNewContext(initScript({ seed: 7, cryptoSeed: true, scenario: "home", clock: null }), again);
  again.Math.random();
  assert.equal(again.crypto.randomUUID(), uuid, "the same seed gives the same UUID");
});

test("crypto stays real unless the scenario asks for crypto_seed", () => {
  const real = () => "real";
  const sandbox = { Math: Object.create(Math), crypto: { randomUUID: real }, Uint8Array, Object, JSON };
  sandbox.window = sandbox;
  runInNewContext(initScript({ seed: 1, cryptoSeed: false, scenario: "x", clock: null }), sandbox);
  assert.equal(sandbox.crypto.randomUUID, real);
});

test("a minimal scenario gets safe defaults: phone, seed 1, fixed clock, local network only", () => {
  const sc = parseScenario(minimal());
  assert.equal(sc.viewport.name, "phone");
  assert.equal(sc.viewport.width, 390);
  assert.equal(sc.seed, 1);
  assert.deepEqual(sc.clock, { at: "2026-06-21T09:00:00Z", mode: "fixed" });
  assert.equal(sc.kind, "regression");
  assert.deepEqual(sc.allow, []);
  assert.equal(sc.serviceWorkers, "block");
  assert.equal(sc.steps[0].state, "visible");
});

test("scenario errors name the file and the field", () => {
  assert.throws(() => parseScenario({ name: "Home Page", steps: [{ wait: "x" }] }, { file: "a.json" }), /a\.json: name "Home Page"/);
  assert.throws(() => parseScenario(minimal({ steps: [] })), /steps must be a non-empty array/);
  assert.throws(() => parseScenario(minimal({ steps: [{ click: "a", fill: ["b", "c"] }] })), /steps\[0\] must have exactly one of/);
  assert.throws(() => parseScenario(minimal({ steps: [{ jump: 1 }] })), /got jump/);
  assert.throws(() => parseScenario(minimal({ clock: { mode: "slow" } })), /clock\.mode/);
  assert.throws(() => parseScenario(minimal({ clock: false, steps: [{ tick: 100 }] })), /tick step needs a clock/);
  assert.throws(() => parseScenario(minimal({ geolocation: { latitude: 120, longitude: 34 } })), /geolocation/);
  assert.throws(() => parseScenario(minimal({ schema: "factory-drive/2" })), /schema must be/);
  assert.throws(() => parseScenario(minimal({ steps: [{ autopilot: 0 }] })), /autopilot\.actions/);
});

test("every step kind parses to what the driver expects", () => {
  const sc = parseScenario(minimal({
    clock: { at: "2026-01-01T00:00:00Z", mode: "manual" },
    steps: [
      { goto: "/?lang=he" }, { wait: { selector: ".x", state: "attached" } }, { click: "role=button[name='Go']" },
      { fill: ["input", "Haifa"] }, { press: "Enter" }, { press: ["input", "Tab"] }, { tick: 1500, note: "debounce" },
      { expect: { selector: "li", count: { gte: 3 } } }, { expect: { selector: "h1", text: "^Route" } },
      { state: { phase: "ready" } }, { until: { "route.length": { gt: 0 } }, timeout: 5000 }, { screenshot: "after" }, { autopilot: 12 },
    ],
  }));
  const kinds = sc.steps.map((s) => s.kind);
  assert.deepEqual(kinds, ["goto", "wait", "click", "fill", "press", "press", "tick", "expect", "expect", "state", "until", "screenshot", "autopilot"]);
  assert.equal(sc.steps[5].selector, "input");
  assert.equal(sc.steps[7].visible, false, "a count expectation does not also demand visibility");
  assert.equal(sc.steps[8].visible, true);
  assert.equal(sc.steps[10].timeout, 5000);
  assert.equal(sc.steps[12].actions, 12);
});

test("paths read nested values, array indexes and lengths", () => {
  const s = { route: { legs: [{ km: 3.2 }] }, name: "abc" };
  assert.deepEqual(getPath(s, "route.legs.0.km"), { found: true, value: 3.2 });
  assert.deepEqual(getPath(s, "route.legs.length"), { found: true, value: 1 });
  assert.deepEqual(getPath(s, "name.length"), { found: true, value: 3 });
  assert.equal(getPath(s, "route.stops.0").found, false);
  assert.equal(getPath(null, "a").found, false);
});

test("matchers: equality, ranges, patterns, lengths, existence", () => {
  assert.equal(matchValue("ready", "ready"), null);
  assert.match(matchValue("loading", "ready"), /expected "ready"/);
  assert.equal(matchValue({ a: 1 }, { a: 1 }), null, "a plain object means deep equality");
  assert.equal(matchValue(5, { gte: 3, lte: 5 }), null);
  assert.match(matchValue(2, { gte: 3 }), />= 3/);
  assert.match(matchValue("5", { gte: 3 }), />= 3/, "a string is not a number");
  assert.equal(matchValue(4, { between: [3, 5] }), null);
  assert.equal(matchValue("Haifa port", { match: "^Haifa" }), null);
  assert.equal(matchValue([1, 2, 3], { length: 3 }), null);
  assert.match(matchValue([1], { length: { gte: 2 } }), /length/);
  assert.deepEqual(matchState({ a: 1 }, { b: { exists: false } }), []);
  assert.deepEqual(matchState({ a: 1 }, { b: 2 }), ["b is missing"]);
});

test("near checks a point by great-circle distance and hints at a swapped lat/lon", () => {
  const tlv = [34.7818, 32.0853];
  assert.equal(matchValue([34.7820, 32.0855], { near: tlv, within_m: 50 }), null);
  assert.equal(matchValue({ lng: 34.7820, lat: 32.0855 }, { near: tlv }), null);
  assert.equal(matchValue({ longitude: 34.7820, latitude: 32.0855 }, { near: tlv }), null);
  assert.match(matchValue([32.0853, 34.7818], { near: tlv, within_m: 50 }), /\[lat, lon\]/);
  const d = haversineM([34.7818, 32.0853], [35.2137, 31.7683]); // Tel Aviv to Jerusalem
  assert.ok(d > 53000 && d < 55000, `got ${d}`);
});

test("globs: ** crosses slashes, * does not", () => {
  assert.ok(globToRegExp("https://tiles.example.com/**").test("https://tiles.example.com/v1/3/4/5.pbf"));
  assert.ok(globToRegExp("https://api.example.com/*.json").test("https://api.example.com/a.json"));
  assert.ok(!globToRegExp("https://api.example.com/*.json").test("https://api.example.com/x/a.json"));
  assert.ok(!globToRegExp("https://a.com/**").test("https://a.com.evil.net/x"));
});

test("determinism compares observations with stable key order", () => {
  assert.equal(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] }), stableStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
  const one = [{ step: 2, what: "state", value: { n: 3, at: 1 } }];
  assert.equal(firstDifference(one, [{ step: 2, what: "state", value: { at: 1, n: 3 } }]), null);
  assert.match(firstDifference(one, [{ step: 2, what: "state", value: { n: 4, at: 1 } }]), /^step 3 \(state\)/);
  assert.match(firstDifference(one, []), /run 1 made 1 observations, run 2 made 0/);
});

test("the server keeps requests inside the build folder and answers byte ranges", async () => {
  const dir = mkdtempSync(join(tmpdir(), "serve-"));
  writeFileSync(join(dir, "index.html"), "<p>hi</p>");
  writeFileSync(join(dir, "data.pmtiles"), "0123456789");
  mkdirSync(join(dir + "2"), { recursive: true });
  writeFileSync(join(dir + "2", "secret.txt"), "no");
  assert.equal(normaliseBase("repo"), "/repo/");
  assert.equal(normaliseBase(""), "/");
  assert.equal(fileFor(dir, "/", "/../" + dir.split("/").pop() + "2/secret.txt"), null, "a sibling folder with the same prefix is outside");
  assert.equal(fileFor(dir, "/repo/", "/other/x"), null);
  const s = await serve(dir, "/repo/");
  try {
    const page = await fetch(`${s.origin}/repo/`);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), "<p>hi</p>");
    const part = await fetch(`${s.origin}/repo/data.pmtiles`, { headers: { range: "bytes=2-4" } });
    assert.equal(part.status, 206);
    assert.equal(await part.text(), "234");
    assert.equal((await fetch(`${s.origin}/repo/data.pmtiles`, { headers: { range: "bytes=50-60" } })).status, 416);
    assert.equal((await fetch(`${s.origin}/elsewhere`)).status, 404);
  } finally {
    await s.close();
  }
});

test("without playwright the driver records skip, and a broken scenario file records fail", () => {
  const dir = mkdtempSync(join(tmpdir(), "drive-"));
  const scen = join(dir, "scenarios");
  mkdirSync(scen);
  writeFileSync(join(scen, "home.json"), JSON.stringify(minimal()));
  writeFileSync(join(scen, "bad.json"), JSON.stringify({ name: "bad", steps: [{ fly: 1 }] }));
  mkdirSync(join(dir, "dist"));
  writeFileSync(join(dir, "dist", "index.html"), "<canvas></canvas>");
  const out = join(dir, "evals.json");
  const r = spawnSync(process.execPath, [bin("drive.mjs"), "--dir", join(dir, "dist"), "--scenarios", scen, "--out", out, "--repeat", "2"],
    { encoding: "utf8", env: { ...process.env, EVALS_TOOLS: dir, NODE_PATH: "" } });
  assert.equal(r.status, 0, r.stderr);
  const checks = Object.fromEntries(JSON.parse(readFileSync(out, "utf8")).checks.map((c) => [c.id, c]));
  assert.equal(checks["qa.drive.home"].status, "skip");
  assert.match(checks["qa.drive.home"].evidence, /playwright is not installed/);
  assert.equal(checks["qa.drive.bad"].status, "fail");
  assert.match(checks["qa.drive.bad"].evidence, /got fly/);
  assert.equal(checks["qa.drive-deterministic"], undefined, "nothing ran, so nothing was compared");
  const strict = spawnSync(process.execPath, [bin("drive.mjs"), "--dir", join(dir, "dist"), "--scenarios", scen, "--out", out, "--strict"],
    { encoding: "utf8", env: { ...process.env, EVALS_TOOLS: dir, NODE_PATH: "" } });
  assert.equal(strict.status, 1, "--strict fails on a broken regression scenario");
});

test("no scenarios folder is not an error", () => {
  const dir = mkdtempSync(join(tmpdir(), "drive-"));
  const r = spawnSync(process.execPath, [bin("drive.mjs"), "--scenarios", join(dir, "none"), "--out", join(dir, "e.json")], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no scenarios/);
});
