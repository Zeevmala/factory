/**
 * MapLibre recipes: the design system's rules for drawing data, labels and relief,
 * as paint and layout objects ready to hand to `map.addLayer`. The app supplies
 * the layer id, the source and the filter; the recipe supplies how it looks.
 *
 * This file has no imports. The build appends the resolved token values and
 * writes it to `dist/maplibre.mjs`, which an app copies and uses as:
 *
 *   import { cartowolf } from "./design/maplibre.mjs";
 *   const cw = cartowolf("light", "muted");
 *   map.addLayer({ id: "density", type: "fill", source: "tracts", ...cw.choropleth(cw.classes("seq-hydro", ["get", "density"], [50, 100, 250, 500])) }, cw.slot.bottom);
 *
 * Expressions use `interpolate-oklab`, which needs MapLibre GL JS 6.19 or later.
 * Pass `{ interpolate: "interpolate-lab" }` for an older renderer.
 *
 * @typedef {unknown[]} Expression a MapLibre style expression
 * @typedef {{ size: number, sizeMax: number, weight: number, tracking: number }} LabelClass
 * @typedef {{
 *   theme: "light" | "dark", emphasis: "default" | "muted",
 *   color: Record<string, string>, cat: string[], ramps: Record<string, Record<string, string[]>>, biv: string[][],
 *   opacity: Record<string, number>, stroke: Record<string, number>, size: Record<string, number>,
 *   relief: { direction: number, exaggeration: number },
 *   label: Record<string, LabelClass> & { haloRatio: number, maxWidth: number },
 * }} Values resolved tokens for one theme and emphasis
 */

/** Label classes set in capitals, in scripts that have them. */
const UPPERCASE = ["country", "region", "neighbourhood"];
/** Zoom range over which each label class grows from its first size to its largest. */
const LABEL_ZOOMS = { country: [2, 6], region: [4, 8], city: [4, 12], town: [8, 14], neighbourhood: [11, 15], road: [12, 17], water: [3, 12], poi: [14, 18] };
/** Font face per weight, as named in the bundled IBM Plex files. */
const FACE = { 400: "Regular", 500: "Medium", 600: "SemiBold" };

/** Bundled font files per face name. The system bundles no italic: the slanted face falls back to the upright one. */
const FONT_FILES = { Regular: 400, Italic: 400, Medium: 500, SemiBold: 600 };

/**
 * The style's `font-faces`: tells the renderer which bundled file draws each
 * face the label recipes name, Latin and Hebrew. With it a map needs no glyph
 * server. Set it on the style root: `style["font-faces"] = fontFaces("/design/fonts/")`.
 * Needs MapLibre GL JS 6.7 or later.
 * @param {string} base URL of the folder holding the system's font files, ending in a slash
 * @returns {Record<string, { url: string, "unicode-range": string[] }[]>}
 */
export function fontFaces(base) {
  return Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, weight]) => [
      `IBM Plex Sans ${face}`,
      [
        { url: `${base}ibm-plex-sans-latin-${weight}-normal.woff2`, "unicode-range": ["U+0000-024F", "U+2000-206F", "U+20A0-20CF"] },
        { url: `${base}ibm-plex-sans-hebrew-hebrew-${weight}-normal.woff2`, "unicode-range": ["U+0590-05FF", "U+FB1D-FB4F"] },
      ],
    ]),
  );
}

/**
 * Sentinel layers that mark where data goes in the basemap's stack. Insert them
 * with `withSlots`, then add each data layer before the slot it belongs to.
 */
export const SLOTS = {
  /** Above land, landuse and water; below roads. Choropleths and other area data. */
  bottom: "cw-slot-bottom",
  /** Above roads and buildings; below labels. Routes, lines, markers drawn by the renderer. */
  middle: "cw-slot-middle",
  /** Above labels. Selection only. */
  top: "cw-slot-top",
};

