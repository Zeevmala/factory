/**
 * The MapLibre recipes and the map typography tokens they draw from.
 * Whether a renderer accepts and draws what the recipes produce is checked by
 * the lab's rendered harness (lab/harness/render.mjs), which needs a browser.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { EMPHASES, LABEL_CLASSES, toMapLibreValues } from "../lib/adapters.mjs";
import { contrast } from "../lib/color.mjs";
import fs from "node:fs";
import path from "node:path";
import { SLOTS, fontFaces, recipes, withSlots } from "../lib/maplibre.mjs";
import { DESIGN_ROOT } from "../lib/tokens.mjs";
import { THEMES, loadTheme } from "../lib/tokens.mjs";
import { VALUES, cartowolf } from "../dist/maplibre.mjs";

for (const theme of THEMES) {
  const tokens = loadTheme(theme);
  for (const emphasis of EMPHASES) {
    const values = toMapLibreValues(tokens, theme, emphasis);
    const cw = recipes(values);

    test(`${theme}/${emphasis}: every ramp is offered at three to seven classes, ends kept`, () => {
      assert.ok(Object.keys(values.ramps).length >= 4);
      for (const [name, byCount] of Object.entries(values.ramps)) {
        for (const count of [3, 4, 5, 6, 7]) {
          assert.equal(byCount[count].length, count, `${name} at ${count}`);
          assert.equal(byCount[count][0], byCount[7][0], `${name} at ${count}: first colour`);
          assert.equal(byCount[count].at(-1), byCount[7].at(-1), `${name} at ${count}: last colour`);
        }
      }
    });

    test(`${theme}/${emphasis}: label classes are legible sizes with a halo the renderer can draw`, () => {
      for (const kind of LABEL_CLASSES) {
        const spec = values.label[kind];
        assert.ok(spec.size >= 10, `${kind}: ${spec.size}px is below the 10px floor`);
        assert.ok(spec.sizeMax >= spec.size, `${kind}: shrinks as you zoom in`);
        assert.ok([400, 500, 600].includes(spec.weight), `${kind}: weight ${spec.weight} is not a bundled face`);
        const label = cw.label(/** @type {any} */ (kind));
        const size = /** @type {number[]} */ (label.layout["text-size"]);
        const halo = /** @type {number[]} */ (label.paint["text-halo-width"]);
        assert.ok(halo[4] <= size[4] / 4 && halo[6] <= size[6] / 4, `${kind}: halo wider than a quarter of the text`);
        assert.ok(halo[4] >= 1, `${kind}: halo thinner than a pixel`);
        assert.ok(contrast(/** @type {string} */ (label.paint["text-color"]), /** @type {string} */ (label.paint["text-halo-color"])) >= 3, `${kind}: text against its own halo`);
      }
      assert.ok(values.label.city.sizeMax > values.label.town.sizeMax && values.label.town.sizeMax > values.label.poi.sizeMax, "rank is not carried by size");
      assert.equal(cw.label("country").layout["text-transform"], "uppercase");
      assert.equal(cw.label("city").layout["text-transform"], undefined);
      assert.equal(cw.label("road").layout["symbol-placement"], "line");
      assert.deepEqual(/** @type {string[]} */ (cw.label("town").layout["text-variable-anchor"]).slice(0, 2), ["bottom-left", "left"], "a point's name goes upper right first");
    });
  }
}

const cw = cartowolf("light", "muted");

test("categories: six colours in order, everything else is other", () => {
  const expression = cw.categories(["get", "kind"], ["a", "b", "c", "d", "e", "f", "g", "h"]);
  assert.equal(expression[0], "match");
  assert.equal(expression.length, 2 + 6 * 2 + 1, "a seventh category got its own colour");
  assert.equal(expression.at(-1), cw.values.color.other);
  assert.equal(expression[3], cw.values.cat[0]);
  assert.throws(() => cw.categories(["get", "kind"], []));
});

test("classes: one colour per class, breaks ascending, three to seven classes", () => {
  const expression = cw.classes("seq-hydro", ["get", "v"], [10, 20, 30, 40]);
  assert.deepEqual(expression.slice(0, 2), ["step", ["get", "v"]]);
  assert.equal(expression.filter((part) => typeof part === "string" && part.startsWith("#")).length, 5);
  assert.throws(() => cw.classes("seq-hydro", ["get", "v"], [20, 10]), /ascend/);
  assert.throws(() => cw.classes("seq-hydro", ["get", "v"], [1]), /3 to 7/);
  assert.throws(() => cw.classes("seq-hydro", ["get", "v"], [1, 2, 3, 4, 5, 6, 7]), /3 to 7/);
  assert.throws(() => cw.classes("seq-rainbow", ["get", "v"], [1, 2]), /No ramp/);
});

