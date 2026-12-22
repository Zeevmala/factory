// The pure half of the driver (evals/bin/drive.mjs): scenario parsing, the seeded random source
// injected into the page, state matchers and the determinism fingerprint. No browser and no
// dependencies, so all of it is tested with `node --test`.
// Contract: evals/DRIVE.md (schema "factory-drive/1").

export const DRIVE_SCHEMA = "factory-drive/1";
export const VIEWPORTS = Object.freeze({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } });
export const STEP_KINDS = Object.freeze(["goto", "wait", "click", "fill", "press", "tick", "expect", "state", "until", "screenshot", "autopilot"]);
export const DEFAULT_CLOCK = Object.freeze({ at: "2026-06-21T09:00:00Z", mode: "fixed" });
const NAME = /^[a-z0-9][a-z0-9_-]{0,47}$/;

/**
 * Seeded 32-bit generator (mulberry32). Same seed, same sequence, on every machine.
 * @param {number} seed
 * @returns {() => number} values in [0, 1)
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The script added to every page before its own scripts run. It sets `window.__FACTORY__` (so an
 * app can switch on its test hook), replaces Math.random with a seeded generator and, when asked,
 * makes crypto.getRandomValues and crypto.randomUUID seeded too.
 * @param {{ seed: number, cryptoSeed: boolean, scenario: string, clock: { at: string, mode: string } | null }} o
 * @returns {string}
 */
export function initScript(o) {
  const meta = JSON.stringify({ schema: DRIVE_SCHEMA, seed: o.seed, scenario: o.scenario, clock: o.clock });
  return `(() => {
  const mulberry32 = ${mulberry32.toString()};
  const rand = mulberry32(${Number(o.seed) >>> 0});
  Object.defineProperty(window, "__FACTORY__", { value: Object.freeze(${meta}), configurable: false, writable: false });
  Math.random = rand;
  ${o.cryptoSeed ? `
  const bytes = mulberry32(${(Number(o.seed) ^ 0x9e3779b9) >>> 0});
  crypto.getRandomValues = (arr) => {
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < u8.length; i++) u8[i] = Math.floor(bytes() * 256);
    return arr;
  };
  crypto.randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  };` : ""}
})();`;
}

/**
 * Turn a URL glob into a RegExp: `**` matches anything, `*` anything but "/".
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") { re += ".*"; i++; }
    else if (c === "*") re += "[^/]*";
    else re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Validate a scenario and fill in its defaults. Throws an Error naming the file and the field.
 * @param {unknown} raw parsed JSON
 * @param {{ file?: string, name?: string, kind?: string }} [ctx]
 */
