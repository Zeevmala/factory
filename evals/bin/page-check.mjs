#!/usr/bin/env node
// Draw the built site in headless Chromium at a phone and a desktop size and record three checks:
//   <prefix>.console-clean  no console errors or failed page loads
//   <prefix>.a11y           no serious or critical axe-core violations (WCAG 2.2 A and AA rules)
//   <prefix>.map-visible    the map's canvas is on screen with a real size at both sizes
// The third catches a map that "works" in queryRenderedFeatures but is 0 px tall on screen.
//   node page-check.mjs --dir dist [--base /repo/] [--path /] [--prefix design.home] [--wait-for canvas] [--shots dir, else $EVALS_SCREENS, else .factory-run/evals/screens]
// Needs playwright and @axe-core/playwright; the factory's pm workflow installs them into $EVALS_TOOLS.
// Without them every check records skip, which the release gate reads as unknown.
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { outPath, parseArgs, record } from "../lib/results.mjs";
import { normaliseBase, serve } from "../lib/serve.mjs";

const { opts } = parseArgs(process.argv.slice(2));
const str = (k, d) => (typeof opts[k] === "string" ? opts[k] : d);
const dir = resolve(str("dir", "dist"));
const base = normaliseBase(str("base", "/"));
const pagePath = str("path", "");
const prefix = str("prefix", "design.page");
const waitFor = str("wait-for", "canvas");
const shots = str("shots", process.env.EVALS_SCREENS || ".factory-run/evals/screens");
const out = outPath(opts);
const VIEWPORTS = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1440, height: 900 }];

const skip = (why) => {
  record(out, ["console-clean", "a11y", "map-visible"].map((n) => ({ id: `${prefix}.${n}`, status: "skip", evidence: why })));
  console.log(`SKIP ${prefix}.*: ${why}`);
  process.exit(0);
};

let chromium, AxeBuilder;
try {
  const req = createRequire(join(process.env.EVALS_TOOLS || process.cwd(), "package.json"));
  ({ chromium } = req("playwright"));
  AxeBuilder = req("@axe-core/playwright").default ?? req("@axe-core/playwright").AxeBuilder;
} catch {
  skip("playwright or @axe-core/playwright not installed");
}
if (!existsSync(join(dir, "index.html"))) skip(`no index.html in ${dir}; build the site first`);

const server = await serve(dir, base);
const origin = server.origin;
const target = `${origin}${base}${pagePath.replace(/^\//, "")}`;
mkdirSync(shots, { recursive: true });

let browser;
try {
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
} catch (err) {
  await server.close();
  skip(`browser would not launch: ${String(err.message || err).split("\n")[0].slice(0, 160)}`);
}
const consoleErrors = [];
const a11y = [];
const map = [];
let crashed = null;
try {
  for (const vp of VIEWPORTS) {
    // axe-core/playwright opens a page of its own in the same context, which a browser.newPage()
    // context refuses ("Please use browser.newContext()"). So each size gets its own context.
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`${vp.name}: ${m.text().slice(0, 140)}`); });
    page.on("pageerror", (e) => consoleErrors.push(`${vp.name}: ${String(e.message).slice(0, 140)}`));
    page.on("requestfailed", (r) => { if (r.url().startsWith(origin)) consoleErrors.push(`${vp.name}: failed ${r.url().slice(origin.length)}`); });
    await page.goto(target, { waitUntil: "load", timeout: 60000 });
    const found = await page.waitForSelector(waitFor, { state: "attached", timeout: 30000 }).then(() => true, () => false);
    await page.waitForTimeout(2500);
    const box = found ? await page.locator(waitFor).first().boundingBox() : null;
    const visible = !!box && box.width >= 0.5 * vp.width && box.height >= 0.4 * vp.height;
    map.push(`${vp.name} ${box ? `${Math.round(box.width)}x${Math.round(box.height)}` : `no ${waitFor}`}${visible ? "" : " (too small)"}`);
    if (!visible) map.push("FAIL");
    await page.screenshot({ path: join(shots, `${prefix}.${vp.name}.png`) });
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    for (const v of axe.violations) if (v.impact === "serious" || v.impact === "critical") a11y.push(`${vp.name}: ${v.id} (${v.impact}, ${v.nodes.length})`);
    await context.close();
  }
} catch (err) {
  // Record the failure instead of dying without a result: a check that never records looks like
  // one that was never run, and the release gate cannot tell the two apart.
  crashed = String(err?.message || err).split("\n")[0].slice(0, 200);
} finally {
  await browser.close();
  await server.close();
}
if (crashed) {
  record(out, ["console-clean", "a11y", "map-visible"].map((n) => ({ id: `${prefix}.${n}`, status: "fail", evidence: `page-check could not finish: ${crashed}` })));
  console.log(`FAIL ${prefix}.*: page-check could not finish: ${crashed}`);
  process.exit(0);
}
const mapOk = !map.includes("FAIL");
record(out, [
  { id: `${prefix}.console-clean`, status: consoleErrors.length ? "fail" : "pass", value: consoleErrors.length, threshold: "0 errors",
    evidence: consoleErrors.length ? consoleErrors.slice(0, 4).join("; ") : `${target} at ${VIEWPORTS.map((v) => v.name).join(" and ")}: no console errors` },
  { id: `${prefix}.a11y`, status: a11y.length ? "fail" : "pass", value: a11y.length, threshold: "0 serious or critical (axe, WCAG 2.2 AA)",
    evidence: a11y.length ? a11y.slice(0, 5).join("; ") : "no serious or critical violations" },
  { id: `${prefix}.map-visible`, status: mapOk ? "pass" : "fail", value: null, threshold: `${waitFor} >= 50% width and 40% height`,
    evidence: `${map.filter((m) => m !== "FAIL").join("; ")}; screenshots in ${shots}` },
]);
console.log(`console ${consoleErrors.length}, a11y ${a11y.length}, map ${mapOk ? "ok" : "too small"}`);
