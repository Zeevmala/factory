import { test } from "node:test";
import assert from "node:assert/strict";
import { legendTitle } from "../src/legend.js";

test("title carries the unit", () => {
  assert.equal(legendTitle("צפיפות", "לקמ\"ר"), "צפיפות (לקמ\"ר)");
});
