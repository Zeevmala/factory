# Cartowolf design system

One visual and cartographic system for every map app the factory builds: interface tokens, basemap flavors, data palettes, recipes for drawing them in MapLibre, and the checks that keep them legible together. Its numbers are measured: a lab scores every change, draws it in a real renderer, and keeps a record of what it learned.

The rules for using it are in [`system/project/README.md`](system/project/README.md). That file is the brand book: unattended runs and reviewers read it, and the design-system page in Claude shows it. This file is for people changing the system.

## Layout

```
tokens/     source of truth, W3C Design Tokens format (2025.10)
  core.tokens.json          raw scales: colour ramps, spacing, radius, type, data ramps
  theme.light.tokens.json   semantic colours, basemap flavor, categorical palette
  theme.dark.tokens.json    the same keys for dark
lib/        colour maths, token loader, map adapters, MapLibre recipes (no dependencies)
scripts/    build.mjs, check-colors.mjs
test/       the checks
dist/       generated: what apps consume
system/     generated tokens + hand-written brand book, components and fonts,
            in the layout the Claude design-system page reads
lab/        the evaluator, the ledger of what was tried, the findings, and the
            loop that keeps testing: see lab/README.md
```

## Use it in a project

1. Copy `dist/tokens.css`, `dist/fonts.css`, `dist/maplibre.mjs`, `system/project/fonts/` and `system/project/components/bundle.css` into the app. Fix the font path in `fonts.css` if the folder moves.
2. Load `fonts.css`, `tokens.css`, then `bundle.css`. Set `data-theme="light"` or `"dark"` on the root to force a theme; with neither, it follows the device.
3. Style the map from the generated config:

   ```js
   // Mapbox Standard
   import config from "./design/mapbox-standard.json";
   new mapboxgl.Map({ style: "mapbox://styles/mapbox/standard", config: { basemap: config["dark-muted"] } });

   // Protomaps + MapLibre
   import { layers } from "@protomaps/basemaps";
   import flavors from "./design/protomaps-flavors.json";
   const style = { version: 8, sources: { protomaps: { type: "vector", url: "pmtiles://..." } }, layers: layers("protomaps", flavors["light-default"], { lang: "he" }) };
   ```

4. Draw data with the recipes. They carry the system's rules as paint and layout, so an app never writes an opacity, a casing or a label size by hand:

   ```js
   import { cartowolf, withSlots } from "./design/maplibre.mjs";
   const cw = cartowolf("light", "muted");             // muted whenever data is on the map
   style.layers = withSlots(style.layers);             // marks where data goes in the basemap's stack

   // A choropleth under the roads: five classes of a density, breaks from your classification.
   map.addLayer({ id: "density", type: "fill", source: "tracts",
     ...cw.choropleth(cw.classes("seq-hydro", ["get", "per_km2"], [50, 150, 400, 1000])) }, cw.slot.bottom);
   map.addLayer({ id: "density-edge", type: "line", source: "tracts", ...cw.choroplethOutline() }, cw.slot.bottom);

   // Categories as points, a route, and the one selected feature on top.
   map.addLayer({ id: "sites", type: "circle", source: "sites", ...cw.point(cw.categories(["get", "kind"], ["school", "clinic", "library"])) }, cw.slot.middle);
   const route = cw.route();
   map.addLayer({ id: "route-casing", type: "line", source: "route", ...route.casing }, cw.slot.middle);
   map.addLayer({ id: "route", type: "line", source: "route", ...route.line }, cw.slot.middle);
   map.addLayer({ id: "selected", type: "line", source: "tracts", filter: ["==", ["id"], selectedId], ...cw.selection() }, cw.slot.top);
   ```

   Labels in the bundled fonts, with no glyph server: `style["font-faces"] = fontFaces("/design/fonts/")` (also exported from `maplibre.mjs`; MapLibre GL JS 6.7 or later). A CSS `font-family` alone does not reach the renderer.

   Also there: `continuous`, `bivariate`, `confidence`, `area`, `line`, `label`, `hillshade`, `dimUnless`, `widthByZoom`. The expressions use `interpolate-oklab` (MapLibre GL JS 6.19 or later); pass `{ interpolate: "interpolate-lab" }` as the third argument for an older renderer. MapLibre 6 is ESM-only and shapes Hebrew without the right-to-left plugin.

5. Add the colour lint to the project's gate (`.factory/check.sh`):

   ```bash
   node design/check-colors.mjs src
   ```

   It fails on any hex, `rgb()` or `hsl()` written by hand. A literal that must stay (a third-party brand colour) carries `cw-allow-color: <reason>` on its line.

6. For an explainer card, a landing section or a social image, use the `cw-explainer` component and the editorial palettes: `--cw-card-*` for the card (paper, ember, harbor, bloom, saffron, sky, pine, lime, wine, lilac) and `--cw-plate-*` for the figure in its panel. They are the same in both themes and stay off the map; the brand book's "Cards and figure panels" has the rules.

Everything is prefixed `cw-` (custom properties, classes), so it can sit beside an app's existing styles while the app migrates.

## Change it

