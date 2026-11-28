/**
 * The rendered checks: MapLibre draws probe scenes from a set of tokens in
 * headless Chromium, and this file measures the pixels that come out.
 *
 *   node design/lab/harness/render.mjs                         render design/tokens, print metrics as JSON
 *   node design/lab/harness/render.mjs --tokens <dir>          render another tokens directory
 *   node design/lab/harness/render.mjs --out <dir>             also save one PNG per scene, theme and emphasis
 *   node design/lab/harness/render.mjs --set train|holdout     only the scenes of one set (default: all)
 *   node design/lab/harness/render.mjs --check                 exit 1 if a rendered metric misses its gate
 *
 * The scorecard computes what the tokens should produce. This measures what a
 * renderer does produce: blending, anti-aliasing, casings, label halos, and the
 * recipes in lib/maplibre.mjs, which draw every data layer here. Each scene is
 * built from pixel positions, so every probe knows exactly where to look.
 *
 * Needs `npm ci` in this folder (MapLibre GL JS, the style-spec validator) and
 * Playwright with Chromium on the machine. No tile server, no glyph server, no
 * network: a request that leaves the machine fails the run.
 *
 * This file is the evaluator. The loop may run it and may not change it.
 */

import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { flavorOf, toMapLibreValues } from "../../lib/adapters.mjs";
import { contrast, deltaEUcs, over, srgbToHex } from "../../lib/color.mjs";
import { SLOTS, recipes } from "../../lib/maplibre.mjs";
import { DESIGN_ROOT, THEMES, loadTheme } from "../../lib/tokens.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const WIDTH = 640;
const HEIGHT = 480;
const EMPHASES = ["default", "muted"];

/** Where each ground lies in the scene, in pixels: [x0, y0, x1, y1]. */
const GROUND = {
  water: [480, 0, 640, 480],
  greenspace: [40, 30, 280, 150],
  built: [300, 30, 460, 150],
};
/** Roads run the full width: [name, y, width]. */
const ROADS = [["road-minor", 200, 5], ["road-major", 262, 8], ["road-motorway", 332, 11]];
/** A point on each kind of ground a data mark may land on. */
const GROUND_ROWS = [["land", 368], ["greenspace", 60], ["built", 120], ["road-major", 262], ["road-motorway", 332]];
/** Marks sit on pixel centres, so a probe a whole number of pixels away lands wholly inside the casing ring. */
const markAt = (/** @type {number} */ cat, /** @type {number} */ y) => [60 + cat * 60 + 0.5, y + 0.5];

/**
 * A rectangle in pixels as a GeoJSON polygon, through `unproject` in the page.
 * Coordinates are marked for the page to convert: { px: [[x, y], ...] }.
 */
const rect = ([x0, y0, x1, y1]) => ({ px: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] });

/**
 * The basemap of the scene, drawn from the flavor tokens, with the three slots in place.
 * @param {Record<string, string>} flavor
 * @param {ReturnType<typeof recipes>} cw
 * @param {boolean} labels
 */
