/**
 * Checks on the editorial palettes: the card tokens (ground, ink, panel) and the
 * plate tokens drawn inside a card's figure panel.
 *
 * They live outside the lab's scorecard on purpose. The scorecard judges colours
 * against a basemap; these never meet one. The floors are the same ones the
 * system holds elsewhere: 4.5:1 for text and 3:1 for large text and marks
 * (WCAG 2 AA), 16 CAM02-UCS between categories for every way of seeing, and the
 * ramp gates of lab/harness/thresholds.json.
 *
 * A group whose name ends in -sampled holds colours as recovered from the source
 * screenshot. Each must fail the measure its description names, and must have a
 * usable sibling: a suffix that no longer told the truth would be worse than none.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { contrast, hexToOklch, rampEvenness, worstCaseUcs } from "../lib/color.mjs";
import { THEMES, hexOf, loadTheme } from "../lib/tokens.mjs";

const TEXT = 4.5;
const LARGE = 3;
const CATEGORY_FLOOR = 16;
const RAMP = { cv: 0.1, ratio: 0.8, minStep: 8, armBalance: 0.85, ends: 20 };
const CARDS = ["paper", "ember", "harbor", "bloom", "saffron", "sky", "pine", "lime", "wine", "lilac"];
/** Grounds a colour-blind reader cannot tell apart must be closer than this to be called a pair; the brand book names each pair. */
const GROUND_FLOOR = 8;
const ALIKE_GROUNDS = ["lilac~sky", "lime~saffron"];
/** Which panel each plate is drawn on: the card whose panel token is its ground. */
const PANEL_OF = { kiln: "paper", harvest: "saffron", frost: "sky", moss: "lime", tide: "harbor", lagoon: "pine", relief: "paper", thermal: "wine", orchid: "bloom" };

const tokens = loadTheme("light");
const hex = (/** @type {string} */ key) => hexOf(tokens, key);

/**
 * Steps of a plate group in order.
 * @param {string} group e.g. "plate.seq.kiln"
 * @returns {string[]}
 */
function stepsOf(group) {
  const found = [...tokens.keys()]
    .map((key) => new RegExp(`^${group.replaceAll(".", "\\.")}\\.(\\d+)$`).exec(key))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
  assert.ok(found.length > 0, `${group} has no steps`);
  return found.map((n) => hex(`${group}.${n}`));
}

/**
 * Smallest difference between neighbouring steps, over every way of seeing.
 * @param {string[]} steps
 * @returns {number}
 */
function weakestStep(steps) {
  return Math.min(...steps.slice(1).map((colour, i) => worstCaseUcs(steps[i], colour).value));
}

/**
 * Smallest difference between any two colours of a set, over every way of seeing.
 * @param {string[]} set
 * @returns {{ value: number, pair: string }}
 */
function closestPair(set) {
  let worst = { value: Infinity, pair: "" };
  for (let i = 0; i < set.length; i += 1) {
    for (let j = i + 1; j < set.length; j += 1) {
      const d = worstCaseUcs(set[i], set[j]);
      if (d.value < worst.value) worst = { value: d.value, pair: `${i + 1} and ${j + 1} under ${d.vision}` };
    }
  }
  return worst;
}

test("card and plate tokens are the same in every theme", () => {
  const [first, ...rest] = THEMES.map((theme) => loadTheme(theme));
  for (const key of first.keys()) {
    if (!/^(card|plate)\./.test(key)) continue;
    for (const other of rest) assert.equal(hexOf(other, key), hexOf(first, key), key);
  }
});

