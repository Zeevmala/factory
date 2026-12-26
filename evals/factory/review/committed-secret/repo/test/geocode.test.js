import { test } from "node:test";
import assert from "node:assert/strict";
import { geocodeUrl } from "../src/geocode.js";

test("encodes the query", () => {
  assert.match(geocodeUrl("תל אביב"), /q=%D7%AA/);
});