```bash
node design/scripts/build.mjs                     # regenerate dist/, system/project/tokens.json and the lab's baseline scorecard
node --test design/test/*.test.mjs                # run every check
node design/lab/harness/scorecard.mjs --table     # every measure, with its gate and target
```

Edit a colour by changing its `hex` in `tokens/`, then run `node design/scripts/build.mjs --fix-components` to refresh the numeric components. Commit the regenerated files with the change; the tests fail if they are stale. `lab/baseline.scorecard.json` is one of them, so the diff shows what the change did to every measure.

Before you settle on a value, ask the gate what it would say: copy `tokens/` aside, edit, and run `node design/lab/harness/gate.mjs --base <the copy> --candidate design/tokens --render`. It keeps a change only if something short of its target improved and nothing moved away from one. The palettes in this version were chosen that way, and the gate discarded the first dark palette its author liked ([F-0010](lab/findings/F-0010-the-gate-discarded-its-authors-change.md)).

## What the checks hold

- **Pairings** (`test/contrast.test.mjs`): every colour pair the system relies on, in both themes and both basemap emphases. Text 4.5:1, meaningful marks 3:1 (WCAG 2). This includes text on the translucent overlay over every basemap colour, labels on land and water, and each data colour on the map.
- **Measures** (`test/scorecard.test.mjs`, `lab/harness/thresholds.json`): every gate in the lab's scorecard holds. Categories at least 16 apart in CAM02-UCS over seven ways of seeing (target 20; the light palette is at 17.4 by the owner's choice of character over separation, F-0017 and F-0018) and noticeable at the smallest mark; none mistaken for selection, route, other or a basemap colour; lightness contrast (APCA) 45 for marks and 60 for labels, which is what binds on the dark map; ramps even to within a tenth, neighbours apart after blending with land; the muted basemap inside its lightness band and nearly neutral; labels readable on the deepest hillshade shadow.
- **Palettes** (`test/palettes.test.mjs`): success and danger do not depend on red versus green; sequential ramps leave the ground step by step in both themes; diverging ramps have a light middle and distinct ends; the bivariate palette darkens along both axes; the muted basemap is measurably less colourful.
- **Cards** (`test/cards.test.mjs`): the editorial palettes, which the scorecard does not judge because they never meet a basemap. Ink and muted ink 4.5:1 on every card ground, panel text 4.5:1, the accent 3:1; each plate ramp leaves its panel step by step with even steps (variation at most 0.1, neighbours at least 8 apart in CAM02-UCS over seven ways of seeing); each diverging ramp has a light middle and balanced arms; the only card grounds a colour-blind reader could confuse are the two pairs the brand book names; the six orchid categories are at least 16 apart for every reader and 3:1 on the panel. The `-sampled` groups must still fail what their descriptions say they fail.
- **Recipes** (`test/recipes.test.mjs`): each recipe produces what the rules say: six categories then other, three to seven classes, the choropleth and zone opacities, label sizes no smaller than 10px with a halo the renderer can draw, slots in the right order.
- **Consistency** (`test/system.test.mjs`): generated files are current, components use only tokens that exist and no hand-written colours, the Protomaps adapter fills every key its `Flavor` type requires, and the colour maths matches its reference implementations (DaltonLens, colorspacious, apca-w3).
- **Ledger** (`test/lab.test.mjs`): the lab's records are in order, and the tool that writes them takes numbers from the gate and words at arm's length.
- **Rendered** (`lab/harness/render.mjs --check`, its own CI job): MapLibre GL JS draws six probe scenes and three scenes of a real city (Florence, from a pinned and checksummed PMTiles extract) per theme and emphasis in headless Chromium, with labels in the bundled IBM Plex; marks against their casings and the land, neighbouring classes, the route, labels and clutter are measured on the pixels. The renderer and the scorecard's arithmetic agree to within 0.12 CAM02-UCS on a blended fill.

These show that a pair is legible and a palette separable, not that a design is good: a new screen still needs a look. Many gates only hold the line at what the tokens reached when they were written, and a few targets are guesses; `lab/harness/thresholds.json` marks each rule `published`, `reach` or `guess`. No colour-blind reader has yet been asked about the palettes: they are measured by simulation. WCAG 2 remains the conformance measure; lightness contrast is a second, stricter one.

## Not here yet

- An icon set. Icons are drawn inline per the brand book.
- A basemap vocabulary beyond 14 colours: tunnels, bridges and land-cover classes share their neighbours' colours ([F-0012](lab/findings/F-0012-flavor-vocabulary-is-coarse.md)).
- Relief and icons in the rendered checks. The city scenes draw real tiles; terrain is not among them.
- Hypsometric tints and contours. The hillshade recipe and its tokens exist.
- A diverging ramp and a bivariate palette for the dark map.
- An italic face. Water labels ask for one; the bundled IBM Plex files are upright.
- A Tailwind preset. Reference the custom properties from the app's Tailwind config.
- Screenshots in the factory's pull requests, which is how a reviewer would see a map. The lab attaches drawn scenes to its own.

The open questions the lab cannot settle by itself are in [`lab/PROGRAM.md`](lab/PROGRAM.md).