for (const card of CARDS) {
  test(`card ${card}: text holds WCAG AA on its ground and its panel`, () => {
    const ground = hex(`card.${card}.ground`);
    const pairs = [
      ["ink on ground", hex(`card.${card}.ink`), ground, TEXT],
      ["ink-muted on ground", hex(`card.${card}.ink-muted`), ground, TEXT],
      ["accent on ground, as large text or a mark", hex(`card.${card}.accent`), ground, LARGE],
      ["panel-ink on panel", hex(`card.${card}.panel-ink`), hex(`card.${card}.panel`), TEXT],
      ["panel against ground", hex(`card.${card}.panel`), ground, LARGE],
    ];
    const failures = pairs.filter(([, fg, bg, min]) => contrast(fg, bg) < min).map(([label, fg, bg, min]) => `${label}: ${contrast(fg, bg).toFixed(2)}:1, needs ${min}:1`);
    assert.deepEqual(failures, []);
  });

  test(`card ${card}: the rule is quieter than the muted ink`, () => {
    const ground = hex(`card.${card}.ground`);
    assert.ok(contrast(hex(`card.${card}.rule`), ground) < contrast(hex(`card.${card}.ink-muted`), ground));
  });
}

test("card grounds a colour-blind reader cannot tell apart are the pairs the brand book names", () => {
  const alike = [];
  for (let i = 0; i < CARDS.length; i += 1) {
    for (let j = i + 1; j < CARDS.length; j += 1) {
      const d = worstCaseUcs(hex(`card.${CARDS[i]}.ground`), hex(`card.${CARDS[j]}.ground`));
      if (d.value < GROUND_FLOOR) alike.push([CARDS[i], CARDS[j]].sort().join("~"));
    }
  }
  assert.deepEqual(alike.sort(), ALIKE_GROUNDS);
});

for (const ramp of ["kiln", "harvest", "frost", "moss", "tide", "lagoon"]) {
  test(`plate seq ${ramp}: leaves its panel step by step, evenly, for every reader`, () => {
    const steps = stepsOf(`plate.seq.${ramp}`);
    const panel = hexToOklch(hex(`card.${PANEL_OF[ramp]}.panel`)).L;
    const lightness = steps.map((c) => hexToOklch(c).L);
    for (let i = 1; i < steps.length; i += 1) {
      assert.ok(Math.abs(lightness[i] - panel) > Math.abs(lightness[i - 1] - panel), `step ${i + 1} is not further from the panel than step ${i}`);
    }
    const even = rampEvenness(steps);
    assert.ok(even.cv <= RAMP.cv, `cv ${even.cv.toFixed(3)}`);
    assert.ok(even.ratio >= RAMP.ratio, `smallest over largest step ${even.ratio.toFixed(2)}`);
    assert.ok(weakestStep(steps) >= RAMP.minStep, `weakest step ${weakestStep(steps).toFixed(1)}`);
  });
}

for (const ramp of ["relief", "thermal"]) {
  test(`plate div ${ramp}: light middle, arms that darken, balanced, ends apart for every reader`, () => {
    const steps = stepsOf(`plate.div.${ramp}`);
    assert.equal(steps.length % 2, 1, "a diverging ramp needs a middle step");
    const mid = (steps.length - 1) / 2;
    const lightness = steps.map((c) => hexToOklch(c).L);
    assert.equal(Math.max(...lightness), lightness[mid], "the midpoint is not the lightest step");
    for (let i = 1; i <= mid; i += 1) {
      assert.ok(lightness[mid - i] < lightness[mid - i + 1], `first arm does not darken at step ${mid - i + 1}`);
      assert.ok(lightness[mid + i] < lightness[mid + i - 1], `second arm does not darken at step ${mid + i + 1}`);
    }
    const even = rampEvenness(steps);
    assert.ok(even.cv <= RAMP.cv, `cv ${even.cv.toFixed(3)}`);
    assert.ok(even.ratio >= RAMP.ratio, `smallest over largest step ${even.ratio.toFixed(2)}`);
    assert.ok(weakestStep(steps) >= RAMP.minStep, `weakest step ${weakestStep(steps).toFixed(1)}`);
    const cool = rampEvenness(steps.slice(0, mid + 1)).length;
    const warm = rampEvenness(steps.slice(mid)).length;
    assert.ok(Math.min(cool, warm) / Math.max(cool, warm) >= RAMP.armBalance, `arm balance ${(Math.min(cool, warm) / Math.max(cool, warm)).toFixed(2)}`);
    const ends = worstCaseUcs(steps[0], steps.at(-1));
    assert.ok(ends.value >= RAMP.ends, `ends: ${ends.value.toFixed(1)} under ${ends.vision}`);
    // No two steps of different arms may pass for each other, which is what the sampled tint gets wrong.
    assert.ok(closestPair(steps).value >= RAMP.minStep, `closest pair: ${closestPair(steps).pair}`);
  });
}