export function parseScenario(raw, ctx = {}) {
  const where = ctx.file ? `${ctx.file}: ` : "";
  const fail = (msg) => { throw new Error(`${where}${msg}`); };
  if (!isObj(raw)) fail("a scenario is a JSON object");
  if (raw.schema !== undefined && raw.schema !== DRIVE_SCHEMA) fail(`schema must be "${DRIVE_SCHEMA}"`);
  const name = String(raw.name ?? ctx.name ?? "");
  if (!NAME.test(name)) fail(`name "${name}" must be lower case letters, digits, - or _ (it becomes part of a check id)`);
  const kind = raw.kind ?? ctx.kind ?? "regression";
  if (kind !== "regression" && kind !== "capability") fail(`kind must be regression or capability`);

  let viewport = raw.viewport ?? "phone";
  if (typeof viewport === "string") {
    if (!VIEWPORTS[viewport]) fail(`viewport must be phone, desktop or { width, height }`);
    viewport = { name: viewport, ...VIEWPORTS[viewport] };
  } else if (isObj(viewport) && Number.isInteger(viewport.width) && Number.isInteger(viewport.height)) {
    viewport = { name: `${viewport.width}x${viewport.height}`, width: viewport.width, height: viewport.height };
  } else fail(`viewport must be phone, desktop or { width, height }`);

  const seed = raw.seed ?? 1;
  if (!Number.isInteger(seed)) fail("seed must be an integer");

  let clock = raw.clock === undefined ? { ...DEFAULT_CLOCK } : raw.clock;
  if (clock !== null && clock !== false) {
    if (!isObj(clock)) fail(`clock must be { at, mode } or false`);
    clock = { at: clock.at ?? DEFAULT_CLOCK.at, mode: clock.mode ?? DEFAULT_CLOCK.mode };
    if (Number.isNaN(Date.parse(clock.at))) fail(`clock.at "${clock.at}" is not a date`);
    if (clock.mode !== "fixed" && clock.mode !== "manual") fail(`clock.mode must be fixed or manual`);
  } else clock = null;

  const geo = raw.geolocation;
  if (geo !== undefined && !(isObj(geo) && Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)
      && Math.abs(geo.latitude) <= 90 && Math.abs(geo.longitude) <= 180)) {
    fail("geolocation must be { latitude, longitude } in degrees (WGS84)");
  }
  const network = isObj(raw.network) ? raw.network : {};
  const allow = Array.isArray(network.allow) ? network.allow.map(String) : [];
  const fixtures = isObj(network.fixtures) ? Object.entries(network.fixtures).map(([g, f]) => ({ glob: g, re: globToRegExp(g), file: String(f) })) : [];
  const consoleAllow = (isObj(raw.console) && Array.isArray(raw.console.allow) ? raw.console.allow : []).map((r) => new RegExp(String(r)));

  if (!Array.isArray(raw.steps) || raw.steps.length === 0) fail("steps must be a non-empty array");
  const steps = raw.steps.map((s, i) => parseStep(s, i, fail));
  if (clock === null && steps.some((s) => s.kind === "tick")) {
    fail("a tick step needs a clock (fixed or manual)");
  }

  return {
    name, kind, viewport, seed, clock, steps,
    description: String(raw.description ?? ""),
    path: String(raw.path ?? "/"),
    cryptoSeed: raw.crypto_seed === true,
    geolocation: geo ? { latitude: geo.latitude, longitude: geo.longitude, accuracy: Number.isFinite(geo.accuracy) ? geo.accuracy : 20 } : null,
    locale: String(raw.locale ?? "en-US"),
    timezone: String(raw.timezone ?? "UTC"),
    allow: allow.map((g) => ({ glob: g, re: globToRegExp(g) })),
    fixtures,
    consoleAllow,
    serviceWorkers: raw.service_workers === "allow" ? "allow" : "block",
    timeout: Number.isFinite(raw.timeout) ? raw.timeout : 10000,
  };
}