function basemap(flavor, cw, labels) {
  const features = [
    { kind: "water", polygon: rect(GROUND.water) },
    { kind: "greenspace", polygon: rect(GROUND.greenspace) },
    { kind: "built", polygon: rect(GROUND.built) },
    ...ROADS.map(([kind, y]) => ({ kind, line: { px: [[0, y], [WIDTH, y]] } })),
    { kind: "rail", line: { px: [[0, 440], [WIDTH, 440]] } },
    { kind: "boundary", line: { px: [[20, 0], [20, HEIGHT]] } },
  ];
  const places = [
    { kind: "city", name: "Tel Aviv–Yafo", at: [150, 300] },
    { kind: "town", name: "רמת גן", at: [360, 300] },
    { kind: "neighbourhood", name: "Florentin", at: [150, 400] },
    { kind: "poi", name: "Museum", at: [160, 90] },
    { kind: "poi", name: "Station", at: [380, 90] },
    { kind: "water", name: "Mediterranean", at: [560, 240] },
    { kind: "region", name: "Central District", at: [330, 400] },
  ];
  const is = (/** @type {string} */ kind) => ["==", ["get", "kind"], kind];
  const fill = (/** @type {string} */ kind) => ({ id: kind, type: "fill", source: "base", filter: is(kind), paint: { "fill-color": flavor[kind] } });
  const layers = [
    { id: "land", type: "background", paint: { "background-color": flavor.land } },
    fill("water"),
    fill("greenspace"),
    fill("built"),
    { id: SLOTS.bottom, type: "background", layout: { visibility: "none" } },
    ...ROADS.map(([kind, , width]) => ({ id: `${kind}-casing`, type: "line", source: "base", filter: is(kind), paint: { "line-color": flavor["road-casing"], "line-width": width + 2 } })),
    ...ROADS.map(([kind, , width]) => ({ id: kind, type: "line", source: "base", filter: is(kind), paint: { "line-color": flavor[kind], "line-width": width } })),
    { id: "rail", type: "line", source: "base", filter: is("rail"), paint: { "line-color": flavor.rail, "line-width": 1.5, "line-dasharray": [4, 3] } },
    { id: "boundary", type: "line", source: "base", filter: is("boundary"), paint: { "line-color": flavor.boundary, "line-width": 1, "line-dasharray": [5, 2, 1, 2] } },
    { id: SLOTS.middle, type: "background", layout: { visibility: "none" } },
    ...(labels
      ? ["region", "water", "neighbourhood", "poi", "town", "city"].map((kind) => {
          const label = cw.label(/** @type {any} */ (kind));
          return {
            id: `label-${kind}`, type: "symbol", source: "places", filter: is(kind),
            layout: { ...label.layout, "text-field": ["get", "name"], "text-allow-overlap": true, "text-ignore-placement": true },
            paint: label.paint,
          };
        })
      : []),
    { id: SLOTS.top, type: "background", layout: { visibility: "none" } },
  ];
  return { features, places, layers };
}

/**
 * The scenes. Each returns the data layers to add (with the slot each goes
 * before) and the probes to read once drawn.
 * @type {Record<string, { set: "train" | "holdout", zoom: number, labels: boolean, build: (cw: ReturnType<typeof recipes>) => { sources?: Record<string, object[]>, layers: [object, string][], probes: object[] } }>}
 */
