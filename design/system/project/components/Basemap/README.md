The basemap flavor: fourteen colours that style land, water, roads, boundaries and labels, in a default and a muted emphasis for each theme.

**You provide:** a container with a size and the class `cw-map` (add `cw-map--muted` for the muted emphasis), and the map library. Take the colours from the generated config, never by hand:

- Mapbox Standard: `dist/mapbox-standard.json`, one entry per theme and emphasis. Pass it as `config: { basemap }`.
- Protomaps with MapLibre: `dist/protomaps-flavors.json`. Pass the entry to `layers("protomaps", flavor, { lang })`.

**Choose the emphasis by what leads.** Default when the map is the content: finding a place, reading a neighbourhood. Muted whenever you draw data, routes or more than a handful of markers. The muted map also turns point-of-interest labels off.

**Night** is a third flavor for one case: a continuous raster covers the map and is coloured with the `nightsky` ramp (sky brightness, night lights). It exists for the dark interface only (`dark-night` in both generated files, `--cw-map-night-*` in CSS). Draw the raster above land and water and below roads, boundaries and labels. Its lowest ramp stop is nearly the land colour on purpose: where the value is lowest the map is almost empty, so outline those areas if they are what the reader is looking for.

- Put fills and lines under the labels (Mapbox slot `middle`). Put markers and the selection outline above them (`top`).
- Switch the flavor with the theme. A light interface over a dark map, or the reverse, fails the contrast the system was checked for.
- Do not restyle single layers in an app. If a colour is wrong, change the token so every app gets it.
- Keep the provider's logo and attribution visible. Lift them above a sheet; never cover them permanently.
