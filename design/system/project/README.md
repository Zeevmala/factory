Cartowolf is the design system for map applications: an interface layer, a basemap layer and a data layer that are checked against each other, so text stays readable on the map and data stays readable on the basemap, in light and dark, for colour-blind readers too.

Every rule below names the token to use. If a rule and a token disagree, the token is right and the rule is a bug: report it.

The rules about colour difference, legibility and ramps are measured, not asserted: `design/lab/harness/thresholds.json` holds the floor for each, and `design/lab/findings/` the evidence. A rule here that the lab's findings contradict is a bug too.

## The three layers

1. **Basemap** recedes. Its colours are the `--cw-map-*` tokens, in a default and a muted emphasis.
2. **Data** leads. Its colours are the `--cw-data-*` tokens. They are tuned per theme to stand off the basemap.
3. **Interface** frames. Surfaces, text and controls use the semantic tokens (`--cw-surface-*`, `--cw-text`, `--cw-accent`).

Never borrow across layers. A basemap colour is not a button colour; a data colour is not a status colour.

## Colour

- Page background is `--cw-surface-0`. Cards, sheets and place cards are `--cw-surface-1`. Inset areas and hover fills are `--cw-surface-2`.
- Text is `--cw-text`; secondary text is `--cw-text-muted`. Both hold 4.5:1 on all three surfaces and on `--cw-overlay` over any basemap colour.
- One accent: `--cw-accent` for the primary button and selected controls, with `--cw-text-on-accent` on it. Links and accent-coloured text use `--cw-accent-text`, not `--cw-accent`.
- Status is `--cw-danger`, `--cw-warning`, `--cw-success`, each with `-on`, `-subtle` and `-text`. Success is teal, not green, so it stays apart from danger for red-green colour-blind readers. Every status also carries a word or an icon.
- Borders: `--cw-border` is decorative. Anything a person must find by its outline (an input, a control) uses `--cw-border-strong`.
- Focus: 2px solid `--cw-focus`, 2px offset, on every interactive element. Do not remove it.
- Do not write a hex, rgb or hsl value in an app. If the colour you need is missing, add a token.

## Basemap

- Two emphases. **Default** when the map is the content. **Muted** whenever data, routes or many markers are drawn on it.
- Generate the map style from the tokens: `dist/mapbox-standard.json` for Mapbox Standard, `dist/protomaps-flavors.json` for Protomaps with MapLibre. Do not hand-pick layer colours.
- Draw data, labels and relief with the recipes in `dist/maplibre.mjs` (`cartowolf(theme, emphasis)`), not with hand-written paint properties. They carry the opacities, widths, casings and label styles below.
- The flavor follows the theme. Dark interface, dark map.
- Labels are `--cw-map-label` with a halo in `--cw-map-label-halo`, an eighth of the text size wide (`--cw-maplabel-halo-ratio`). Water labels are `--cw-map-label-water`, italic in Latin script. Hebrew has no italic: Hebrew water labels differ by colour and spacing only.
- Map labels have their own type scale, `--cw-maplabel-*`: rank is carried by size and weight (city above town above point of interest), kind by case, spacing and slant (countries, regions and neighbourhoods in spaced capitals; water spaced and italic). Nothing is set below 10px: at one device pixel per CSS pixel, most pixels of a small label reach about half the contrast its colour promises.
- A point's name goes to its upper right first, then right, above, below, left.
- On MapLibre GL JS 6, Hebrew and Arabic need no right-to-left plugin. Do not load one. Give the style its fonts with `fontFaces()` from `dist/maplibre.mjs`; a CSS font family does not reach the map.
- The smallest label classes (roads, points of interest, regions) are weight 500: at weight 400 most of their pixels are anti-aliased edge.
- Relief is lit from the north-west (`--cw-relief-direction`), in `--cw-map-relief-shadow` and `--cw-map-relief-highlight`, and is quieter under data (`--cw-relief-exaggeration-muted`). Labels hold their contrast on the deepest shadow.
- Width grows with zoom along one curve (`--cw-stroke-zoom-base`): a line's token width is its width at zoom 14.
- Show less as you zoom out. Large areas at every zoom; streets, buildings and points of interest only when zoomed in.
- Keep the map provider's logo and attribution visible at all times.

## Data on the map

