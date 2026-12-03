/**
 * The scorecard: every number the lab uses to judge a set of tokens, computed
 * from the tokens alone. Deterministic, no dependencies, no renderer.
 *
 *   node design/lab/harness/scorecard.mjs                     score design/tokens, print JSON
 *   node design/lab/harness/scorecard.mjs --tokens <dir>      score another tokens directory
 *   node design/lab/harness/scorecard.mjs --table             print a readable table
 *
 * Each metric has an entry in thresholds.json that says which way is better, the
 * floor or ceiling it must hold (a gate), and what the lab is aiming for (a target).
 * A metric this file cannot compute for a set of tokens is left out, never guessed.
 *
 * This file is the evaluator. The loop that proposes token changes may read it
 * and may not change it: see ../PROGRAM.md.
 *
 * @typedef {import("../../lib/tokens.mjs").TokenMap} TokenMap
 * @typedef {Record<string, number>} Scorecard metric id -> value
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  VISIONS, contrast, hexToLab, hexToOklch, lightnessContrast, noticeability, over,
  rampEvenness, sampleRamp, seenAs, worstCaseUcs,
} from "../../lib/color.mjs";
import { THEMES, alphaOf, hexOf, loadTheme, resolve } from "../../lib/tokens.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EMPHASES = ["default", "muted"];
/** Basemap colours that fill area: what data is drawn on. */
const FILLS = ["land", "water", "greenspace", "built", "road-minor", "road-major", "road-motorway"];
const CATEGORIES = [1, 2, 3, 4, 5, 6];
/** Tokens the measures are taken at. A person changes these; a candidate that does is refused. */
export const PARAMETERS = ["size.mark-min", "opacity.fill-area", "opacity.fill-choropleth"];

/**
 * @param {TokenMap} tokens
 * @param {string} key
 * @returns {string | null} hex, or null when the token does not exist
 */
function maybeHex(tokens, key) {
  return tokens.has(key) ? hexOf(tokens, key) : null;
}

/**
 * @param {TokenMap} tokens
 * @param {string} key
 * @param {number} fallback
 * @returns {number}
 */
function numberOf(tokens, key, fallback) {
  if (!tokens.has(key)) return fallback;
  const value = resolve(tokens, key).value;
  if (typeof value === "number") return value;
  return /** @type {{ value: number }} */ (value).value;
}

/**
 * Ramp names under a token group, with their steps in order.
 * @param {TokenMap} tokens
 * @param {string} group e.g. "data.seq"
 * @returns {Map<string, string[]>}
 */
function ramps(tokens, group) {
  /** @type {Map<string, [number, string][]>} */
  const found = new Map();
  for (const key of tokens.keys()) {
    const match = new RegExp(`^${group.replace(".", "\\.")}\\.([a-z0-9-]+)\\.(\\d+)$`).exec(key);
    if (!match) continue;
    if (!found.has(match[1])) found.set(match[1], []);
    found.get(match[1]).push([Number(match[2]), hexOf(tokens, key)]);
  }
  return new Map([...found].map(([name, steps]) => [name, steps.sort((a, b) => a[0] - b[0]).map(([, hex]) => hex)]));
}

const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/**
 * Score one tokens directory.
 * @param {string} [dir] tokens directory; the system's own by default
 * @returns {Scorecard}
 */
