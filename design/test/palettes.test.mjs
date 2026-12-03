/**
 * Checks on the palettes as sets that the scorecard does not already make:
 * status colours, the muted basemap, the direction of each ramp and the
 * structure of the bivariate palette. How far apart categories and ramp steps
 * are is the scorecard's job: see scorecard.test.mjs and lab/harness/thresholds.json.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { deltaE, hexToOklch, worstCaseDeltaE, worstCaseUcs } from "../lib/color.mjs";
import { FLAVOR_KEYS } from "../lib/adapters.mjs";
import { THEMES, hexOf, loadTheme } from "../lib/tokens.mjs";

const STEPS = [1, 2, 3, 4, 5, 6, 7];

for (const theme of THEMES) {
  const tokens = loadTheme(theme);
  const hex = (/** @type {string} */ key) => hexOf(tokens, key);

  test(`${theme}: success and danger differ without relying on red versus green`, () => {
    const worst = worstCaseDeltaE(hex("color.success.default"), hex("color.danger.default"));
    assert.ok(worst.value >= 0.1, `success vs danger: ${worst.value.toFixed(3)} under ${worst.vision}`);
  });

  test(`${theme}: the muted basemap is less colourful than the default one`, () => {
    const meanChroma = (/** @type {string} */ emphasis) =>
      FLAVOR_KEYS.reduce((sum, key) => sum + hexToOklch(hex(`map.${emphasis}.${key}`)).C, 0) / FLAVOR_KEYS.length;
    assert.ok(meanChroma("muted") < meanChroma("default") * 0.6, `muted ${meanChroma("muted").toFixed(3)} vs default ${meanChroma("default").toFixed(3)}`);
  });

  test(`${theme}: water, land and greenspace are told apart`, () => {
    for (const emphasis of ["default", "muted"]) {
      const land = hex(`map.${emphasis}.land`);
      assert.ok(deltaE(hex(`map.${emphasis}.water`), land) >= 0.04, `${emphasis}: water vs land`);
      assert.ok(deltaE(hex(`map.${emphasis}.greenspace`), land) >= 0.015, `${emphasis}: greenspace vs land`);
    }
  });
}

for (const theme of THEMES) {
  const tokens = loadTheme(theme);
  const hex = (/** @type {string} */ key) => hexOf(tokens, key);
  const land = hexToOklch(hex("map.muted.land")).L;

  for (const ramp of ["hydro", "emrld"]) {
    test(`${theme}: sequential ${ramp} leaves the ground step by step`, () => {
      const lightness = STEPS.map((n) => hexToOklch(hex(`data.seq.${ramp}.${n}`)).L);
      for (let i = 1; i < lightness.length; i += 1) {
        assert.ok(Math.abs(lightness[i] - land) > Math.abs(lightness[i - 1] - land), `step ${i + 1} is not further from land than step ${i}`);
        assert.ok(theme === "light" ? lightness[i] < lightness[i - 1] : lightness[i] > lightness[i - 1], `step ${i + 1} runs the wrong way for the ${theme} map`);
      }
    });
  }
}

const tokens = loadTheme("light");
const hex = (/** @type {string} */ key) => hexOf(tokens, key);

for (const ramp of ["geyser", "earth"]) {
  test(`diverging ${ramp}: light middle, dark ends, ends distinct for colour-blind readers`, () => {
    const colours = STEPS.map((n) => hex(`data.div.${ramp}.${n}`));
    const lightness = colours.map((c) => hexToOklch(c).L);
    assert.equal(Math.max(...lightness), lightness[3], "the midpoint is not the lightest step");
    for (let i = 1; i <= 3; i += 1) {
      assert.ok(lightness[3 - i] < lightness[4 - i], `left arm does not darken at step ${4 - i}`);
      assert.ok(lightness[3 + i] < lightness[2 + i], `right arm does not darken at step ${4 + i}`);
    }
    const ends = worstCaseUcs(colours[0], colours[6]);
    assert.ok(ends.value >= 20, `ends: ${ends.value.toFixed(1)} under ${ends.vision}`);
  });
}

test("bivariate: each variable darkens its own axis, and the two high corners differ for colour-blind readers", () => {
  const cell = (/** @type {number} */ a, /** @type {number} */ b) => hex(`data.biv.${a}${b}`);
  const L = (/** @type {number} */ a, /** @type {number} */ b) => hexToOklch(cell(a, b)).L;
  for (const fixed of [1, 2, 3]) {
    assert.ok(L(1, fixed) > L(2, fixed) && L(2, fixed) > L(3, fixed), `first variable does not darken column ${fixed}`);
    assert.ok(L(fixed, 1) > L(fixed, 2) && L(fixed, 2) > L(fixed, 3), `second variable does not darken row ${fixed}`);
  }
  // High in one variable only: the two corners a reader must never confuse.
  const corners = worstCaseUcs(cell(3, 1), cell(1, 3));
  assert.ok(corners.value >= 20, `high-low against low-high: ${corners.value.toFixed(1)} under ${corners.vision}`);
});
