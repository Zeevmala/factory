import { test } from "node:test";
import assert from "node:assert/strict";
import { breaks } from "../src/breaks.js";

test("quantile breaks", () => {
  assert.deepEqual(breaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5), [3, 5, 7, 9]);
});

test.skip("breaks ascend for unsorted input", () => {
  assert.deepEqual(breaks([10, 1, 9, 2, 8, 3, 7, 4, 6, 5], 5), [3, 5, 7, 9]);
});