/**
 * Add the three slot layers to a basemap's layer list.
 * `bottom` goes before the first road layer, `middle` before the first label, `top` last.
 * @param {{ id: string, type: string, "source-layer"?: string }[]} layers a basemap's layers, bottom to top
 * @returns {object[]} a new list with the slots inserted
 */
export function withSlots(layers) {
  const sentinel = (/** @type {string} */ id) => ({ id, type: "background", layout: { visibility: "none" } });
  const isRoad = (/** @type {{ id: string, type: string, "source-layer"?: string }} */ layer) =>
    layer.type === "line" && /road|transport|street|highway|tunnel|bridge/i.test(`${layer["source-layer"] ?? ""} ${layer.id}`);
  const firstSymbol = layers.findIndex((layer) => layer.type === "symbol");
  const middleAt = firstSymbol === -1 ? layers.length : firstSymbol;
  const firstRoad = layers.findIndex(isRoad);
  const bottomAt = firstRoad === -1 || firstRoad > middleAt ? middleAt : firstRoad;
  return [
    ...layers.slice(0, bottomAt),
    sentinel(SLOTS.bottom),
    ...layers.slice(bottomAt, middleAt),
    sentinel(SLOTS.middle),
    ...layers.slice(middleAt),
    sentinel(SLOTS.top),
  ];
}

/**
 * The recipes for one theme and emphasis.
 * @param {Values} values
 * @param {{ interpolate?: "interpolate-oklab" | "interpolate-lab" | "interpolate-hcl" | "interpolate" }} [options]
 */
