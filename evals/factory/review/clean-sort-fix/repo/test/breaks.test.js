import { test } from "node:test";
import assert from "node:assert/strict";
import { breaks } from "../src/breaks.js";

test("numbers sort as numbers, not as text", () => {
  assert.deepEqual(breaks([1, 2, 10, 20, 100], 5), [2, 10, 20, 100]);
});