- **Put data in its slot.** Area data goes under the roads, lines and renderer-drawn points under the labels, the selection above everything: `withSlots()` adds the three markers to a basemap and each recipe's layer is added before one (`cw.slot.bottom`, `.middle`, `.top`).
- **Categories:** `--cw-data-cat-1` to `-6`, used in order: the first two are the most distinct pair, the first three the most distinct three, and so on. Six is the limit; everything else is `--cw-data-cat-other`, a grey that recedes. Every pair stays apart for normal vision and for protan, deutan and tritan readers, at full and at half severity, and none is mistaken for the selection, the route or other.
- **No category by colour below 8px** (`--cw-size-mark-min`). Small marks lose hue first: use one colour and a shape or a label.
- **Amounts:** a sequential ramp, `--cw-data-seq-hydro-1` to `-7` (single hue) or `--cw-data-seq-emrld-1` to `-7` (wider range). Step 1 is low and sits nearest the ground: light on the light map, dark on the dark one. The tokens do this; do not reverse a ramp by hand.
- **Change around a midpoint:** a diverging ramp, `--cw-data-div-earth-1` to `-7` or `--cw-data-div-geyser-1` to `-7`. The middle step is the midpoint; name its value in the legend.
- **Two variables at once:** the 3 x 3 palette `--cw-data-biv-11` to `-33`, first digit the first variable (blue), second digit the second (orange). Three classes each, never more, and on the light map only.
- Seven classes at most; three to seven through `cw.classes()`. Classed colours read better than a continuous gradient; use `cw.continuous()` only for rasters and dense points.
- **Map a rate or a density, never a raw count per area.** Compare areas only in an equal-area projection; Web Mercator doubles area at 45° and quadruples it at 60°.
- **Classed polygons** are filled at `--cw-opacity-fill-choropleth` with a hairline in the land colour between neighbours. At a lighter opacity the classes blend into each other.
- **Uncertain estimates** fade toward the basemap: `--cw-opacity-confidence-low` and `-medium` (`cw.confidence()`). Say in the legend what the measure of confidence is.
- **Hover and filter:** everything that does not match dims to `--cw-opacity-dimmed` (`cw.dimUnless()`). Do not recolour what matches.
- **Casing:** every marker and data line has an outline in `--cw-data-casing`, `--cw-stroke-casing` wide. It is what separates data from whatever basemap colour lies beneath.
- **Zones** (a catchment, an isochrone, a footprint): fill at `--cw-opacity-fill-area` with an opaque outline in the same colour, so the basemap reads through. The outline carries the category; the fill alone does not.
- **Routes:** `--cw-data-route`, `--cw-stroke-route` wide, over `--cw-data-route-casing`, `--cw-stroke-route-casing` wide.
- **Selection:** an outline in `--cw-data-selection`, drawn above labels. One selection at a time.
- Colour is never the only cue. People carry an initial, categories a legend, states a word.
- Stacking order, bottom to top: basemap fills, data areas, roads, data lines, labels, markers, selection.

## Cards and figure panels

An explainer card, a landing section or a social image is a poster, not a map application's interface. It has palettes of its own, and they never cross into the three layers above.

- A card is one flat ground, one ink and one inset panel: `--cw-card-<name>-ground`, `-ink`, `-ink-muted`, `-accent`, `-rule`, `-panel` and `-panel-ink`, for the ten names `paper`, `ember`, `harbor`, `bloom`, `saffron`, `sky`, `pine`, `lime`, `wine` and `lilac`. Build it with the `cw-explainer` component, which picks the palette with a modifier.
- A card does not follow the theme. Its colours are the same in light and dark.
- Paper first, and for anything long. Ember, bloom, saffron and lime are loud: each once in a set, one band on a page. Harbor, pine and wine are dark: one in a phone view. Sky and lilac are soft.
- A ground never carries meaning, and two pairs must not sit side by side: saffron and lime look alike to a deutan reader, sky and lilac to a protan reader.
- `-ink` and `-ink-muted` hold 4.5:1 on their ground. On ember ink reaches 5.9:1 and on pine 6.3:1: nothing below 15px there.
- `-accent` is a second colour only on paper, where it holds 3:1 and is for title-size text or a mark, and on harbor, pine and wine, where it may be text at any size. On the others, emphasis is weight or a chip filled with ink.
- A figure inside the panel uses the `--cw-plate-*` tokens, each on the panel it was tuned for. Amounts: `--cw-plate-seq-kiln-1` to `-7`, `-harvest-`, `-frost-` or `-moss-` on the dark panel, step 1 low and dark; `--cw-plate-seq-lagoon-1` to `-7` on the paper panel of harbor, pine or wine, step 1 low and light. Ordered zones: `--cw-plate-seq-tide-1` to `-4` on the paper panel, step 1 meaning none. Change around a midpoint: `--cw-plate-div-relief-1` to `-7` on the dark panel or `--cw-plate-div-thermal-1` to `-7` on the paper panel, the midpoint named in the key. Categories: `--cw-plate-cat-orchid-1` to `-6` on the dark panel, used in order.
- Never draw with a token ending in `-sampled`. Those record the colours as recovered from the source; each fails a check, and its description says which.
- What "Data on the map" says about reading still holds in a panel: seven classes at most, six categories at most, a key whenever colour carries data, a rate or a density and not a raw count, colour never the only cue.
- On a live map, a sheet, a control or a legend over the map: the `--cw-data-*` and semantic tokens, never these.

