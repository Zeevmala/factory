#!/usr/bin/env node
// Draw the built site in headless Chromium at a phone and a desktop size and record three checks:
//   <prefix>.console-clean  no console errors or failed page loads
//   <prefix>.a11y           no serious or critical axe-core violations (WCAG 2.2 A and AA rules)
//   <prefix>.map-visible    the map's canvas is on screen with a real size at both sizes
// The third catches a map that "works" in queryRenderedFeatures but is 0 px tall on screen.
//   node page-check.mjs --dir dist [--base /repo/] [--path /] [--prefix design.home] [--wait-for canvas] [--shots dir, else $EVALS_SCREENS, else .factory-run/evals/screens]
// Needs playwright and @axe-core/playwright; the factory's pm workflow installs them into $EVALS_TOOLS.
// Without them every check records skip, which the release gate reads as unknown.
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, normalize, resolve } from "node:path";
import { outPath, parseArgs, record } from "../lib/results.mjs";

const { opts } = parseArgs(process.argv.slice(2));
const str = (k, d) => (typeof opts[k] === "string" ? opts[k] : d);
const dir = resolve(str("dir", "dist"));
const base = ("/" + str("base", "/").replace(/^\/+|\/+$/g, "") + "/").replace(/\/+/g, "/");
const pagePath = str("path", "");
const prefix = str("prefix", "design.page");
const waitFor = str("wait-for", "canvas");
const shots = str("shots", process.env.EVALS_SCREENS || ".factory-run/evals/screens");
const out = outPath(opts);
const VIEWPORTS = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1440, height: 900 }];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".pbf": "application/x-protobuf",
  ".pmtiles": "application/octet-stream", ".parquet": "application/octet-stream", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json" };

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

// A static server that maps <base> to the build folder, with byte ranges for tiles and Parquet.
const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith(base)) { res.writeHead(404).end(); return; }
  let file = normalize(join(dir, decodeURIComponent(url.pathname.slice(base.length))));
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) { res.writeHead(404).end(); return; }
  const size = statSync(file).size;
  const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes" });
    createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    createReadStream(file).pipe(res);
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const target = `${origin}${base}${pagePath.replace(/^\//, "")}`;
mkdirSync(shots, { recursive: true });

let browser;
try {
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
} catch (err) {
  server.close();
  skip(`browser would not launch: ${String(err.message || err).split("\n")[0].slice(0, 160)}`);
}
const consoleErrors = [];
const a11y = [];
const map = [];
try {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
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
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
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