function parseStep(s, i, fail) {
  const at = `steps[${i}]`;
  if (!isObj(s)) fail(`${at} must be an object with one action`);
  const keys = Object.keys(s).filter((k) => k !== "note" && k !== "timeout");
  if (keys.length !== 1 || !STEP_KINDS.includes(keys[0])) {
    fail(`${at} must have exactly one of ${STEP_KINDS.join(", ")} (plus optional note, timeout); got ${keys.join(", ") || "none"}`);
  }
  const kind = keys[0];
  const v = s[kind];
  const step = { kind, note: s.note ? String(s.note) : "", timeout: Number.isFinite(s.timeout) ? s.timeout : null };
  const str = (x, what) => { if (typeof x !== "string" || !x) fail(`${at}.${kind} needs ${what}`); return x; };
  switch (kind) {
    case "goto": return { ...step, path: str(v, "a path") };
    case "click": return { ...step, selector: str(v, "a selector") };
    case "screenshot": {
      if (!NAME.test(String(v))) fail(`${at}.screenshot name must be lower case letters, digits, - or _`);
      return { ...step, name: String(v) };
    }
    case "wait": {
      if (typeof v === "string") return { ...step, selector: str(v, "a selector"), state: "visible" };
      if (!isObj(v)) fail(`${at}.wait needs a selector or { selector, state }`);
      const state = v.state ?? "visible";
      if (!["visible", "attached", "hidden", "detached"].includes(state)) fail(`${at}.wait.state must be visible, attached, hidden or detached`);
      return { ...step, selector: str(v.selector, "a selector"), state };
    }
    case "fill": {
      if (!Array.isArray(v) || v.length !== 2) fail(`${at}.fill needs [selector, text]`);
      return { ...step, selector: str(v[0], "a selector"), text: String(v[1]) };
    }
    case "press": {
      if (typeof v === "string") return { ...step, key: str(v, "a key"), selector: null };
      if (!Array.isArray(v) || v.length !== 2) fail(`${at}.press needs a key or [selector, key]`);
      return { ...step, selector: str(v[0], "a selector"), key: str(v[1], "a key") };
    }
    case "tick": {
      if (!Number.isFinite(v) || v <= 0) fail(`${at}.tick needs milliseconds > 0`);
      return { ...step, ms: v };
    }
    case "expect": {
      if (typeof v === "string") return { ...step, selector: v, visible: true, text: null, count: null };
      if (!isObj(v)) fail(`${at}.expect needs a selector or { selector, visible, text, count }`);
      const text = v.text === undefined ? null : new RegExp(String(v.text));
      const count = v.count === undefined ? null : v.count;
      if (count !== null && !(Number.isInteger(count) || isMatcher(count))) fail(`${at}.expect.count must be an integer or a matcher`);
      const visible = v.visible === undefined ? (count === null) : v.visible === true;
      return { ...step, selector: str(v.selector, "a selector"), visible, text, count };
    }
    case "state":
    case "until": {
      if (!isObj(v) || Object.keys(v).length === 0) fail(`${at}.${kind} needs { "path.to.value": expected, ... }`);
      return { ...step, expect: v };
    }
    case "autopilot": {
      const o = isObj(v) ? v : { actions: v };
      if (!Number.isInteger(o.actions) || o.actions < 1 || o.actions > 500) fail(`${at}.autopilot.actions must be 1 to 500`);
      return { ...step, actions: o.actions, selector: String(o.selector ?? "button, [role=button], a[href^='#'], summary, input[type=checkbox], input[type=radio], select"),
        seed: Number.isInteger(o.seed) ? o.seed : null, settle: Number.isFinite(o.settle) ? o.settle : 250 };
    }
  }
  return fail(`${at}: unknown step`);
}

const MATCHER_KEYS = ["eq", "gte", "lte", "gt", "lt", "between", "match", "near", "length", "type", "exists"];
export function isMatcher(v) {
  return isObj(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => MATCHER_KEYS.includes(k) || k === "within_m");
}

/**
 * Read a dotted path ("route.legs.0.distance_m", "items.length") from a value.
 * @param {unknown} obj
 * @param {string} path
 * @returns {{ found: boolean, value: unknown }}
 */
export function getPath(obj, path) {
  let cur = obj;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return { found: false, value: undefined };
    if (part === "length" && (Array.isArray(cur) || typeof cur === "string")) { cur = cur.length; continue; }
    if (typeof cur !== "object" || !(part in cur)) return { found: false, value: undefined };
    cur = cur[part];
  }
  return { found: true, value: cur };
}

/**
 * Great-circle distance in metres between two [lon, lat] points (WGS84 degrees, spherical earth).
 * @param {[number, number]} a
 * @param {[number, number]} b
 */
