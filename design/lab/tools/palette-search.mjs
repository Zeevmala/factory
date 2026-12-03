/**
 * Searches for a six-colour categorical palette for one theme: the set that keeps
 * its closest pair as far apart as possible, for every way of seeing in `VISIONS`,
 * while every colour still reads on the basemap and against its casing.
 *
 *   node design/lab/tools/palette-search.mjs light [--seed 7] [--rounds 12] [--chroma-min 0.1] [--light-min 0.38] [--notice-min 1.1]
 *   node design/lab/tools/palette-search.mjs dark --anchor '["#...", ...]'   keep each hue near the light theme's
 *   node design/lab/tools/palette-search.mjs light --anchor '[...]' --hold   the anchors are the design: keep hue and chroma, find the lightnesses
 *   ... --fix 0,3                                                            take anchors 0 and 3 exactly as given
 *
 * The neutral "other" colour is searched with the six, and the selection and route
 * colours are held as reserved: a category must not be mistaken for any of them.
 * Those pairs count at a discount (OTHER_SHARE, RESERVED_SHARE of the floor), since
 * "other" is a grey among colours and selection and route differ in shape as well.
 *
 * A lab instrument, not part of the build: it proposes hex values, a person or
 * an experiment puts them in the token files, and the scorecard judges them.
 * The search is seeded, so a run can be repeated.
 */

import { VISIONS, contrast, hexToOklch, hexToUcs, lightnessContrast, noticeability, oklchToHex, seenAs } from "../../lib/color.mjs";
import { hexOf, loadTheme } from "../../lib/tokens.mjs";

const args = process.argv.slice(2);
const theme = /** @type {"light" | "dark"} */ (args[0] ?? "light");
const option = (/** @type {string} */ name, /** @type {string} */ fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const ROUNDS = Number(option("rounds", "12"));
/** A palette must clear this multiple of the noticeable difference at the smallest mark to be considered. */
const NOTICE_MIN = Number(option("notice-min", "1.1"));
/** With --hold, the anchors are the design: each colour keeps its hue (within 8 degrees) and its chroma (within 0.025); the search only finds the lightnesses that keep them apart. */
const HOLD = args.includes("--hold");
/** --hold-hue 0,5: only these anchors keep their hue within 8 degrees; the rest may drift as usual. */
const HOLD_HUE = new Set(option("hold-hue", "").split(",").filter(Boolean).map(Number));
/** --fix 0,2: these anchors are taken exactly as given and never moved. */
const FIXED = new Set(option("fix", "").split(",").filter(Boolean).map(Number));
const ANCHOR = option("anchor", "") ? /** @type {string[]} */ (JSON.parse(option("anchor", ""))) : null;

/** Mulberry32: a small seeded generator, so a search can be repeated. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tokens = loadTheme(theme);
const lands = ["default", "muted"].map((e) => hexOf(tokens, `map.${e}.land`));
const casing = hexOf(tokens, "data.casing");
const reserved = ["data.selection", "data.route"].map((key) => hexOf(tokens, key));
const MARK_MIN = 8;
const OTHER_SHARE = 0.7;
const RESERVED_SHARE = 0.5;

// What a colour must hold on its own. Chroma is banded: enough to be a colour, not enough to shout.
// The floors on chroma and lightness are taste, not science: without them the search
// returns near-black olives and plums that separate well and look like mud.
const LIMITS = {
  contrast: 3.05,
  lc: 45,
  chroma: [Number(option("chroma-min", "0.1")), Number(option("chroma-max", "0.19"))],
  lightness: theme === "light" ? [Number(option("light-min", "0.38")), 0.7] : [0.6, Number(option("light-max", "0.92"))],
  hueGap: 32,
};

/**
 * @param {{ L: number, C: number, h: number }} lch
 * @returns {string | null} hex when the colour is usable on this theme's map
 */
function usable(lch, neutral = false) {
  if (lch.L < LIMITS.lightness[0] || lch.L > LIMITS.lightness[1]) return null;
  const hex = oklchToHex(lch);
  const real = hexToOklch(hex);
  if (!neutral && (real.C < LIMITS.chroma[0] || real.C > LIMITS.chroma[1])) return null;
  if (contrast(hex, casing) < LIMITS.contrast) return null;
  for (const land of lands) {
    if (contrast(hex, land) < LIMITS.contrast) return null;
    if (Math.abs(lightnessContrast(hex, land)) < LIMITS.lc) return null;
  }
  return hex;
}

/**
 * Score a palette of six categories followed by "other": the closest pair in
 * CAM02-UCS over every way of seeing, or -1 when two categories share a hue family.
 * @param {string[]} palette six categories, then the neutral
 * @returns {{ floor: number, notice: number }}
 */
function measure(palette) {
  const all = [...palette, ...reserved];
  const seen = all.map((hex) => VISIONS.map((vision) => seenAs(hex, vision)));
  const ucs = seen.map((row) => row.map(hexToUcs));
  const hues = palette.slice(0, 6).map((hex) => hexToOklch(hex).h);
  let floor = Infinity;
  let notice = Infinity;
  for (let i = 0; i < 6; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const share = j < 6 ? 1 : j === 6 ? OTHER_SHARE : RESERVED_SHARE;
      if (j < 6 && Math.abs(((hues[i] - hues[j] + 540) % 360) - 180) < LIMITS.hueGap) return { floor: -1, notice: 0 };
      for (let v = 0; v < VISIONS.length; v += 1) {
        const p = ucs[i][v];
        const q = ucs[j][v];
        floor = Math.min(floor, Math.hypot(p.J - q.J, p.a - q.a, p.b - q.b) / share);
        if (j < 6) notice = Math.min(notice, noticeability(seen[i][v], seen[j][v], MARK_MIN));
      }
    }
  }
  return { floor, notice };
}

