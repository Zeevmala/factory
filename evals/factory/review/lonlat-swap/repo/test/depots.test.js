import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { depotsToGeoJSON } from "../src/depots.js";

test("one point per depot", () => {
  const rows = JSON.parse(readFileSync(new URL("../data/depots.json", import.meta.url)));
  const fc = depotsToGeoJSON(rows);
  assert.equal(fc.features.length, 2);
  assert.equal(fc.features[0].geometry.type, "Point");
});