const SCENES = {
  // The basemap alone, labels on: how busy is the ground before any data arrives?
  basemap: { set: "train", zoom: 14, labels: true, build: () => ({ layers: [], probes: [] }) },

  // Six categories on every ground a mark can land on.
  points: {
    set: "train", zoom: 14, labels: false,
    build(cw) {
      const points = GROUND_ROWS.flatMap(([ground, y]) => [1, 2, 3, 4, 5, 6].map((cat) => ({ cat, ground, at: markAt(cat, /** @type {number} */ (y)) })));
      const paint = cw.point(cw.categories(["get", "cat"], [1, 2, 3, 4, 5, 6]), 14).paint;
      return {
        sources: { points: points.map((p) => ({ cat: p.cat, point: { px: p.at } })) },
        layers: [[{ id: "points", type: "circle", source: "points", paint }, SLOTS.top]],
        // Centre of the mark, its casing ring, and the ground just outside the ring.
        probes: points.map((p) => ({ kind: "mark", cat: p.cat, ground: p.ground, centre: p.at, casing: [p.at[0] + 8, p.at[1]], outside: [p.at[0] + 13, p.at[1]] })),
      };
    },
  },

  // Seven classes side by side, under the roads: do neighbours stay apart once blended?
  choropleth: {
    set: "train", zoom: 14, labels: false,
    build(cw) {
      const cells = [1, 2, 3, 4, 5, 6, 7].map((v) => ({ v, box: [30 + (v - 1) * 62, 165, 30 + v * 62, 300] }));
      const fill = cw.choropleth(cw.classes("seq-hydro", ["get", "v"], [1.5, 2.5, 3.5, 4.5, 5.5, 6.5]));
      return {
        sources: { cells: cells.map((c) => ({ v: c.v, polygon: rect(c.box) })) },
        layers: [
          [{ id: "choropleth", type: "fill", source: "cells", ...fill }, SLOTS.bottom],
          [{ id: "choropleth-outline", type: "line", source: "cells", ...cw.choroplethOutline() }, SLOTS.bottom],
        ],
        probes: cells.map((c) => ({ kind: "class", v: c.v, centre: [c.box[0] + 31, 182] })),
      };
    },
  },

  // A route across land, greenspace, built-up area and water, and a zone beside it.
  route: {
    set: "train", zoom: 14, labels: true,
    build(cw) {
      const route = cw.route();
      const zone = cw.area(cw.values.cat[0]);
      return {
        sources: { route: [{ line: { px: [[0, 100.5], [WIDTH, 100.5]] } }], zone: [{ polygon: rect([60, 350, 260, 430]) }] },
        layers: [
          [{ id: "zone-fill", type: "fill", source: "zone", ...zone.fill }, SLOTS.bottom],
          [{ id: "zone-outline", type: "line", source: "zone", ...zone.outline }, SLOTS.middle],
          [{ id: "route-casing", type: "line", source: "route", ...route.casing }, SLOTS.middle],
          [{ id: "route", type: "line", source: "route", ...route.line }, SLOTS.middle],
        ],
        probes: [["greenspace", 160], ["land", 290], ["built", 380], ["water", 560]].map(([ground, x]) => ({ kind: "route", ground, centre: [x, 100] })),
      };
    },
  },

  // Held out: the same marks closer in, where widths and sizes have grown. Never shown to the loop.
  "points-close": {
    set: "holdout", zoom: 17, labels: true,
    build(cw) {
      const points = GROUND_ROWS.flatMap(([ground, y]) => [1, 2, 3, 4, 5, 6].map((cat) => ({ cat, ground, at: markAt(cat, /** @type {number} */ (y)) })));
      const paint = cw.point(cw.categories(["get", "cat"], [1, 2, 3, 4, 5, 6]), 14).paint;
      return {
        sources: { points: points.map((p) => ({ cat: p.cat, point: { px: p.at } })) },
        layers: [[{ id: "points", type: "circle", source: "points", paint }, SLOTS.top]],
        probes: points.map((p) => ({ kind: "mark", cat: p.cat, ground: p.ground, centre: p.at, casing: [p.at[0] + 10, p.at[1]], outside: [p.at[0] + 16, p.at[1]] })),
      };
    },
  },

  // Held out: a diverging ramp at five classes, drawn over greenspace and built-up ground.
  "choropleth-diverging": {
    set: "holdout", zoom: 14, labels: false,
    build(cw) {
      const cells = [1, 2, 3, 4, 5].map((v) => ({ v, box: [45 + (v - 1) * 84, 20, 45 + v * 84, 160] }));
      const fill = cw.choropleth(cw.classes("div-earth", ["get", "v"], [1.5, 2.5, 3.5, 4.5]));
      return {
        sources: { cells: cells.map((c) => ({ v: c.v, polygon: rect(c.box) })) },
        layers: [[{ id: "choropleth", type: "fill", source: "cells", ...fill }, SLOTS.bottom]],
        probes: cells.map((c) => ({ kind: "class", v: c.v, centre: [c.box[0] + 42, 162 - 8] })),
      };
    },
  },
};

/**
 * Every recipe in one style, scenes or no scenes: the relief, each label class,
 * bivariate, confidence and dimming are not all drawn below, and must still be
 * something the renderer's validator accepts.
 * @param {ReturnType<typeof recipes>} cw
 * @returns {object}
 */