export function haversineM(a, b) {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const show = (v) => { const s = JSON.stringify(v); return s === undefined ? String(v) : s.length > 80 ? s.slice(0, 77) + "..." : s; };
const asLonLat = (v) => {
  if (Array.isArray(v) && v.length >= 2 && v.every((x) => typeof x === "number")) return [v[0], v[1]];
  if (isObj(v) && Number.isFinite(v.lng ?? v.lon) && Number.isFinite(v.lat)) return [v.lng ?? v.lon, v.lat];
  if (isObj(v) && Number.isFinite(v.longitude) && Number.isFinite(v.latitude)) return [v.longitude, v.latitude];
  return null;
};

/**
 * Compare one value with an expectation. A plain value means deep equality; an object of matcher
 * keys means every matcher must hold. Coordinates are [lon, lat] or { lng|lon, lat }.
 * @returns {string|null} why it does not match, or null when it does
 */
export function matchValue(actual, expected) {
  if (!isMatcher(expected)) return JSON.stringify(actual) === JSON.stringify(expected) ? null : `is ${show(actual)}, expected ${show(expected)}`;
  for (const [k, want] of Object.entries(expected)) {
    if (k === "within_m") continue;
    const n = typeof actual === "number" ? actual : NaN;
    switch (k) {
      case "eq": if (JSON.stringify(actual) !== JSON.stringify(want)) return `is ${show(actual)}, expected ${show(want)}`; break;
      case "exists": if ((actual !== undefined) !== want) return want ? "is missing" : `exists (${show(actual)})`; break;
      case "type": if ((Array.isArray(actual) ? "array" : actual === null ? "null" : typeof actual) !== want) return `is ${show(actual)}, expected a ${want}`; break;
      case "gte": if (!(n >= want)) return `is ${show(actual)}, expected >= ${want}`; break;
      case "lte": if (!(n <= want)) return `is ${show(actual)}, expected <= ${want}`; break;
      case "gt": if (!(n > want)) return `is ${show(actual)}, expected > ${want}`; break;
      case "lt": if (!(n < want)) return `is ${show(actual)}, expected < ${want}`; break;
      case "between": if (!(n >= want[0] && n <= want[1])) return `is ${show(actual)}, expected between ${want[0]} and ${want[1]}`; break;
      case "length": {
        const len = Array.isArray(actual) || typeof actual === "string" ? actual.length : NaN;
        const why = matchValue(len, want);
        if (why) return `length ${why}`;
        break;
      }
      case "match": if (typeof actual !== "string" || !new RegExp(want).test(actual)) return `is ${show(actual)}, expected to match /${want}/`; break;
      case "near": {
        const p = asLonLat(actual);
        const target = asLonLat(want);
        if (!p || !target) return `is ${show(actual)}, expected a [lon, lat] point`;
        const limit = Number.isFinite(expected.within_m) ? expected.within_m : 50;
        const d = haversineM(p, target);
        if (!(d <= limit)) return `is ${Math.round(d)} m from ${show(target)}, expected within ${limit} m (is the point [lat, lon]?)`;
        break;
      }
    }
  }
  return null;
}

/**
 * Check every path of an expectation against a state object.
 * @param {unknown} state
 * @param {Record<string, unknown>} expect
 * @returns {string[]} one line per mismatch
 */
export function matchState(state, expect) {
  const out = [];
  for (const [path, want] of Object.entries(expect)) {
    const { found, value } = getPath(state, path);
    if (!found && !(isMatcher(want) && want.exists === false)) { out.push(`${path} is missing`); continue; }
    const why = matchValue(value, want);
    if (why) out.push(`${path} ${why}`);
  }
  return out;
}

/** Stable JSON: object keys sorted, so two equal states give the same string. */
export function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(",")}}`;
  const s = JSON.stringify(v);
  return s === undefined ? "null" : s;
}

/**
 * The first difference between two runs' observations (state snapshots and texts), or null.
 * @param {Array<{ step: number, what: string, value: unknown }>} a
 * @param {Array<{ step: number, what: string, value: unknown }>} b
 * @returns {string|null}
 */
export function firstDifference(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (!a[i] || !b[i]) return `run 1 made ${a.length} observations, run 2 made ${b.length}`;
    const x = stableStringify(a[i].value);
    const y = stableStringify(b[i].value);
    if (x !== y) return `step ${a[i].step + 1} (${a[i].what}): ${x.slice(0, 60)} vs ${y.slice(0, 60)}`;
  }
  return null;
}