test("continuous: seven evenly placed stops, interpolated in OKLab unless told otherwise", () => {
  const expression = cw.continuous("div-earth", ["get", "v"], -3, 3);
  assert.equal(expression[0], "interpolate-oklab");
  assert.deepEqual(expression.filter((part) => typeof part === "number"), [-3, -2, -1, 0, 1, 2, 3]);
  assert.equal(cartowolf("light", "muted", { interpolate: "interpolate-lab" }).continuous("seq-hydro", ["get", "v"], 0, 1)[0], "interpolate-lab");
  assert.throws(() => cw.continuous("seq-hydro", ["get", "v"], 5, 5));
});

test("choropleth fills at the choropleth opacity; zones at the lighter area opacity with an opaque outline", () => {
  assert.equal(cw.choropleth("#000000").paint["fill-opacity"], cw.values.opacity.choropleth);
  assert.ok(cw.values.opacity.choropleth > cw.values.opacity.area);
  const zone = cw.area("#123456");
  assert.equal(zone.fill.paint["fill-opacity"], cw.values.opacity.area);
  assert.equal(zone.outline.paint["line-color"], "#123456");
  assert.equal(zone.outline.paint["line-opacity"], undefined);
  const faded = cw.confidence(["get", "n"], [30, 100]);
  assert.deepEqual([faded[2], faded[4], faded[6]], [cw.values.opacity.confidenceLow, cw.values.opacity.confidenceMedium, cw.values.opacity.choropleth]);
});

test("points never go below the smallest mark that carries a category", () => {
  const radius = /** @type {number[]} */ (cw.point("#000000", 2).paint["circle-radius"]);
  assert.ok(Math.min(radius[4], radius[6], radius[8]) >= cw.values.size.markMin / 2);
  assert.equal(cw.point("#000000").paint["circle-stroke-color"], cw.values.color.casing);
});

test("bivariate: nine cells, the first variable picks the row", () => {
  const expression = JSON.stringify(cw.bivariate(["get", "a"], [1, 2], ["get", "b"], [1, 2]));
  for (const cell of cw.values.biv.flat()) assert.ok(expression.includes(cell), `${cell} is missing`);
});

test("slots: area data under the roads, lines under the labels, selection on top", () => {
  const layers = [
    { id: "earth", type: "fill" }, { id: "water", type: "fill" }, { id: "roads_minor", type: "line", "source-layer": "roads" },
    { id: "buildings", type: "fill" }, { id: "places", type: "symbol" }, { id: "pois", type: "symbol" },
  ];
  assert.deepEqual(withSlots(layers).map((layer) => layer.id), ["earth", "water", SLOTS.bottom, "roads_minor", "buildings", SLOTS.middle, "places", "pois", SLOTS.top]);
  assert.deepEqual(withSlots([{ id: "bg", type: "background" }]).map((layer) => layer.id), ["bg", SLOTS.bottom, SLOTS.middle, SLOTS.top]);
  assert.equal(layers.length, 6, "the input list was changed");
});

test("the generated module carries every theme and emphasis, and refuses an unknown one", () => {
  assert.deepEqual(Object.keys(VALUES).sort(), ["dark-default", "dark-muted", "light-default", "light-muted"]);
  assert.equal(cartowolf("dark", "muted").values.relief.exaggeration < cartowolf("dark", "default").values.relief.exaggeration, true);
  assert.throws(() => cartowolf(/** @type {any} */ ("sepia"), "muted"), /No Cartowolf flavor/);
  // On the dark map a sequential ramp starts dark, at the ground.
  assert.equal(cartowolf("dark", "muted").values.ramps["seq-hydro"]["7"][0], cartowolf("light", "muted").values.ramps["seq-hydro"]["7"][6]);
});

test("font faces: every face a label recipe names has a bundled Latin and Hebrew file", () => {
  const faces = fontFaces("/fonts/");
  const cw = cartowolf("light", "default");
  for (const kind of LABEL_CLASSES) {
    const [face] = /** @type {string[]} */ (cw.label(/** @type {any} */ (kind)).layout["text-font"]);
    assert.ok(faces[face], `${kind} asks for "${face}", which fontFaces() does not provide`);
  }
  for (const [face, files] of Object.entries(faces)) {
    assert.equal(files.length, 2, face);
    for (const file of files) {
      assert.ok(fs.existsSync(path.join(DESIGN_ROOT, "system/project/fonts", file.url.slice("/fonts/".length))), `${face}: ${file.url} is not bundled`);
      assert.ok(file["unicode-range"].length > 0);
    }
  }
});

