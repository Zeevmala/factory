The key to what is drawn on the map: a list of categories or a colour ramp with its scale.

**You provide:** a title that names the variable and its unit ("Shoreline change, m per year"), then either a list of swatch and label pairs or a ramp with tick values.

- Categories: `ul.cw-legend__list`, each swatch coloured with `--cw-swatch`. List them in the order the colours were assigned. End with "Other" when `--cw-data-cat-other` is on the map.
- Sequential ramp: seven `span` steps from `--cw-data-seq-hydro-1` to `-7` (or `emrld`). Low on the left.
- Diverging ramp: `--cw-data-div-earth-1` to `-7` (or `geyser`). Label the midpoint; it must be a meaningful value, usually zero.
- Continuous ramp, for rasters and dense points only: `div.cw-legend__ramp.cw-legend__ramp--continuous` with `--cw-ramp` set to the ramp's seven colours, low first. It interpolates in OKLab, as the map does. Polygons are classed.
- Bivariate, two variables with three classes each: `div.cw-legend__bivariate` holding a block-axis label, a `div.cw-legend__bivariate-grid` of nine cells and an inline-axis label. Fill the grid top row first: `--cw-data-biv-31`, `-32`, `-33`, then `-21` to `-23`, then `-11` to `-13`, so the first variable rises upward and both are high in the top end corner. Name both variables and say which way is more.
- Confidence (value-by-alpha): `div.cw-legend__confidence` with three `span`s shows one class at low, medium and full confidence. Say what the measure of confidence is.
- Step 1 of a sequential ramp is "low" in both themes: the tokens run light to dark on the light map and dark to light on the dark one.
- Numbers use the mono face with tabular figures. Use a real minus sign (−), not a hyphen.

**Do:** show a legend whenever colour carries data. Keep it on the map, in a corner the sheet does not cover.

**Don't:** list categories that are not on the map. Don't put more than two variables or more than three classes each in a bivariate key. Don't use a diverging ramp for data with no midpoint, or a sequential one for categories.