export function score(dir) {
  /** @type {Scorecard} */
  const out = {};
  const set = (/** @type {string} */ id, /** @type {number} */ value) => {
    if (Number.isFinite(value)) out[id] = round(value);
  };

  // What the measures below are taken at. Reported so the gate can refuse a change to them:
  // a category does not get more distinct because the smallest mark was declared larger.
  const shared = loadTheme("light", dir);
  for (const key of PARAMETERS) if (shared.has(key)) set(`param.${key}`, numberOf(shared, key, NaN));

  for (const theme of THEMES) {
    const tokens = loadTheme(theme, dir);
    const hex = (/** @type {string} */ key) => hexOf(tokens, key);
    const cats = CATEGORIES.map((n) => hex(`data.cat.${n}`));
    const markMin = numberOf(tokens, "size.mark-min", 8);

    // Categories as a set: how far apart is the closest pair, in each way of seeing.
    let minUcs = Infinity;
    let minUcsNormal = Infinity;
    let minNotice = Infinity;
    for (let i = 0; i < cats.length; i += 1) {
      for (let j = i + 1; j < cats.length; j += 1) {
        minUcs = Math.min(minUcs, worstCaseUcs(cats[i], cats[j]).value);
        minUcsNormal = Math.min(minUcsNormal, worstCaseUcs(cats[i], cats[j], ["normal"]).value);
        for (const vision of VISIONS) {
          minNotice = Math.min(minNotice, noticeability(seenAs(cats[i], vision), seenAs(cats[j], vision), markMin));
        }
      }
    }
    set(`cat.min-ucs.${theme}`, minUcs);
    set(`cat.min-ucs-normal.${theme}`, minUcsNormal);
    set(`cat.min-noticeability.${theme}`, minNotice);
    const lightness = cats.map((c) => hexToLab(c).L);
    set(`cat.lightness-span.${theme}`, Math.max(...lightness) - Math.min(...lightness));
    set(`cat.max-chroma.${theme}`, Math.max(...cats.map((c) => hexToOklch(c).C)));
    const other = maybeHex(tokens, "data.cat.other");
    if (other) set(`cat.other-min-ucs.${theme}`, Math.min(...cats.map((c) => worstCaseUcs(c, other).value)));

    // Interface text.
    const surfaces = ["color.surface.0", "color.surface.1", "color.surface.2"].map(hex);
    set(`ui.text-lc.${theme}`, Math.min(...surfaces.map((s) => Math.abs(lightnessContrast(hex("color.text.default"), s)))));
    set(`ui.text-muted-lc.${theme}`, Math.min(...surfaces.map((s) => Math.abs(lightnessContrast(hex("color.text.muted"), s)))));

    for (const emphasis of EMPHASES) {
      const map = (/** @type {string} */ key) => hex(`map.${emphasis}.${key}`);
      const id = `${theme}.${emphasis}`;
      const grounds = FILLS.map(map);
      const land = map("land");

      // Data on the basemap: a mark reads against land, and against its casing on any other ground.
      const casing = hex("data.casing");
      set(`cat.min-contrast-on-map.${id}`, Math.min(...cats.flatMap((c) => [contrast(c, land), contrast(c, casing)])));
      set(`cat.min-lc-on-land.${id}`, Math.min(...cats.map((c) => Math.abs(lightnessContrast(c, land)))));
      set(`cat.min-ucs-to-ground.${id}`, Math.min(...cats.flatMap((c) => grounds.map((g) => worstCaseUcs(c, g).value))));

      // The basemap as a ground: how wide a lightness band its fills take, how colourful they are.
      const fillLch = grounds.map(hexToOklch);
      set(`basemap.fill-band.${id}`, Math.max(...fillLch.map((c) => c.L)) - Math.min(...fillLch.map((c) => c.L)));
      set(`basemap.max-chroma.${id}`, Math.max(...fillLch.map((c) => c.C)));
      set(`basemap.land-water.${id}`, worstCaseUcs(land, map("water")).value);

      // Labels: read on every ground they cross, through their halo's colour.
      set(`label.min-contrast.${id}`, Math.min(...grounds.map((g) => contrast(map("label"), g))));
      set(`label.lc-on-land.${id}`, Math.abs(lightnessContrast(map("label"), land)));
      set(`label.water-lc.${id}`, Math.abs(lightnessContrast(map("label-water"), map("water"))));
      const shadow = maybeHex(tokens, `map.${emphasis}.relief-shadow`);
      if (shadow) {
        // Darkest and lightest ground a label can meet: land under full hillshade shadow or highlight.
        const shaded = over(shadow, alphaOf(tokens, `map.${emphasis}.relief-shadow`), land);
        const lit = over(map("relief-highlight"), alphaOf(tokens, `map.${emphasis}.relief-highlight`), land);
        set(`label.min-contrast-on-relief.${id}`, Math.min(contrast(map("label"), shaded), contrast(map("label"), lit)));
        set(`relief.shadow-depth.${id}`, worstCaseUcs(shaded, land, ["normal"]).value);
      }

      // Area data at the two fill opacities, composited over land as the renderer does.
      const areaAlpha = numberOf(tokens, "opacity.fill-area", 0.35);
      const choroAlpha = numberOf(tokens, "opacity.fill-choropleth", areaAlpha);
      const blend = (/** @type {string} */ c) => over(c, choroAlpha, land);
      for (const [group, kind] of [["data.seq", "seq"], ["data.div", "div"]]) {
        for (const [name, steps] of ramps(tokens, group)) {
          const drawn = steps.map(blend);
          let weakest = Infinity;
          for (let i = 1; i < drawn.length; i += 1) weakest = Math.min(weakest, worstCaseUcs(drawn[i - 1], drawn[i]).value);
          set(`ramp.drawn-min-step.${kind}-${name}.${id}`, weakest);
        }
      }
      const drawnCats = cats.map((c) => over(c, areaAlpha, land));
      let weakestArea = Infinity;
      for (let i = 0; i < drawnCats.length; i += 1) {
        for (let j = i + 1; j < drawnCats.length; j += 1) weakestArea = Math.min(weakestArea, worstCaseUcs(drawnCats[i], drawnCats[j]).value);
      }
      set(`cat.drawn-area-min-ucs.${id}`, weakestArea);
      // A sequential ramp starts at the ground and leaves it: the low end is the end nearest land.
      for (const [name, steps] of ramps(tokens, "data.seq")) {
        const drawn = steps.map(blend);
        set(`ramp.grounded.seq-${name}.${id}`, worstCaseUcs(drawn.at(-1), land, ["normal"]).value - worstCaseUcs(drawn[0], land, ["normal"]).value);
      }
    }
  }

  // Ramps as designed: evenness of the classes, and of the continuous ramp through them.
  const tokens = loadTheme("light", dir);
  for (const [group, kind] of [["data.seq", "seq"], ["data.div", "div"]]) {
    for (const [name, steps] of ramps(tokens, group)) {
      const id = `${kind}-${name}`;
      const even = rampEvenness(steps);
      set(`ramp.cv.${id}`, even.cv);
      set(`ramp.step-ratio.${id}`, even.ratio);
      let weakest = Infinity;
      for (let i = 1; i < steps.length; i += 1) weakest = Math.min(weakest, worstCaseUcs(steps[i - 1], steps[i]).value);
      set(`ramp.min-step.${id}`, weakest);
      set(`ramp.continuous-cv.${id}`, rampEvenness(sampleRamp(steps, 33)).cv);
      if (kind === "div") {
        const mid = (steps.length - 1) / 2;
        const left = rampEvenness(steps.slice(0, mid + 1)).length;
        const right = rampEvenness(steps.slice(mid)).length;
        set(`ramp.arm-balance.${id}`, Math.min(left, right) / Math.max(left, right));
      }
    }
  }
  const bivariate = [1, 2, 3].flatMap((a) => [1, 2, 3].map((b) => maybeHex(tokens, `data.biv.${a}${b}`)));
  if (bivariate.every(Boolean)) {
    let weakest = Infinity;
    for (let i = 0; i < 9; i += 1) for (let j = i + 1; j < 9; j += 1) weakest = Math.min(weakest, worstCaseUcs(bivariate[i], bivariate[j], ["normal"]).value);
    set("biv.min-ucs", weakest);
  }

  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The threshold entry that governs a metric: the longest id prefix listed in thresholds.json.
 * @param {Record<string, any>} thresholds
 * @param {string} id
 * @returns {{ better: "higher" | "lower", gate?: number, target?: number, epsilon: number, why: string } | null}
 */
export function ruleFor(thresholds, id) {
  const parts = id.split(".");
  for (let n = parts.length; n > 0; n -= 1) {
    const rule = thresholds.metrics[parts.slice(0, n).join(".")];
    if (rule) return { epsilon: thresholds.epsilon, ...rule };
  }
  return null;
}

/** @returns {Record<string, any>} */
export function loadThresholds() {
  return JSON.parse(fs.readFileSync(path.join(HERE, "thresholds.json"), "utf8"));
}

/**
 * Metrics that miss their gate.
 * @param {Scorecard} card
 * @param {Record<string, any>} thresholds
 * @returns {string[]}
 */
export function gateFailures(card, thresholds) {
  const failures = [];
  for (const [id, value] of Object.entries(card)) {
    const rule = ruleFor(thresholds, id);
    if (!rule || rule.gate === undefined) continue;
    const ok = rule.better === "higher" ? value >= rule.gate : value <= rule.gate;
    if (!ok) failures.push(`${id} = ${value}, must be ${rule.better === "higher" ? "at least" : "at most"} ${rule.gate}`);
  }
  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--tokens");
  const card = score(at >= 0 ? path.resolve(args[at + 1]) : undefined);
  if (args.includes("--table")) {
    const thresholds = loadThresholds();
    for (const [id, value] of Object.entries(card)) {
      const rule = ruleFor(thresholds, id);
      const gate = rule?.gate === undefined ? "" : `gate ${rule.better === "higher" ? ">=" : "<="} ${rule.gate}`;
      const target = rule?.target === undefined ? "" : `target ${rule.target}`;
      console.log(`${id.padEnd(48)} ${String(value).padStart(8)}  ${gate.padEnd(14)} ${target}`);
    }
  } else {
    console.log(JSON.stringify(card, null, 2));
  }
}
