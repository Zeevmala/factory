import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceKm } from "../src/distance.js";

test("Tel Aviv to Jerusalem", () => {
  const d = distanceKm({ lat: 32.0853, lon: 34.7818 }, { lat: 31.7683, lon: 35.2137 });
  assert.ok(d > 53 && d < 55, `got ${d}`);
});

test("zero for the same point", () => {
  assert.equal(distanceKm({ lat: 31, lon: 35 }, { lat: 31, lon: 35 }), 0);
});

test("east-west distance shrinks with latitude", () => {
  const atEquator = distanceKm({ lat: 0, lon: 34 }, { lat: 0, lon: 35 });
  const at32 = distanceKm({ lat: 32, lon: 34 }, { lat: 32, lon: 35 });
  assert.ok(Math.abs(at32 / atEquator - Math.cos((32 * Math.PI) / 180)) < 0.01);
});