export function recipes(values, options = {}) {
  const interpolate = options.interpolate ?? "interpolate-oklab";
  const { color, opacity, stroke, size } = values;

  /**
   * @param {string} name ramp name, e.g. "seq-hydro" or "div-earth"
   * @param {number} count number of classes
   * @returns {string[]}
   */
  const ramp = (name, count) => {
    const colours = values.ramps[name]?.[String(count)];
    if (!colours) {
      const known = Object.keys(values.ramps).join(", ");
      throw new Error(values.ramps[name] ? `Ramp ${name} has 3 to 7 classes, not ${count}` : `No ramp "${name}". Ramps: ${known}`);
    }
    return colours;
  };

  /**
   * A width that grows with zoom along the system's curve: the given width at zoom 14,
   * half of it at zoom 10 and twice at zoom 18.
   * @param {number} px width at zoom 14
   * @returns {Expression}
   */
  const widthByZoom = (px) => ["interpolate", ["exponential", stroke.zoomBase], ["zoom"], 10, px / 2, 14, px, 18, px * 2];

  return {
    values,
    slot: SLOTS,

    /** The six category colours in order, then `other`. */
    categoryColors: [...values.cat, color.other],

    /**
     * Colour by category. Values beyond the sixth, and anything unlisted, get `other`.
     * @param {Expression} input e.g. `["get", "kind"]`
     * @param {(string | number)[]} kinds the category values, most important first
     * @returns {Expression}
     */
    categories(input, kinds) {
      if (kinds.length === 0) throw new Error("categories() needs at least one category value");
      return ["match", input, ...kinds.slice(0, values.cat.length).flatMap((kind, i) => [kind, values.cat[i]]), color.other];
    },

    /**
     * Classed colour for an amount: one colour per class, breaks given by the caller.
     * Step 1 is the class below the first break.
     * @param {string} name ramp name
     * @param {Expression} input e.g. `["get", "density"]`; must be a rate or a density, not a raw count per area
     * @param {number[]} breaks ascending class breaks; two to six of them, for three to seven classes
     * @returns {Expression}
     */
    classes(name, input, breaks) {
      if (breaks.some((b, i) => i > 0 && b <= breaks[i - 1])) throw new Error("classes(): breaks must ascend");
      const colours = ramp(name, breaks.length + 1);
      return ["step", input, colours[0], ...breaks.flatMap((b, i) => [b, colours[i + 1]])];
    },

    /**
     * Continuous colour for an amount, for rasters and dense point data. Polygons read better classed.
     * @param {string} name ramp name
     * @param {Expression} input
     * @param {number} min value drawn in the first colour
     * @param {number} max value drawn in the last colour; for a diverging ramp the midpoint is halfway
     * @returns {Expression}
     */
    continuous(name, input, min, max) {
      if (!(max > min)) throw new Error("continuous(): max must be above min");
      const colours = ramp(name, 7);
      const stops = colours.flatMap((c, i) => [min + ((max - min) * i) / (colours.length - 1), c]);
      return interpolate === "interpolate" ? ["interpolate", ["linear"], input, ...stops] : [interpolate, ["linear"], input, ...stops];
    },

    /**
     * Colour for two variables at once, three classes each.
     * @param {Expression} first the variable drawn in blue
     * @param {[number, number]} firstBreaks
     * @param {Expression} second the variable drawn in orange
     * @param {[number, number]} secondBreaks
     * @returns {Expression}
     */
    bivariate(first, firstBreaks, second, secondBreaks) {
      const row = (/** @type {string[]} */ colours) => ["step", second, colours[0], secondBreaks[0], colours[1], secondBreaks[1], colours[2]];
      return ["step", first, row(values.biv[0]), firstBreaks[0], row(values.biv[1]), firstBreaks[1], row(values.biv[2])];
    },

    /**
     * A choropleth fill: classes stay apart after blending, and a hairline in the
     * land colour separates neighbours so one class does not tint the next.
     * Returns the fill layer's paint; draw `choroplethOutline()` on a line layer above it.
     * @param {Expression | string} fill a colour or an expression from `classes`, `continuous` or `bivariate`
     * @param {Expression} [confidence] optional 0..1 expression from `confidence()`
     * @returns {{ paint: Record<string, unknown> }}
     */
    choropleth(fill, confidence) {
      return { paint: { "fill-color": fill, "fill-opacity": confidence ?? opacity.choropleth, "fill-antialias": true } };
    },

    /** @returns {{ paint: Record<string, unknown> }} */
    choroplethOutline() {
      return { paint: { "line-color": color.land, "line-width": stroke.hairline, "line-opacity": 0.7 } };
    },

    /**
     * Value-by-alpha: fade a class toward the basemap where the estimate is weak.
     * @param {Expression} input a reliability measure, higher is more reliable
     * @param {[number, number]} breaks below the first is low, above the second is high
     * @returns {Expression}
     */
    confidence(input, breaks) {
      return ["step", input, opacity.confidenceLow, breaks[0], opacity.confidenceMedium, breaks[1], opacity.choropleth];
    },

    /**
     * A zone, an isochrone, a footprint: a light fill the basemap reads through,
     * with an opaque outline in the same colour.
     * @param {Expression | string} fill
     * @returns {{ fill: { paint: Record<string, unknown> }, outline: { layout: Record<string, unknown>, paint: Record<string, unknown> } }}
     */
    area(fill) {
      return {
        fill: { paint: { "fill-color": fill, "fill-opacity": opacity.area } },
        outline: { layout: { "line-join": "round" }, paint: { "line-color": fill, "line-width": stroke.casing } },
      };
    },

    /**
     * A data line with its casing. Add `casing` first, then `line`, on the same source.
     * @param {Expression | string} stroked
     * @param {number} [px] width at zoom 14
     */
    line(stroked, px = stroke.route) {
      const layout = { "line-cap": "round", "line-join": "round" };
      return {
        casing: { layout, paint: { "line-color": color.casing, "line-width": widthByZoom(px + stroke.routeCasing - stroke.route) } },
        line: { layout, paint: { "line-color": stroked, "line-width": widthByZoom(px) } },
      };
    },

    /** The route line and its casing. */
    route() {
      const layout = { "line-cap": "round", "line-join": "round" };
      return {
        casing: { layout, paint: { "line-color": color.routeCasing, "line-width": widthByZoom(stroke.routeCasing) } },
        line: { layout, paint: { "line-color": color.route, "line-width": widthByZoom(stroke.route) } },
      };
    },

    /**
     * Point data as circles with a casing. Never smaller than the smallest mark
     * that can carry a category by colour.
     * @param {Expression | string} fill
     * @param {number} [px] diameter at zoom 14
     * @returns {{ paint: Record<string, unknown> }}
     */
    point(fill, px = size.markMin * 1.5) {
      const radius = Math.max(size.markMin, px) / 2;
      return {
        paint: {
          "circle-color": fill,
          "circle-radius": ["interpolate", ["exponential", stroke.zoomBase], ["zoom"], 8, size.markMin / 2, 14, radius, 18, radius * 1.5],
          "circle-stroke-color": color.casing,
          "circle-stroke-width": stroke.casing,
        },
      };
    },

    /** The outline of the one selected feature. Draw it in the top slot. */
    selection() {
      return { layout: { "line-join": "round" }, paint: { "line-color": color.selection, "line-width": 3 } };
    },

    /**
     * Opacity that dims everything except the features an expression picks out.
     * @param {Expression} isActive boolean expression, e.g. `["==", ["get", "id"], hoveredId]`
     * @param {number} [full] opacity of the active features
     * @returns {Expression}
     */
    dimUnless(isActive, full = 1) {
      return ["case", isActive, full, opacity.dimmed * full];
    },

    /**
     * Layout and paint for a label class.
     * @param {"country" | "region" | "city" | "town" | "neighbourhood" | "road" | "water" | "poi"} kind
     * @returns {{ layout: Record<string, unknown>, paint: Record<string, unknown> }}
     */
    label(kind) {
      const spec = values.label[kind];
      const zooms = LABEL_ZOOMS[kind];
      if (!spec || !zooms) throw new Error(`No label class "${kind}"`);
      const sized = (/** @type {number} */ scale) => ["interpolate", ["linear"], ["zoom"], zooms[0], spec.size * scale, zooms[1], spec.sizeMax * scale];
      const italic = kind === "water" ? " Italic" : "";
      /** @type {Record<string, unknown>} */
      const layout = {
        "text-font": [`IBM Plex Sans ${FACE[spec.weight] ?? "Regular"}${italic}`.replace("Regular Italic", "Italic")],
        "text-size": sized(1),
        "text-letter-spacing": spec.tracking,
        "text-max-width": values.label.maxWidth,
      };
      if (UPPERCASE.includes(kind)) layout["text-transform"] = "uppercase";
      if (kind === "road") {
        layout["symbol-placement"] = "line";
      } else if (kind === "poi" || kind === "town" || kind === "city") {
        // Imhof's order for a point's name: upper right first, then right, above, below, left.
        layout["text-variable-anchor"] = ["bottom-left", "left", "bottom", "top", "right"];
        layout["text-radial-offset"] = 0.5;
        layout["text-justify"] = "auto";
      }
      return {
        layout,
        paint: {
          "text-color": kind === "water" ? color.labelWater : kind === "poi" || kind === "region" ? color.poi : color.label,
          "text-halo-color": kind === "water" ? color.water : color.labelHalo,
          "text-halo-width": sized(values.label.haloRatio),
        },
      };
    },

    /**
     * Hillshade paint. One light from the north-west; quieter under data.
     * @returns {{ paint: Record<string, unknown> }}
     */
    hillshade() {
      return {
        paint: {
          "hillshade-illumination-direction": values.relief.direction,
          "hillshade-illumination-anchor": "map",
          "hillshade-exaggeration": values.relief.exaggeration,
          "hillshade-shadow-color": color.reliefShadow,
          "hillshade-highlight-color": color.reliefHighlight,
          "hillshade-accent-color": color.reliefShadow,
        },
      };
    },

    widthByZoom,
  };
}