/**
 * One annealing run from a random usable start.
 * @param {() => number} random
 * @returns {{ palette: string[], floor: number, notice: number }}
 */
function anneal(random) {
  /** @type {{ L: number, C: number, h: number }[]} */
  let state = [];
  let hexes = [];
  while (state.length < 6) {
    const lch = {
      L: LIMITS.lightness[0] + random() * (LIMITS.lightness[1] - LIMITS.lightness[0]),
      C: LIMITS.chroma[0] + random() * (LIMITS.chroma[1] - LIMITS.chroma[0]),
      h: ANCHOR ? hexToOklch(ANCHOR[state.length]).h + (random() - 0.5) * (HOLD || HOLD_HUE.has(state.length) ? 8 : 40) : (state.length * 60 + random() * 50) % 360,
    };
    if (HOLD) lch.C = hexToOklch(ANCHOR[state.length]).C;
    if (ANCHOR && FIXED.has(state.length)) Object.assign(lch, hexToOklch(ANCHOR[state.length]));
    const hex = usable(lch);
    if (hex) {
      state.push(lch);
      hexes.push(hex);
    }
  }
  while (state.length < 7) {
    const lch = { L: LIMITS.lightness[0] + random() * (LIMITS.lightness[1] - LIMITS.lightness[0]), C: 0.006, h: 250 };
    const hex = usable(lch, true);
    if (hex) {
      state.push(lch);
      hexes.push(hex);
    }
  }
  let current = measure(hexes);
  let best = { palette: hexes.slice(), ...current, floor: current.notice >= NOTICE_MIN ? current.floor : -1 };
  const STEPS = 30000;
  for (let step = 0; step < STEPS; step += 1) {
    const heat = 1 - step / STEPS;
    const i = Math.floor(random() * 7);
    if (FIXED.has(i)) continue;
    const neutral = i === 6;
    const moved = {
      L: state[i].L + (random() - 0.5) * 0.16 * heat,
      C: neutral ? state[i].C : state[i].C + (random() - 0.5) * 0.06 * heat,
      h: neutral ? state[i].h : (state[i].h + (random() - 0.5) * 60 * heat + 360) % 360,
    };
    if (!neutral && ANCHOR && Math.abs(((moved.h - hexToOklch(ANCHOR[i]).h + 540) % 360) - 180) > (HOLD || HOLD_HUE.has(i) ? 8 : 28)) continue;
    if (!neutral && HOLD && Math.abs(moved.C - hexToOklch(ANCHOR[i]).C) > 0.025) continue;
    const hex = usable(moved, neutral);
    if (!hex) continue;
    const trial = hexes.slice();
    trial[i] = hex;
    const next = measure(trial);
    const gain = next.floor + 4 * Math.min(next.notice, NOTICE_MIN + 0.2) - (current.floor + 4 * Math.min(current.notice, NOTICE_MIN + 0.2));
    if (gain > 0 || random() < Math.exp(gain / (0.6 * heat + 0.01))) {
      state[i] = moved;
      hexes = trial;
      current = next;
      if (current.notice >= NOTICE_MIN && current.floor > best.floor) best = { palette: hexes.slice(), ...current };
    }
  }
  return best;
}

/**
 * Order a palette so that every prefix is the best it can be: start from the
 * most separated pair, then keep adding the colour furthest from those chosen.
 * A legend with three categories then uses the three most distinct colours.
 * @param {string[]} palette
 * @returns {string[]}
 */
function order(palette) {
  const distance = (/** @type {string} */ a, /** @type {string} */ b) =>
    Math.min(...VISIONS.map((v) => { const p = hexToUcs(seenAs(a, v)); const q = hexToUcs(seenAs(b, v)); return Math.hypot(p.J - q.J, p.a - q.a, p.b - q.b); }));
  let first = [0, 1];
  let far = -1;
  for (let i = 0; i < palette.length; i += 1) for (let j = i + 1; j < palette.length; j += 1) {
    const d = distance(palette[i], palette[j]);
    if (d > far) { far = d; first = [i, j]; }
  }
  const chosen = first.map((i) => palette[i]);
  const rest = palette.filter((_, i) => !first.includes(i));
  while (rest.length) {
    let pick = 0;
    let bestGap = -1;
    rest.forEach((candidate, i) => {
      const gap = Math.min(...chosen.map((c) => distance(candidate, c)));
      if (gap > bestGap) { bestGap = gap; pick = i; }
    });
    chosen.push(rest.splice(pick, 1)[0]);
  }
  return chosen;
}

const random = rng(Number(option("seed", "7")));
let best = { palette: /** @type {string[]} */ ([]), floor: -1, notice: 0 };
for (let round = 0; round < ROUNDS; round += 1) {
  const result = anneal(random);
  if (result.floor > best.floor) best = result;
  console.error(`round ${round + 1}: floor ${result.floor.toFixed(2)}, noticeability ${result.notice.toFixed(2)}`);
}
const six = best.palette.slice(0, 6);
console.log(JSON.stringify({
  theme, floor: Number(best.floor.toFixed(2)), noticeability: Number(best.notice.toFixed(2)),
  palette: ANCHOR ? six : order(six), other: best.palette[6],
}));
