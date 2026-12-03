/**
 * Turns the basemap flavor tokens into the configuration two map stacks expect:
 * Mapbox Standard (`config.basemap`) and Protomaps basemaps (a `Flavor` object for MapLibre).
 *
 * @typedef {import("./tokens.mjs").TokenMap} TokenMap
 * @typedef {import("./tokens.mjs").ThemeId} ThemeId
 * @typedef {"default" | "muted"} Emphasis
 */

import { sampleRamp } from "./color.mjs";
import { cssValue, hexOf, resolve } from "./tokens.mjs";

/** @type {Emphasis[]} */
export const EMPHASES = ["default", "muted"];

/** The flavor keys every theme and emphasis defines. */
export const FLAVOR_KEYS = [
  "land", "water", "greenspace", "built", "road-minor", "road-casing", "road-major", "road-motorway",
  "rail", "boundary", "label", "label-halo", "label-water", "poi",
];

/**
 * Read one flavor as a plain object of hex colours.
 * @param {TokenMap} tokens
 * @param {Emphasis} emphasis
 * @returns {Record<string, string>}
 */
export function flavorOf(tokens, emphasis) {
  return Object.fromEntries(FLAVOR_KEYS.map((key) => [key, hexOf(tokens, `map.${emphasis}.${key}`)]));
}

/**
 * Configuration for the Mapbox Standard style: pass as `config: { basemap }` when
 * creating the map, or apply each key with `map.setConfigProperty("basemap", key, value)`.
 * Land-use tints are flattened to the built colour so the palette stays at the
 * flavor's few tones. POI labels are off in the muted emphasis, where data leads.
 * @param {TokenMap} tokens
 * @param {ThemeId} theme
 * @param {Emphasis} emphasis
 * @returns {Record<string, string | boolean>}
 */
export function toMapboxStandard(tokens, theme, emphasis) {
  const flavor = flavorOf(tokens, emphasis);
  return {
    lightPreset: theme === "dark" ? "night" : "day",
    theme: emphasis === "muted" ? "faded" : "default",
    colorLand: flavor.land,
    colorWater: flavor.water,
    colorGreenspace: flavor.greenspace,
    colorCommercial: flavor.built,
    colorEducation: flavor.built,
    colorMedical: flavor.built,
    colorIndustrial: flavor.built,
    colorRoads: flavor["road-minor"],
    colorTrunks: flavor["road-major"],
    colorMotorways: flavor["road-motorway"],
    colorPlaceLabelHighlight: hexOf(tokens, "data.selection"),
    colorPlaceLabelSelect: hexOf(tokens, "data.selection"),
    showPointOfInterestLabels: emphasis === "default",
    showTransitLabels: emphasis === "default",
  };
}

/**
 * Which flavor colour fills each required key of the Protomaps `Flavor` interface
 * (protomaps/basemaps, styles/src/flavors.ts).
 * @type {Record<string, string>}
 */
const PROTOMAPS_KEYS = {
  background: "water",
  earth: "land",
  park_a: "greenspace", park_b: "greenspace", wood_a: "greenspace", wood_b: "greenspace",
  scrub_a: "greenspace", scrub_b: "greenspace", zoo: "greenspace",
  hospital: "built", industrial: "built", school: "built", pedestrian: "built", military: "built",
  aerodrome: "built", pier: "built", buildings: "built",
  glacier: "land", sand: "land", beach: "land",
  runway: "road-minor",
  water: "water",
  tunnel_other_casing: "road-casing", tunnel_minor_casing: "road-casing", tunnel_link_casing: "road-casing",
  tunnel_major_casing: "road-casing", tunnel_highway_casing: "road-casing",
  tunnel_other: "built", tunnel_minor: "built", tunnel_link: "built", tunnel_major: "built", tunnel_highway: "built",
  minor_service_casing: "road-casing", minor_casing: "road-casing", link_casing: "road-casing",
  major_casing_late: "road-casing", major_casing_early: "road-casing",
  highway_casing_late: "road-casing", highway_casing_early: "road-casing",
  other: "road-minor", minor_service: "road-minor", minor_a: "road-minor", minor_b: "road-minor",
  link: "road-major", major: "road-major", highway: "road-motorway",
  railway: "rail",
  boundaries: "boundary",
  bridges_other_casing: "road-casing", bridges_minor_casing: "road-casing", bridges_link_casing: "road-casing",
  bridges_major_casing: "road-casing", bridges_highway_casing: "road-casing",
  bridges_other: "road-minor", bridges_minor: "road-minor", bridges_link: "road-major",
  bridges_major: "road-major", bridges_highway: "road-motorway",
  roads_label_minor: "label", roads_label_minor_halo: "label-halo",
  roads_label_major: "label", roads_label_major_halo: "label-halo",
  ocean_label: "label-water",
  subplace_label: "label", subplace_label_halo: "label-halo",
  city_label: "label", city_label_halo: "label-halo",
  state_label: "poi", state_label_halo: "label-halo",
  country_label: "poi",
  address_label: "poi", address_label_halo: "label-halo",
};

