#!/usr/bin/env node
// Drive the built app through scripted scenarios in headless Chromium, with seeded randomness, a
// fixed or steppable clock, a fixed position and no network but the app's own origin, and record
// one check per scenario. An agent runs the same command to see whether its change works.
//   node drive.mjs --dir dist [--base /repo/] --scenarios .factory/scenarios [--kind regression]
//                  [--repeat 2] [--only name] [--prefix qa.drive] [--shots dir] [--strict]
//   node drive.mjs --url http://localhost:5173/ --scenarios scenarios      (a dev server you started)
// Records <prefix>.<scenario> for each scenario, and <prefix>-deterministic when --repeat > 1.
// A scenario passes only when every repeat passes. Contract: evals/DRIVE.md.
// Needs playwright (the factory's workflows install it into $EVALS_TOOLS); without it, records skip.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, extname, join, resolve, sep } from "node:path";
import { firstDifference, initScript, matchState, matchValue, mulberry32, parseScenario } from "../lib/drive.mjs";
import { outPath, parseArgs, record } from "../lib/results.mjs";
import { normaliseBase, serve, TYPES } from "../lib/serve.mjs";

const { opts } = parseArgs(process.argv.slice(2));
const str = (k, d) => (typeof opts[k] === "string" ? opts[k] : d);
const prefix = str("prefix", "qa.drive");
const kindDefault = str("kind", "regression");
const repeat = Math.max(1, Math.min(5, Number(str("repeat", "1")) || 1));
const shots = resolve(str("shots", process.env.EVALS_SCREENS || ".factory-run/evals/screens"));
const out = outPath(opts);
const strict = opts.strict === true;
const scenarioTimeout = Number(str("scenario-timeout", "120000"));
const dirs = str("scenarios", ".factory/scenarios").split(",").map((d) => resolve(d));

// Load and validate every scenario first: a malformed file is a failed check, not a crash.
const scenarios = [];
const broken = [];
for (const d of dirs) {
  if (!existsSync(d)) continue;
  for (const f of readdirSync(d).filter((n) => n.endsWith(".json")).sort()) {
    const file = join(d, f);
    try {
      const sc = parseScenario(JSON.parse(readFileSync(file, "utf8")), { file, name: basename(f, ".json"), kind: kindDefault });
      sc.dir = d;
      scenarios.push(sc);
    } catch (err) {
      broken.push({ name: basename(f, ".json").toLowerCase().replace(/[^a-z0-9_-]/g, "-"), why: String(err.message || err) });
    }
  }
}
const only = str("only", "");
const chosen = only ? scenarios.filter((s) => s.name === only) : scenarios;
if (only && chosen.length === 0 && !broken.some((b) => b.name === only)) { console.error(`no scenario named ${only} in ${dirs.join(", ")}`); process.exit(2); }

const brokenChecks = broken.filter((b) => !only || b.name === only).map((b) => ({ id: `${prefix}.${b.name}`, kind: kindDefault, status: "fail", evidence: `scenario file is invalid: ${b.why}` }));
const skipAll = (why) => {
  const checks = [...brokenChecks, ...chosen.map((s) => ({ id: `${prefix}.${s.name}`, kind: s.kind, status: "skip", evidence: why }))];
  if (checks.length) record(out, checks);
  console.log(`SKIP ${prefix}.*: ${why}`);
  process.exit(strict && brokenChecks.length ? 1 : 0);
};
if (chosen.length === 0 && brokenChecks.length === 0) { console.log(`no scenarios in ${dirs.join(", ")}`); process.exit(0); }
if (chosen.length === 0) skipAll("no valid scenario to run");

let chromium;
try {
  const req = createRequire(join(process.env.EVALS_TOOLS || process.cwd(), "package.json"));
  ({ chromium } = req("playwright"));
} catch {
  skipAll("playwright is not installed (set EVALS_TOOLS to a folder where it is)");
}

