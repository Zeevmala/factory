/**
 * Builds a 3 x 3 bivariate palette from two single-hue ramps that share a pale
 * neutral start: cell (a, b) is ramp A's step a multiplied with ramp B's step b,
 * so both variables darken the cell and the high-high corner is the darkest.
 * The two hues sit on the blue-yellow axis, the one protan and deutan readers keep.
 *
 *   node design/lab/tools/bivariate-build.mjs [hueA hueB]
 *
 * A lab instrument: prints the nine colours (rows a = 1..3, columns b = 1..3) and
 * how far apart the closest pair is.
 */

import { hexToOklch, hexToSrgb, oklchToHex, srgbToHex, worstCaseUcs } from "../../lib/color.mjs";

const [hueA, hueB] = process.argv.slice(2).map(Number);
const start = { L: 0.925, C: 0.004 };
const ramp = (/** @type {number} */ h) => [
  oklchToHex({ ...start, h }),
  oklchToHex({ L: 0.79, C: 0.075, h }),
  oklchToHex({ L: 0.63, C: 0.13, h }),
];
const A = ramp(hueA || 235);
const B = ramp(hueB || 55);
const multiply = (/** @type {string} */ p, /** @type {string} */ q) => {
  const white = hexToSrgb(oklchToHex({ ...start, h: 0 }));
  const x = hexToSrgb(p);
  const y = hexToSrgb(q);
  return srgbToHex(/** @type {[number, number, number]} */ (x.map((v, i) => (v * y[i]) / white[i])));
};
const cells = A.map((a) => B.map((b) => multiply(a, b)));
const flat = cells.flat();
let closest = Infinity;
let closestSeen = Infinity;
for (let i = 0; i < 9; i += 1) for (let j = i + 1; j < 9; j += 1) {
  closest = Math.min(closest, worstCaseUcs(flat[i], flat[j], ["normal"]).value);
  closestSeen = Math.min(closestSeen, worstCaseUcs(flat[i], flat[j]).value);
}
console.error(`closest pair: ${closest.toFixed(1)} (normal vision), ${closestSeen.toFixed(1)} (any vision); lightness ${flat.map((c) => hexToOklch(c).L.toFixed(2)).join(" ")}`);
console.log(JSON.stringify(cells));