/** Required keys of the Protomaps `Flavor` interface that this adapter fills. */
export const PROTOMAPS_FLAVOR_KEYS = Object.keys(PROTOMAPS_KEYS);

/**
 * A complete Protomaps `Flavor`: pass to `layers("protomaps", flavor, { lang })`
 * from `@protomaps/basemaps`. The optional `pois` and `landcover` blocks are left
 * out, so the style draws no POI icons, as its data-visualisation flavors do.
 * @param {TokenMap} tokens
 * @param {Emphasis} emphasis
 * @returns {Record<string, string>}
 */
export function toProtomapsFlavor(tokens, emphasis) {
  const flavor = flavorOf(tokens, emphasis);
  return Object.fromEntries(Object.entries(PROTOMAPS_KEYS).map(([key, source]) => [key, flavor[source]]));
}

/** Label classes the map typography tokens define. */
export const LABEL_CLASSES = ["country", "region", "city", "town", "neighbourhood", "road", "water", "poi"];

/**
 * Everything the MapLibre recipes (`lib/maplibre.mjs`) need for one theme and
 * emphasis, as plain values: colours as CSS strings, sizes in pixels, each ramp
 * at every class count from three to seven.
 * @param {TokenMap} tokens
 * @param {ThemeId} theme
 * @param {Emphasis} emphasis
 * @returns {import("./maplibre.mjs").Values}
 */
export function toMapLibreValues(tokens, theme, emphasis) {
  const number = (/** @type {string} */ key) => {
    const value = resolve(tokens, key).value;
    return typeof value === "number" ? value : /** @type {{ value: number }} */ (value).value;
  };
  const css = (/** @type {string} */ key) => cssValue(resolve(tokens, key));
  const flavor = flavorOf(tokens, emphasis);

  /** @type {Record<string, Record<string, string[]>>} */
  const ramps = {};
  for (const key of tokens.keys()) {
    const match = /^data\.(seq|div)\.([a-z0-9-]+)\.1$/.exec(key);
    if (!match) continue;
    const [, kind, name] = match;
    const steps = [];
    for (let n = 1; tokens.has(`data.${kind}.${name}.${n}`); n += 1) steps.push(hexOf(tokens, `data.${kind}.${name}.${n}`));
    ramps[`${kind}-${name}`] = Object.fromEntries([3, 4, 5, 6, 7].map((count) => [count, count === steps.length ? steps : sampleRamp(steps, count)]));
  }

  const label = Object.fromEntries(
    LABEL_CLASSES.map((kind) => [
      kind,
      {
        size: number(`maplabel.${kind}.size`),
        sizeMax: number(`maplabel.${kind}.size-max`),
        weight: number(`maplabel.${kind}.weight`),
        tracking: number(`maplabel.${kind}.tracking`),
      },
    ]),
  );

  return {
    theme,
    emphasis,
    color: {
      land: flavor.land,
      water: flavor.water,
      label: flavor.label,
      labelHalo: flavor["label-halo"],
      labelWater: flavor["label-water"],
      poi: flavor.poi,
      casing: hexOf(tokens, "data.casing"),
      selection: hexOf(tokens, "data.selection"),
      route: hexOf(tokens, "data.route"),
      routeCasing: hexOf(tokens, "data.route-casing"),
      other: hexOf(tokens, "data.cat.other"),
      reliefShadow: css(`map.${emphasis}.relief-shadow`),
      reliefHighlight: css(`map.${emphasis}.relief-highlight`),
    },
    cat: [1, 2, 3, 4, 5, 6].map((n) => hexOf(tokens, `data.cat.${n}`)),
    ramps,
    biv: [1, 2, 3].map((a) => [1, 2, 3].map((b) => hexOf(tokens, `data.biv.${a}${b}`))),
    opacity: {
      area: number("opacity.fill-area"),
      choropleth: number("opacity.fill-choropleth"),
      dimmed: number("opacity.dimmed"),
      confidenceLow: number("opacity.confidence-low"),
      confidenceMedium: number("opacity.confidence-medium"),
    },
    stroke: {
      hairline: number("stroke.hairline"),
      casing: number("stroke.casing"),
      route: number("stroke.route"),
      routeCasing: number("stroke.route-casing"),
      zoomBase: number("stroke.zoom-base"),
    },
    size: { markMin: number("size.mark-min"), marker: number("size.marker") },
    relief: { direction: number("relief.direction"), exaggeration: number(emphasis === "muted" ? "relief.exaggeration-muted" : "relief.exaggeration") },
    label: { ...label, haloRatio: number("maplabel.halo-ratio"), maxWidth: number("maplabel.max-width") },
  };
}