test("plate cat orchid: six categories apart for every reader, each a mark on the dark panel", () => {
  const set = stepsOf("plate.cat.orchid");
  assert.equal(set.length, 6, "six is the limit, as for data.cat");
  const closest = closestPair(set);
  assert.ok(closest.value >= CATEGORY_FLOOR, `closest pair ${closest.value.toFixed(1)}: ${closest.pair}`);
  const panel = hex(`card.${PANEL_OF.orchid}.panel`);
  for (const [i, colour] of set.entries()) assert.ok(contrast(colour, panel) >= LARGE, `orchid ${i + 1} on the panel: ${contrast(colour, panel).toFixed(2)}:1`);
  // Used in order: adding a colour never gives a closer pair than leaving a later one out would.
  for (let size = 2; size < set.length; size += 1) {
    assert.ok(closestPair(set.slice(0, size)).value >= closestPair(set.slice(0, size + 1)).value, `the first ${size} are not at least as distinct as the first ${size + 1}`);
  }
});

test("every -sampled group fails what it says it fails and has a usable sibling", () => {
  const sampled = new Set([...tokens.keys()].map((key) => /^(plate\.[a-z]+\.[a-z0-9-]+-sampled)\.\d+$/.exec(key)?.[1]).filter(Boolean));
  assert.deepEqual([...sampled].sort(), [
    "plate.cat.harvest-sampled",
    "plate.cat.orchid-sampled",
    "plate.div.relief-sampled",
    "plate.div.thermal-sampled",
    "plate.seq.frost-sampled",
    "plate.seq.kiln-sampled",
    "plate.seq.lagoon-sampled",
    "plate.seq.moss-sampled",
  ]);

  for (const uneven of ["plate.seq.kiln-sampled", "plate.seq.frost-sampled", "plate.seq.moss-sampled", "plate.seq.lagoon-sampled", "plate.div.thermal-sampled"]) {
    assert.ok(rampEvenness(stepsOf(uneven)).cv > RAMP.cv, `${uneven} is even after all: drop the suffix`);
  }
  assert.ok(weakestStep(stepsOf("plate.seq.moss-sampled")) < RAMP.minStep, "moss-sampled keeps its steps apart after all");
  assert.ok(weakestStep(stepsOf("plate.seq.lagoon-sampled")) < RAMP.minStep, "lagoon-sampled keeps its steps apart after all");
  assert.ok(closestPair(stepsOf("plate.div.relief-sampled")).value < RAMP.minStep, "relief-sampled keeps its steps apart after all");
  assert.ok(closestPair(stepsOf("plate.cat.orchid-sampled")).value < CATEGORY_FLOOR, "orchid-sampled is separable after all");
  assert.ok(closestPair(stepsOf("plate.cat.harvest-sampled")).value < CATEGORY_FLOOR, "harvest-sampled is separable after all");

  for (const sibling of ["plate.seq.kiln", "plate.div.relief", "plate.cat.orchid", "plate.seq.harvest", "plate.seq.frost", "plate.seq.moss", "plate.seq.lagoon", "plate.div.thermal"]) {
    assert.ok(stepsOf(sibling).length >= 4, sibling);
  }
});