// Where the app is: a build folder we serve, or a URL that is already running.
let server = null;
let origin;
let base;
const url = str("url", "");
if (url) {
  const u = new URL(url);
  origin = u.origin;
  base = normaliseBase(u.pathname);
} else {
  const dir = resolve(str("dir", "dist"));
  if (!existsSync(join(dir, "index.html"))) skipAll(`no index.html in ${dir}; build the site first`);
  server = await serve(dir, str("base", "/"));
  origin = server.origin;
  base = server.base;
}
const urlFor = (path) => `${origin}${base}${String(path).replace(/^\//, "")}`;

let browser;
try {
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
} catch (err) {
  if (server) await server.close();
  skipAll(`browser would not launch: ${String(err.message || err).split("\n")[0].slice(0, 160)}`);
}
mkdirSync(shots, { recursive: true });

/** Poll fn until it returns null (success) or the time runs out; returns the last reason. */
async function poll(fn, timeout, between) {
  const until = Date.now() + timeout;
  let why = await fn();
  while (why !== null && Date.now() < until) { await between(); why = await fn(); }
  return why;
}

/** Run one scenario once. Never throws; failures come back as { ok: false, why }. */
async function runOnce(sc, run) {
  const trace = [];
  const obs = [];
  const errors = [];
  const blocked = new Set();
  const shotHashes = [];
  const log = (line) => { trace.push(line); };
  const context = await browser.newContext({
    viewport: { width: sc.viewport.width, height: sc.viewport.height }, deviceScaleFactor: 1,
    locale: sc.locale, timezoneId: sc.timezone, reducedMotion: "reduce", serviceWorkers: sc.serviceWorkers,
    ...(sc.geolocation ? { geolocation: sc.geolocation, permissions: ["geolocation"] } : {}),
  });
  await context.addInitScript({ content: initScript({ seed: sc.seed, cryptoSeed: sc.cryptoSeed, scenario: sc.name, clock: sc.clock }) });
  await context.route("**/*", async (route) => {
    const u = route.request().url();
    if (u.startsWith(origin + "/")) return route.continue();
    const fx = sc.fixtures.find((f) => f.re.test(u));
    if (fx) {
      const file = resolve(sc.dir, fx.file);
      if (!file.startsWith(sc.dir + sep) || !existsSync(file)) { errors.push(`fixture ${fx.file} for ${fx.glob} is missing`); return route.abort("failed"); }
      return route.fulfill({ status: 200, path: file, contentType: TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", headers: { "access-control-allow-origin": "*" } });
    }
    if (sc.allow.some((a) => a.re.test(u))) return route.continue();
    try { blocked.add(new URL(u).host); } catch { blocked.add(u.slice(0, 40)); }
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  const allowed = (text) => /ERR_BLOCKED_BY_CLIENT/.test(text) || sc.consoleAllow.some((re) => re.test(text));
  page.on("console", (m) => { if (m.type() === "error" && !allowed(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });
  page.on("pageerror", (e) => { const t = String(e.message); if (!allowed(t)) errors.push(`page error: ${t.slice(0, 160)}`); });
  page.on("requestfailed", (r) => { if (r.url().startsWith(origin + "/")) errors.push(`failed ${r.url().slice(origin.length)}`); });

  let now = sc.clock ? Date.parse(sc.clock.at) : null;
  if (sc.clock?.mode === "manual") { await page.clock.install({ time: new Date(now) }); await page.clock.pauseAt(new Date(now)); }
  else if (sc.clock) await page.clock.setFixedTime(new Date(now));
  const settle = async (ms) => {
    if (sc.clock?.mode === "manual") { await page.clock.runFor(ms); now += ms; } else await page.waitForTimeout(ms);
  };
  const readState = async () => page.evaluate(async () => {
    const f = /** @type {any} */ (window).__factory;
    if (!f || typeof f.state !== "function") return { ok: false };
    const v = await f.state();
    return { ok: true, v: JSON.parse(JSON.stringify(v ?? null)) };
  });

  let failed = null;
  let done = 0;
  let checked = 0; // errors already accounted for; any newer one fails the step that is running
  const started = Date.now();
  const body = async () => {
    await page.goto(urlFor(sc.path), { waitUntil: "load", timeout: 60000 });
    if (errors.length) { failed = `loading ${sc.path}: ${errors[0]}`; log(failed); return; }
    log(`goto ${sc.path}: loaded`);
    for (let i = 0; i < sc.steps.length; i++) {
      const s = sc.steps[i];
      const t = s.timeout ?? sc.timeout;
      const tag = `step ${i + 1} ${s.kind}${s.note ? ` (${s.note})` : ""}`;
      const before = checked;
      try {
        switch (s.kind) {
          case "goto": await page.goto(urlFor(s.path), { waitUntil: "load", timeout: 60000 }); break;
          case "wait": await page.locator(s.selector).first().waitFor({ state: s.state, timeout: t }); break;
          case "click": await page.locator(s.selector).click({ timeout: t }); break;
          case "fill": await page.locator(s.selector).fill(s.text, { timeout: t }); break;
          case "press": if (s.selector) await page.locator(s.selector).press(s.key, { timeout: t }); else await page.keyboard.press(s.key); break;
          case "tick":
            if (sc.clock.mode === "manual") await page.clock.runFor(s.ms);
            else await page.clock.setFixedTime(new Date(now + s.ms));
            now += s.ms;
            break;
          case "screenshot": {
            const shotPath = join(shots, `${prefix}.${sc.name}.${s.name}${run > 0 ? `.run${run + 1}` : ""}.png`);
            let buf;
            if (sc.clock?.mode === "manual") {
              // A paused clock can hold back the frame a screenshot waits for. If it does, let one
              // frame (16 ms) pass and try again; the trace says so, and the clock stays exact.
              try { buf = await page.screenshot({ path: shotPath, timeout: 5000 }); }
              catch { await page.clock.runFor(16); now += 16; log(`${tag}: no frame on a paused clock; ticked 16 ms`); buf = await page.screenshot({ path: shotPath, timeout: Math.max(t, 30000) }); }
            } else buf = await page.screenshot({ path: shotPath, timeout: Math.max(t, 30000) });
            shotHashes.push(createHash("sha256").update(buf).digest("hex").slice(0, 12));
            break;
          }
          case "expect": {
            const loc = page.locator(s.selector);
            if (s.count !== null) {
              const why = await poll(async () => matchValue(await loc.count(), s.count), t, () => page.waitForTimeout(100));
              if (why) throw new Error(`count of ${s.selector} ${why}`);
            }
            if (s.visible) await loc.first().waitFor({ state: "visible", timeout: t });
            if (s.text) {
              let last = "";
              const why = await poll(async () => {
                last = ((await loc.first().textContent({ timeout: t })) ?? "").trim();
                return s.text.test(last) ? null : "no match";
              }, t, () => page.waitForTimeout(100));
              if (why) throw new Error(`text of ${s.selector} is "${last.slice(0, 80)}", expected /${s.text.source}/`);
              obs.push({ step: i, what: `text ${s.selector}`, value: last });
            }
            break;
          }
          case "state":
          case "until": {
            let last = null;
            const check = async () => {
              const r = await readState();
              if (!r.ok) return "the app has no window.__factory.state() (see evals/DRIVE.md)";
              last = r.v;
              const miss = matchState(r.v, s.expect);
              return miss.length ? miss.join("; ") : null;
            };
            const why = s.kind === "state" ? await check() : await poll(check, t, () => settle(100));
            if (why) throw new Error(why);
            obs.push({ step: i, what: s.kind, value: last });
            break;
          }
          case "autopilot": {
            const rand = mulberry32(s.seed ?? (sc.seed * 7919 + i));
            const path = [];
            for (let a = 0; a < s.actions; a++) {
              const n = await page.evaluate(([sel, o]) => {
                document.querySelectorAll("[data-factory-pick]").forEach((e) => e.removeAttribute("data-factory-pick"));
                let k = 0;
                for (const el of document.querySelectorAll(sel)) {
                  if (el.closest("[data-factory-skip]") || el.matches(":disabled, [aria-disabled=true]")) continue;
                  if (el.tagName === "A") {
                    if (el.getAttribute("target") === "_blank" || el.hasAttribute("download")) continue;
                    try { if (new URL(el.getAttribute("href") ?? "", location.href).origin !== o) continue; } catch { continue; }
                  }
                  const r = el.getBoundingClientRect();
                  if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
                  const cs = getComputedStyle(el);
                  if (cs.visibility === "hidden" || cs.pointerEvents === "none") continue;
                  // Skip a control a dialog or overlay is covering: a press would only hit the overlay.
                  const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
                  const top = document.elementFromPoint(x, y);
                  if (top && top !== el && !el.contains(top) && !top.contains(el)) continue;
                  el.setAttribute("data-factory-pick", String(k++));
                }
                return k;
              }, [s.selector, origin]);
              if (n === 0) { path.push("(nothing to press)"); break; }
              const pick = page.locator(`[data-factory-pick="${Math.floor(rand() * n)}"]`);
              const info = await pick.evaluate((el) => {
                const name = (el.getAttribute("aria-label") || (el.labels?.[0]?.textContent) || (el.tagName === "SELECT" ? el.name || el.id || "select" : el.textContent) || el.tagName);
                return { tag: el.tagName, label: String(name).trim().replace(/\s+/g, " ").slice(0, 40),
                  options: el.tagName === "SELECT" ? [...el.options].filter((o) => !o.disabled).map((o) => ({ value: o.value, text: o.textContent.trim().slice(0, 30) })) : [] };
              });
              try {
                if (info.tag === "SELECT" && info.options.length) {
                  const o = info.options[Math.floor(rand() * info.options.length)];
                  await pick.selectOption(o.value, { timeout: 2000 });
                  path.push(`${info.label} = ${o.text}`);
                } else {
                  await pick.click({ timeout: 2000 });
                  path.push(info.label);
                }
              } catch {
                path.push(`(covered: ${info.label})`);
              }
              await settle(s.settle);
              if (!page.url().startsWith(origin + "/")) { path.push("(left the app; back)"); await page.goBack().catch(() => page.goto(urlFor(sc.path))); }
              if (errors.length > before) throw new Error(`after pressing ${path.join(" > ")}: ${errors[errors.length - 1]}`);
            }
            await page.evaluate(() => document.querySelectorAll("[data-factory-pick]").forEach((e) => e.removeAttribute("data-factory-pick")));
            obs.push({ step: i, what: "autopilot path", value: path });
            log(`${tag}: ${path.length} actions: ${path.join(" > ").slice(0, 300)}`);
            break;
          }
        }
        if (errors.length > before) throw new Error(errors[errors.length - 1]);
        done++;
        checked = errors.length;
        if (s.kind !== "autopilot") log(`${tag}: ok`);
      } catch (err) {
        failed = `${tag}: ${String(err.message || err).split("\n")[0].slice(0, 300)}`;
        log(failed);
        await page.screenshot({ path: join(shots, `${prefix}.${sc.name}.failed${run > 0 ? `.run${run + 1}` : ""}.png`) }).catch(() => {});
        return;
      }
    }
    const end = await readState().catch(() => ({ ok: false }));
    if (end.ok) obs.push({ step: sc.steps.length - 1, what: "final state", value: end.v });
    obs.push({ step: sc.steps.length - 1, what: "final path", value: new URL(page.url()).pathname + new URL(page.url()).search });
  };
  try {
    let timer;
    await Promise.race([body(), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`scenario took longer than ${scenarioTimeout / 1000} s`)), scenarioTimeout); })])
      .finally(() => clearTimeout(timer));
  } catch (err) {
    failed = failed ?? `before step ${done + 1}: ${String(err.message || err).split("\n")[0].slice(0, 300)}`;
    log(failed);
  }
  await context.close().catch(() => {});
  if (blocked.size) log(`blocked off-site hosts: ${[...blocked].sort().join(", ")}`);
  return { ok: failed === null, why: failed, done, obs, trace, blocked: [...blocked].sort(), shotHashes, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

const checks = [...brokenChecks];
const unstable = [];
let compared = 0;
try {
  for (const sc of chosen) {
    const runs = [];
    for (let r = 0; r < repeat; r++) runs.push(await runOnce(sc, r));
    const traceFile = join(shots, `${prefix}.${sc.name}.trace.txt`);
    writeFileSync(traceFile, runs.map((r, i) => [`# run ${i + 1} of ${runs.length}: ${r.ok ? "pass" : "fail"} in ${r.seconds}s`, ...r.trace].join("\n")).join("\n\n") + "\n");
    const firstBad = runs.find((r) => !r.ok);
    const passes = runs.filter((r) => r.ok).length;
    let evidence;
    if (firstBad) {
      evidence = `${passes} of ${runs.length} runs passed; ${firstBad.why}`;
    } else {
      evidence = `${sc.steps.length} steps on ${sc.viewport.name}, seed ${sc.seed}, clock ${sc.clock ? `${sc.clock.mode} at ${sc.clock.at}` : "real"}`
        + `${runs.length > 1 ? `, ${runs.length} of ${runs.length} runs` : ""} in ${runs[0].seconds}s`;
      if (runs.length > 1) {
        compared++;
        const diff = firstDifference(runs[0].obs, runs[1].obs) ?? (runs.length > 2 ? firstDifference(runs[0].obs, runs[2].obs) : null);
        if (diff) unstable.push(`${sc.name}: ${diff}`);
        const shotsSame = runs.every((r) => r.shotHashes.join() === runs[0].shotHashes.join());
        if (runs[0].shotHashes.length) evidence += `; screenshots ${shotsSame ? "identical" : "differ"} across runs`;
      }
    }
    if (runs[0].blocked.length) evidence += `; blocked off-site: ${runs[0].blocked.slice(0, 4).join(", ")}${runs[0].blocked.length > 4 ? "..." : ""}`;
    evidence += `; trace ${traceFile}`;
    checks.push({ id: `${prefix}.${sc.name}`, kind: sc.kind, status: firstBad ? "fail" : "pass", value: passes, threshold: `${runs.length} of ${runs.length} runs pass`, evidence });
    console.log(`${firstBad ? "FAIL" : "PASS"} ${prefix}.${sc.name}${firstBad ? `: ${firstBad.why}` : ""}${runs.length > 1 && !firstBad ? `; ${unstable.find((u) => u.startsWith(`${sc.name}: `))?.replace(`${sc.name}: `, "NOT the same on every run: ") ?? `the same on ${runs.length} runs`}` : ""}`);
    for (const line of runs[0].trace) console.log(`  ${line}`);
  }
} finally {
  await browser.close();
  if (server) await server.close();
}
if (repeat > 1 && compared > 0) {
  checks.push({ id: `${prefix}-deterministic`, kind: str("deterministic-kind", "capability"), status: unstable.length ? "fail" : "pass", value: unstable.length,
    threshold: "the same seed and clock give the same states, texts and autopilot path",
    evidence: unstable.length ? unstable.slice(0, 3).join("; ") : `${compared} passing scenario(s) observed the same on every run` });
}
record(out, checks);
const regressionFail = checks.some((c) => c.status === "fail" && (c.kind ?? "regression") === "regression");
process.exit(strict && regressionFail ? 1 : 0);
