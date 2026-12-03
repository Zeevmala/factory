/**
 * Re-spaces a ramp so its steps are perceptually even: keeps the path the given
 * stops trace through OKLab and both end colours, and moves the inner stops to
 * equal distances along that path, measured in CAM02-UCS.
 *
 *   node design/lab/tools/ramp-respace.mjs '["#e0f1ff", "...", "#073654"]'
 *   node design/lab/tools/ramp-respace.mjs --diverging '[...]'    each arm on its own, midpoint kept
 *
 * A lab instrument: it prints hex values and the evenness before and after.
 */

import { deltaEUcs, rampEvenness, sampleRamp } from "../../lib/color.mjs";

/**
 * @param {string[]} stops
 * @returns {string[]}
 */
export function respace(stops) {
  const fine = sampleRamp(stops, 2001);
  const last = stops.length - 1;
  // Positions of the stops along the fine path, as indices. Distances between
  // neighbouring stops are straight lines in CAM02-UCS, not lengths along the
  // path, so equal spacing is found by moving the stops until the lines match.
  let at = stops.map((_, n) => Math.round((n / last) * (fine.length - 1)));
  for (let pass = 0; pass < 60; pass += 1) {
    const chord = at.slice(1).map((index, i) => deltaEUcs(fine[at[i]], fine[index]));
    const total = chord.reduce((sum, d) => sum + d, 0);
    const reach = [0];
    for (const d of chord) reach.push(reach.at(-1) + d);
    const next = at.map((index, n) => {
      if (n === 0 || n === last) return index;
      const wanted = (total * n) / last;
      const k = Math.min(last - 1, reach.findIndex((d, i) => i > 0 && d >= wanted) - 1);
      const share = (wanted - reach[k]) / (reach[k + 1] - reach[k]);
      return Math.round(at[k] + share * (at[k + 1] - at[k]));
    });
    if (next.every((index, n) => index === at[n])) break;
    at = next;
  }
  return at.map((index, n) => (n === 0 || n === last ? stops[n] : fine[index]));
}

const args = process.argv.slice(2);
if (args.length) {
  const diverging = args.includes("--diverging");
  const stops = /** @type {string[]} */ (JSON.parse(args.find((a) => a.startsWith("["))));
  const mid = (stops.length - 1) / 2;
  const result = diverging ? [...respace(stops.slice(0, mid + 1)), ...respace(stops.slice(mid)).slice(1)] : respace(stops);
  const show = (/** @type {string[]} */ ramp) => {
    const even = rampEvenness(ramp);
    return `cv ${even.cv.toFixed(3)}, smallest/largest step ${even.ratio.toFixed(3)}`;
  };
  console.error(`before: ${show(stops)}\nafter:  ${show(result)}`);
  console.log(JSON.stringify(result));
}