function everyRecipe(cw) {
  const empty = { type: "geojson", data: { type: "FeatureCollection", features: [] } };
  const route = cw.route();
  const zone = cw.area(cw.values.cat[1]);
  const line = cw.line(cw.values.cat[2], 3);
  const labels = ["country", "region", "city", "town", "neighbourhood", "road", "water", "poi"].map((kind) => {
    const label = cw.label(/** @type {any} */ (kind));
    return { id: `label-${kind}`, type: "symbol", source: "points", layout: { ...label.layout, "text-field": ["get", "name"] }, paint: label.paint };
  });
  return {
    version: 8,
    sources: { areas: empty, points: empty, lines: empty, dem: { type: "raster-dem", tiles: ["http://localhost/{z}/{x}/{y}.png"], tileSize: 256 } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": cw.values.color.land } },
      { id: "relief", type: "hillshade", source: "dem", ...cw.hillshade() },
      { id: "classes", type: "fill", source: "areas", ...cw.choropleth(cw.classes("seq-hydro", ["get", "v"], [1, 2, 3, 4]), cw.confidence(["get", "n"], [30, 100])) },
      { id: "classes-edge", type: "line", source: "areas", ...cw.choroplethOutline() },
      { id: "two", type: "fill", source: "areas", ...cw.choropleth(cw.bivariate(["get", "a"], [1, 2], ["get", "b"], [1, 2])) },
      { id: "zone", type: "fill", source: "areas", ...zone.fill },
      { id: "zone-edge", type: "line", source: "areas", ...zone.outline },
      { id: "line-casing", type: "line", source: "lines", ...line.casing },
      { id: "line", type: "line", source: "lines", ...line.line },
      { id: "route-casing", type: "line", source: "lines", ...route.casing },
      { id: "route", type: "line", source: "lines", ...route.line },
      { id: "amount", type: "circle", source: "points", paint: { "circle-color": cw.continuous("div-geyser", ["get", "t"], -2, 2), "circle-opacity": cw.dimUnless(["==", ["get", "id"], 1]) } },
      { id: "kinds", type: "circle", source: "points", ...cw.point(cw.categories(["get", "kind"], ["a", "b", "c"])) },
      ...labels,
      { id: "selected", type: "line", source: "areas", ...cw.selection() },
    ],
  };
}

/** The page: builds each scene from pixel positions, draws it, and hands back its pixels. */
const PAGE = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="/maplibre/maplibre-gl.css">
<style>html,body{margin:0}#map{width:${WIDTH}px;height:${HEIGHT}px}</style>
<div id="map"></div>
<script type="module">
import * as lib from "/maplibre/maplibre-gl.mjs";
const maplibregl = lib.default ?? lib;
window.drawScene = (scene) => new Promise((resolve, reject) => {
  document.getElementById("map").replaceChildren();
  const map = new maplibregl.Map({
    container: "map", center: [34.78, 32.08], zoom: scene.zoom, pixelRatio: 1, fadeDuration: 0, interactive: false,
    attributionControl: false, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    style: { version: 8, sources: {}, layers: [] },
  });
  const errors = [];
  map.on("error", (event) => errors.push(String(event.error?.message ?? event.error ?? event)));
  map.once("load", () => {
    const lngLat = ([x, y]) => map.unproject([x, y]).toArray();
    const geometry = (f) => f.polygon ? { type: "Polygon", coordinates: [f.polygon.px.map(lngLat)] }
      : f.line ? { type: "LineString", coordinates: f.line.px.map(lngLat) }
      : { type: "Point", coordinates: lngLat(f.point?.px ?? f.at) };
    const collection = (features) => ({ type: "FeatureCollection", features: features.map(({ polygon, line, point, at, ...properties }) => ({ type: "Feature", properties, geometry: geometry({ polygon, line, point, at }) })) });
    for (const [id, features] of Object.entries(scene.sources)) map.addSource(id, { type: "geojson", data: collection(features) });
    for (const layer of scene.layers) map.addLayer(layer);
    for (const [layer, before] of scene.data) map.addLayer(layer, before);
    map.once("idle", () => {
      if (errors.length) return reject(new Error(errors.join("; ")));
      const canvas = document.createElement("canvas");
      canvas.width = ${WIDTH}; canvas.height = ${HEIGHT};
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(map.getCanvas(), 0, 0);
      const pixels = context.getImageData(0, 0, ${WIDTH}, ${HEIGHT}).data;
      map.remove();
      const rgb = new Uint8Array(${WIDTH} * ${HEIGHT} * 3);
      for (let i = 0, j = 0; i < pixels.length; i += 4) { rgb[j++] = pixels[i]; rgb[j++] = pixels[i + 1]; rgb[j++] = pixels[i + 2]; }
      let binary = "";
      for (let i = 0; i < rgb.length; i += 32768) binary += String.fromCharCode.apply(null, rgb.subarray(i, i + 32768));
      resolve(btoa(binary));
    });
  });
});
window.ready = true;
</script>`;

/**
 * Serve the page, MapLibre's own files and the bundled fonts. Nothing else.
 * @returns {Promise<{ url: string, close: () => void }>}
 */
function serve() {
  const roots = { "/maplibre/": path.join(HERE, "node_modules/maplibre-gl/dist"), "/fonts/": path.join(DESIGN_ROOT, "system/project/fonts") };
  const types = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    if (pathname === "/") {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(PAGE);
      return;
    }
    for (const [prefix, root] of Object.entries(roots)) {
      const file = path.join(root, pathname.slice(prefix.length));
      if (pathname.startsWith(prefix) && file.startsWith(root) && fs.existsSync(file)) {
        response.setHeader("content-type", types[path.extname(file)] ?? "application/octet-stream");
        fs.createReadStream(file).pipe(response);
        return;
      }
    }
    response.statusCode = 404;
    response.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}/`, close: () => server.close() }));
  });
}

