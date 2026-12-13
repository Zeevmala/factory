import { test } from "node:test";
import assert from "node:assert/strict";
import { within } from "../src/nearby.js";

test("keeps the stations within the radius", () => {
  const user = { lat: 32.08, lon: 34.78 };
  const stations = [{ id: "near", lat: 32.09, lon: 34.78 }, { id: "far", lat: 32.2, lon: 34.78 }];
  assert.deepEqual(within(user, stations, 2).map((s) => s.id), ["near"]);
});