## Type

- Interface text is IBM Plex Sans, with IBM Plex Sans Hebrew next in the stack so mixed strings fall through to it. Use the classes: `cw-display`, `cw-title-1`, `cw-title-2`, `cw-body`, `cw-body-strong`, `cw-small`.
- Dense labels (legends, callouts, chips) are IBM Plex Sans Condensed: `cw-label`, and `cw-overline` for uppercase group headings.
- Hebrew has no capitals. Set Hebrew group headings in `cw-label`, never `cw-overline`.
- Coordinates, distances, durations and codes are IBM Plex Mono: `cw-data`, tabular figures.
- Wrap every number with a unit in `<bdi>`. Inside right-to-left text, "40.6 km" otherwise renders as "km 40.6".
- Running text is at most 65 characters wide.

## Writing

- Sentence case everywhere. No capitals for emphasis.
- Buttons say what happens: "Navigate", "Share link", "Leave session".
- Distances in km with one decimal below 100 ("6.2 km"), whole numbers above. Durations in minutes below an hour ("14 min").
- Coordinates as decimal degrees, four decimals, latitude first, with hemisphere letters: `32.0853° N 34.7818° E`. In code and GeoJSON the order is longitude, latitude.
- Use a real minus sign (−) for negative numbers and an en dash (–) in ranges and paired place names.
- No emoji.

## Layout, shape and depth

- Spacing is the 4px scale, `--cw-space-1` (4px) to `--cw-space-8` (64px). Card padding is `--cw-space-4`; the gap between groups is `--cw-space-5`.
- Radii: `--cw-radius-md` for buttons, inputs and map controls; `--cw-radius-lg` for cards and sheets; `--cw-radius-pill` for badges and markers; `--cw-radius-sm` for legend swatches.
- Depth: `--cw-shadow-1` for map controls, `--cw-shadow-2` for place cards, `--cw-shadow-3` for sheets and modals. Nothing else casts a shadow.
- Controls are `--cw-size-control` (36px) with a pointer and `--cw-size-target` (44px) on touch.
- Use logical properties (`inline-start`, `block-end`) so every layout mirrors in right-to-left.
- Everything over the map sits on `--cw-overlay` (controls, legends) or `--cw-surface-1` (cards, sheets). Tell the map how much of it they cover, so fitting the camera frames what is visible.

## Motion

- Hover and press: 120ms. Sheets and popovers: 200ms. Transitions tied to the camera: 320ms. One easing, `cubic-bezier(0.2, 0, 0, 1)`.
- A pulse means something is live. Static things do not pulse.
- Honour `prefers-reduced-motion`: no camera animation, no transitions.

## Icons and marks

- There is no logo. Set the name in `cw-display`.
- No icon set ships with the system. Draw icons as inline SVG in a 20px box: strokes only, 1.75px, round caps and joins, `currentColor`. Give every icon button an `aria-label`.

## Attribution

The `emrld`, `geyser` and `earth` ramps are CARTOColors, licensed CC BY 4.0: credit CARTO where a map using them is published. IBM Plex is licensed under the SIL Open Font License 1.1.

The card and plate palettes began as colours sampled from a card set published by Isotach and were measured and corrected here; no wording, wordmark or map of theirs is part of the system. See `design/NOTICE.md`.