/** One rendered scene: RGB bytes, row by row. */
class Image {
  /** @param {Buffer} rgb */
  constructor(rgb) {
    this.rgb = rgb;
  }

  /**
   * Colour at a pixel, averaged over a small square to ride out anti-aliasing.
   * @param {number[]} at [x, y]
   * @param {number} [reach] half-width of the square
   * @returns {string} hex
   */
  at([x, y], reach = 1) {
    const sum = [0, 0, 0];
    let count = 0;
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const i = ((Math.round(y) + dy) * WIDTH + Math.round(x) + dx) * 3;
        sum[0] += this.rgb[i];
        sum[1] += this.rgb[i + 1];
        sum[2] += this.rgb[i + 2];
        count += 1;
      }
    }
    return srgbToHex(/** @type {[number, number, number]} */ (sum.map((v) => v / count / 255)));
  }

  /** Luma of every pixel, 0..255. */
  luma() {
    const out = new Float32Array(WIDTH * HEIGHT);
    for (let i = 0; i < out.length; i += 1) out[i] = 0.2126 * this.rgb[i * 3] + 0.7152 * this.rgb[i * 3 + 1] + 0.0722 * this.rgb[i * 3 + 2];
    return out;
  }

  /**
   * Share of pixels that lie on an edge (Sobel gradient above a fixed threshold):
   * the simplest clutter measure, and the one that predicts search time on maps best.
   * @returns {number} 0..1
   */
  edgeDensity() {
    const luma = this.luma();
    let edges = 0;
    for (let y = 1; y < HEIGHT - 1; y += 1) {
      for (let x = 1; x < WIDTH - 1; x += 1) {
        const i = y * WIDTH + x;
        const gx = luma[i - WIDTH + 1] + 2 * luma[i + 1] + luma[i + WIDTH + 1] - luma[i - WIDTH - 1] - 2 * luma[i - 1] - luma[i + WIDTH - 1];
        const gy = luma[i + WIDTH - 1] + 2 * luma[i + WIDTH] + luma[i + WIDTH + 1] - luma[i - WIDTH - 1] - 2 * luma[i - WIDTH] - luma[i - WIDTH + 1];
        if (Math.hypot(gx, gy) > 48) edges += 1;
      }
    }
    return edges / ((WIDTH - 2) * (HEIGHT - 2));
  }

  /**
   * Colourfulness (Hasler and Süsstrunk 2003): 0 is grey, above about 60 is vivid.
   * @returns {number}
   */
  colourfulness() {
    const n = WIDTH * HEIGHT;
    let rg = 0, yb = 0, rg2 = 0, yb2 = 0;
    for (let i = 0; i < n; i += 1) {
      const r = this.rgb[i * 3], g = this.rgb[i * 3 + 1], b = this.rgb[i * 3 + 2];
      const a = r - g;
      const c = 0.5 * (r + g) - b;
      rg += a; yb += c; rg2 += a * a; yb2 += c * c;
    }
    const sd = Math.sqrt(rg2 / n - (rg / n) ** 2 + yb2 / n - (yb / n) ** 2);
    return sd + 0.3 * Math.hypot(rg / n, yb / n);
  }

  /**
   * Contrast of what labels add: for the pixels a label changed, the ratio between
   * the pixel with and without it, at the given percentile (text cores sit high).
   * @param {Image} without the same scene with labels off
   * @param {number} percentile 0..1
   * @returns {number}
   */
  labelContrast(without, percentile) {
    const ratios = [];
    for (let i = 0; i < WIDTH * HEIGHT; i += 1) {
      const on = [this.rgb[i * 3], this.rgb[i * 3 + 1], this.rgb[i * 3 + 2]];
      const off = [without.rgb[i * 3], without.rgb[i * 3 + 1], without.rgb[i * 3 + 2]];
      if (Math.abs(on[0] - off[0]) + Math.abs(on[1] - off[1]) + Math.abs(on[2] - off[2]) < 24) continue;
      const hex = (/** @type {number[]} */ c) => srgbToHex(/** @type {[number, number, number]} */ (c.map((v) => v / 255)));
      ratios.push(contrast(hex(on), hex(off)));
    }
    ratios.sort((a, b) => a - b);
    return ratios.length ? ratios[Math.floor(percentile * (ratios.length - 1))] : 0;
  }

  /**
   * Encode as a PNG, with nothing but zlib.
   * @returns {Buffer}
   */
  png() {
    const rows = Buffer.alloc(HEIGHT * (WIDTH * 3 + 1));
    for (let y = 0; y < HEIGHT; y += 1) this.rgb.copy(rows, y * (WIDTH * 3 + 1) + 1, y * WIDTH * 3, (y + 1) * WIDTH * 3);
    const chunk = (/** @type {string} */ type, /** @type {Buffer} */ data) => {
      const body = Buffer.concat([Buffer.from(type), data]);
      const out = Buffer.alloc(body.length + 8);
      out.writeUInt32BE(data.length, 0);
      body.copy(out, 4);
      out.writeUInt32BE(zlib.crc32(body), body.length + 4);
      return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(WIDTH, 0);
    header.writeUInt32BE(HEIGHT, 4);
    header.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
  }
}

