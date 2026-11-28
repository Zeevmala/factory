/**
 * The measured checks: every gate in the lab's thresholds holds for the current
 * tokens, the colour maths behind them matches its references, and the gate that
 * judges a candidate decides as it says it does.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DEFICIENCIES, VISIONS, deltaEUcs, hexToLab, hexToSrgb, hexToUcs, lightnessContrast, noticeability, noticeableDifference,
  rampEvenness, sampleRamp, seenAs, simulate, worstCaseUcs,
} from "../lib/color.mjs";
import { DESIGN_ROOT } from "../lib/tokens.mjs";
import { judge } from "../lab/harness/gate.mjs";
import { gateFailures, loadThresholds, ruleFor, score } from "../lab/harness/scorecard.mjs";

const reference = JSON.parse(fs.readFileSync(path.join(DESIGN_ROOT, "test/fixtures/color-reference.json"), "utf8"));
const thresholds = loadThresholds();

test("every gate in lab/harness/thresholds.json holds for the current tokens", () => {
  assert.deepEqual(gateFailures(score(), thresholds), []);
});

test("every threshold names a metric the scorecard or the renderer produces", () => {
  const ids = Object.keys(score());
  const unused = Object.keys(thresholds.metrics).filter((prefix) => !prefix.startsWith("render.") && !ids.some((id) => id === prefix || id.startsWith(`${prefix}.`)));
  assert.deepEqual(unused, []);
  for (const [prefix, rule] of Object.entries(thresholds.metrics)) {
    assert.ok(rule.better === "higher" || rule.better === "lower", `${prefix}: better must be higher or lower`);
    assert.ok(typeof rule.why === "string" && rule.why.length > 20, `${prefix}: say why`);
    if (rule.gate !== undefined && rule.target !== undefined) {
      assert.ok(rule.better === "higher" ? rule.target >= rule.gate : rule.target <= rule.gate, `${prefix}: the target is on the wrong side of the gate`);
    }
  }
});

test("the longest matching prefix decides a metric's rule", () => {
  assert.equal(ruleFor(thresholds, "basemap.fill-band.dark.muted").gate, 0.23);
  assert.equal(ruleFor(thresholds, "basemap.fill-band.light.default"), null);
  assert.equal(ruleFor(thresholds, "cat.min-ucs.light").target, 20);
});

test("CAM02-UCS and CIELAB match colorspacious", () => {
  for (const [hex, [J, a, b]] of Object.entries(reference.ucs)) {
    const mine = hexToUcs(hex);
    assert.ok(Math.max(Math.abs(mine.J - J), Math.abs(mine.a - a), Math.abs(mine.b - b)) < 0.05, `${hex}: ${JSON.stringify(mine)} vs ${[J, a, b]}`);
  }
  for (const [hex, [L, a, b]] of Object.entries(reference.lab)) {
    const mine = hexToLab(hex);
    assert.ok(Math.max(Math.abs(mine.L - L), Math.abs(mine.a - a), Math.abs(mine.b - b)) < 0.05, `${hex}: ${JSON.stringify(mine)} vs ${[L, a, b]}`);
  }
});

test("simulation at half severity matches colorspacious within one step per channel", () => {
  for (const deficiency of DEFICIENCIES) {
    for (const [hex, expected] of Object.entries(reference.cvd50[deficiency])) {
      const mine = hexToSrgb(simulate(hex, deficiency, 0.5));
      const theirs = hexToSrgb(expected);
      assert.ok(Math.max(...mine.map((v, i) => Math.abs(v - theirs[i]))) <= 1.5 / 255, `${hex} ${deficiency}: ${simulate(hex, deficiency, 0.5)} vs ${expected}`);
    }
  }
  assert.equal(seenAs("#3a7ca5", "normal"), "#3a7ca5");
  assert.equal(seenAs("#3a7ca5", "deutan-50"), simulate("#3a7ca5", "deutan", 0.5));
  assert.equal(VISIONS.length, 7);
});

test("lightness contrast matches apca-w3, sign included", () => {
  for (const [text, ground, expected] of reference.lightnessContrast) {
    assert.ok(Math.abs(lightnessContrast(text, ground) - expected) < 0.05, `${text} on ${ground}: ${lightnessContrast(text, ground)} vs ${expected}`);
  }
});

test("noticeable difference grows as marks shrink, fastest on the blue-yellow axis", () => {
  const small = noticeableDifference(6);
  const large = noticeableDifference(47);
  assert.ok(Math.abs(small.L - 10.9) < 0.1 && Math.abs(small.b - 27.8) < 0.1, JSON.stringify(small));
  assert.ok(Math.abs(large.L - 5.8) < 0.1 && Math.abs(large.b - 8.2) < 0.1, JSON.stringify(large));
  assert.ok(small.b / large.b > small.L / large.L);
  assert.ok(noticeability("#0000ff", "#ffff00", 8) > noticeability("#0000ff", "#0000f0", 8));
});

test("an evenly spaced ramp measures as even, and the worst case is never above normal vision", () => {
  const grey = sampleRamp(["#ffffff", "#000000"], 7);
  assert.equal(grey.length, 7);
  assert.deepEqual([grey[0], grey[6]], ["#ffffff", "#000000"]);
  assert.ok(rampEvenness(["#e0f1ff", "#aad9fe", "#6eb9f1", "#3497db", "#0575b3", "#005584", "#073654"]).ratio > 0.95);
  assert.ok(rampEvenness(["#ffffff", "#fefefe", "#000000"]).ratio < 0.05);
  assert.ok(worstCaseUcs("#e03131", "#2f9e44").value <= deltaEUcs("#e03131", "#2f9e44"));
});

test("the gate keeps an improvement, discards a regression, a no-op and a missed gate", () => {
  const rules = { epsilon: { relative: 0.01, absolute: 0.005 }, metrics: { "a": { better: "higher", gate: 10, target: 20, why: "test metric a, higher is better" }, "b": { better: "lower", gate: 1, target: 0.5, why: "test metric b, lower is better" } } };
  const base = { "a.x": 12, "b.x": 0.8 };
  assert.equal(judge(base, { "a.x": 14, "b.x": 0.8 }, rules).verdict, "keep");
  assert.equal(judge(base, { "a.x": 14, "b.x": 0.9 }, rules).verdict, "discard", "a gain bought with a loss elsewhere");
  assert.equal(judge(base, { "a.x": 12, "b.x": 0.8 }, rules).verdict, "discard", "nothing moved");
  assert.equal(judge(base, { "a.x": 12.05, "b.x": 0.8 }, rules).verdict, "discard", "a gain inside epsilon");
  assert.equal(judge(base, { "a.x": 9, "b.x": 0.3 }, rules).verdict, "discard", "a gate missed");
  assert.equal(judge(base, { "b.x": 0.6 }, rules).verdict, "discard", "a judged metric removed");
  // Past its target a metric is free to move: more of enough is not worth a review, less of plenty is not a loss.
  const plenty = { "a.x": 30, "b.x": 0.8 };
  assert.equal(judge(plenty, { "a.x": 25, "b.x": 0.6 }, rules).verdict, "keep");
  assert.equal(judge(plenty, { "a.x": 35, "b.x": 0.8 }, rules).verdict, "discard", "only a metric already past target moved");
  // The size and opacities the measures are taken at are not a candidate's to move.
  const sized = { "a.x": 12, "b.x": 0.8, "param.size.mark-min": 8 };
  assert.equal(judge(sized, { "a.x": 14, "b.x": 0.8, "param.size.mark-min": 8 }, rules).verdict, "keep");
  assert.equal(judge(sized, { "a.x": 14, "b.x": 0.8, "param.size.mark-min": 40 }, rules).verdict, "discard", "a measurement parameter moved");
  assert.equal(judge(sized, { "a.x": 14, "b.x": 0.8 }, rules).verdict, "discard", "a measurement parameter removed");
  // A base that already misses a gate may be improved, and may not be made worse.
  const broken = { "a.x": 8, "b.x": 0.8 };
  assert.equal(judge(broken, { "a.x": 9, "b.x": 0.8 }, rules).verdict, "keep");
  assert.equal(judge(broken, { "a.x": 7, "b.x": 0.4 }, rules).verdict, "discard");
});