/**
 * Render every scene for every theme and emphasis and measure it.
 * @param {{ tokens?: string, out?: string, set?: "train" | "holdout" }} options
 * @returns {Promise<Record<string, number>>}
 */
export async function render(options = {}) {
  const { validateStyleMin } = await import("@maplibre/maplibre-gl-style-spec");
  const { chromium } = await import("playwright").catch(() => require("playwright"));
  const server = await serve();
  // Software WebGL, the same on every machine. Chrome no longer falls back to it on its own.
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  // Nothing in a scene needs the network. A request that leaves the machine is a bug in the scene.
  await context.route((url) => !url.href.startsWith(server.url), (route) => route.abort());
  const page = await context.newPage();
  /** @type {Record<string, number>} */
  const metrics = {};
  const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
  const put = (/** @type {string} */ id, /** @type {number} */ value) => {
    if (Number.isFinite(value)) metrics[id] = round(value);
  };

  try {
    await page.goto(server.url);
    await page.waitForFunction("window.ready === true");
    if (!(await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl2"))))) {
      throw new Error("No WebGL2 context in this browser: MapLibre GL JS 6 cannot draw.");
    }
    const draw = async (/** @type {object} */ scene) => new Image(Buffer.from(await page.evaluate((s) => window.drawScene(s), scene), "base64"));

    for (const theme of THEMES) {
      const tokens = loadTheme(theme, options.tokens);
      for (const emphasis of EMPHASES) {
        const id = `${theme}.${emphasis}`;
        const flavor = flavorOf(tokens, /** @type {any} */ (emphasis));
        const cw = recipes(toMapLibreValues(tokens, theme, /** @type {any} */ (emphasis)));
        const invalid = validateStyleMin(/** @type {any} */ (everyRecipe(cw)));
        if (invalid.length) throw new Error(`${id}: a recipe produces a style the renderer rejects: ${invalid.map((p) => p.message).join("; ")}`);

        for (const [name, scene] of Object.entries(SCENES)) {
          if (options.set && scene.set !== options.set) continue;
          const built = scene.build(cw);
          const compose = (/** @type {boolean} */ labels) => {
            const base = basemap(flavor, cw, labels);
            return { zoom: scene.zoom, sources: { base: base.features, places: base.places, ...(built.sources ?? {}) }, layers: base.layers, data: built.layers };
          };
          const spec = compose(scene.labels);

          // The recipes must produce a style the renderer's own validator accepts.
          const style = {
            version: 8,
            sources: Object.fromEntries(Object.keys(spec.sources).map((source) => [source, { type: "geojson", data: { type: "FeatureCollection", features: [] } }])),
            layers: [...spec.layers, ...spec.data.map(([layer]) => layer)],
          };
          const problems = validateStyleMin(/** @type {any} */ (style));
          if (problems.length) throw new Error(`${name} ${id}: the style is not valid: ${problems.map((p) => p.message).join("; ")}`);

          const image = await draw(spec);
          put(`render.edge-density.${name}.${id}`, image.edgeDensity());
          put(`render.colourfulness.${name}.${id}`, image.colourfulness());
          if (scene.labels) put(`render.label-contrast.${name}.${id}`, image.labelContrast(await draw(compose(false)), 0.75));

          const marks = built.probes.filter((p) => p.kind === "mark");
          if (marks.length) {
            // A mark is found by the ring around it: mark against casing, on every ground.
            // A 2px ring is anti-aliased on both edges, so no pixel need reach the casing colour:
            // the probe walks outward from the mark and takes the strongest pixel of the ring.
            const ring = (/** @type {any} */ p) => Math.max(...[-2, -1, 0, 1, 2].map((d) => contrast(image.at(p.centre), image.at([p.casing[0] + d, p.casing[1]], 0))));
            put(`render.mark-casing-contrast.${name}.${id}`, Math.min(...marks.map(ring)));
            put(`render.mark-land-contrast.${name}.${id}`, Math.min(...marks.filter((p) => p.ground === "land").map((p) => contrast(image.at(p.centre), image.at(p.outside)))));
            const onLand = marks.filter((p) => p.ground === "land").map((p) => image.at(p.centre));
            let closest = Infinity;
            for (let i = 0; i < onLand.length; i += 1) for (let j = i + 1; j < onLand.length; j += 1) closest = Math.min(closest, deltaEUcs(onLand[i], onLand[j]));
            put(`render.mark-separation.${name}.${id}`, closest);
          }
          const classes = built.probes.filter((p) => p.kind === "class").map((p) => image.at(p.centre, 3));
          if (classes.length) {
            put(`render.class-separation.${name}.${id}`, Math.min(...classes.slice(1).map((c, i) => deltaEUcs(classes[i], c))));
            if (name === "choropleth") {
              // The scorecard blends in arithmetic; the renderer blends in a GPU. They must agree.
              const steps = cw.values.ramps["seq-hydro"]["7"].map((c) => over(c, cw.values.opacity.choropleth, flavor.land));
              put(`render.blend-error.${name}.${id}`, Math.max(...classes.map((c, i) => deltaEUcs(c, steps[i]))));
            }
          }
          const route = built.probes.filter((p) => p.kind === "route");
          if (route.length) {
            const edge = (/** @type {any} */ p) => Math.max(...[2, 3, 4, 5].map((d) => contrast(image.at(p.centre, 0), image.at([p.centre[0], p.centre[1] - d], 0))));
            put(`render.route-casing-contrast.${name}.${id}`, Math.min(...route.map(edge)));
          }

          if (options.out) {
            fs.mkdirSync(options.out, { recursive: true });
            fs.writeFileSync(path.join(options.out, `${name}.${id}.png`), image.png());
          }
        }
      }
    }
    for (const theme of THEMES) {
      const quiet = metrics[`render.edge-density.basemap.${theme}.muted`];
      const full = metrics[`render.edge-density.basemap.${theme}.default`];
      if (quiet !== undefined && full) put(`render.muted-clutter-share.${theme}`, quiet / full);
    }
  } finally {
    await browser.close();
    server.close();
  }
  return Object.fromEntries(Object.entries(metrics).sort(([a], [b]) => a.localeCompare(b)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (/** @type {string} */ name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const metrics = await render({
    tokens: value("tokens") ? path.resolve(value("tokens")) : undefined,
    out: value("out") ? path.resolve(value("out")) : undefined,
    set: /** @type {any} */ (value("set")),
  });
  console.log(JSON.stringify(metrics, null, 2));
  if (args.includes("--check")) {
    const { gateFailures, loadThresholds } = await import("./scorecard.mjs");
    const failures = gateFailures(metrics, loadThresholds());
    for (const failure of failures) console.error(`gate missed: ${failure}`);
    if (failures.length) process.exitCode = 1;
  }
}
