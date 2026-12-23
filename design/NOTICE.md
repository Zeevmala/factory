# Third-party material

| What | Where | Licence |
| --- | --- | --- |
| IBM Plex Sans, Sans Hebrew, Sans Condensed, Mono (font files from Fontsource 5.3.0) | `system/project/fonts/` | SIL Open Font License 1.1, see `licenses/IBM-Plex-OFL-1.1.txt` |
| CARTOColors Emrld, Geyser and Earth palettes, modified: the inner steps are re-spaced to even perceptual distances; end and middle colours are CARTO's | `tokens/core.tokens.json`, `ramp.emrld`, `data.div.geyser`, `data.div.earth` | CC BY 4.0, © CARTO |
| Colour-vision-deficiency matrices | `lib/color.mjs` | Machado, Oliveira and Fernandes, "A Physiologically-based Model for Simulation of Color Vision Deficiency", 2009 |
| OKLab colour space | `lib/color.mjs` | Björn Ottosson, 2020, public domain / MIT |
| Reference values for the simulation test | `test/fixtures/cvd-reference.json` | Generated with DaltonLens-Python |
| CAM02-UCS (Luo, Cui and Li 2006) on CIECAM02; reference values and the half-severity simulation matrices | `lib/color.mjs`, `test/fixtures/color-reference.json` | Generated with colorspacious 1.1.2 (MIT) |
| Lightness contrast by the APCA-W3 method, constants 0.0.98G-4g | `lib/color.mjs` (`lightnessContrast`); reference values from apca-w3 0.1.9 | APCA-W3 licence: use for accessibility of web content. The WCAG 2 ratio remains this system's conformance measure |
| Size-dependent noticeable difference | `lib/color.mjs` (`noticeableDifference`) | Stone, Szafir and Setlur, "An Engineering Model for Color Difference as a Function of Size", 2014; constants as published in d3-jnd (BSD-3-Clause) |
| Vector tiles of Florence (Protomaps basemap extract, from the PMTiles repository's sample files) | fetched by `lab/harness/fixtures.mjs` at a pinned URL and checksum; not in this repository | ODbL 1.0, © OpenStreetMap contributors |
| MapLibre GL JS 6.20.0, its style-spec validator and the PMTiles reader | `lab/harness/` only, as development dependencies; not part of what apps consume | BSD-3-Clause, ISC |
| Card and plate palettes: colour values sampled from a screenshot of an explainer card set published by Isotach ("12 GIS jobs without the GIS", seen as a screenshot of a post on X, received 2026-12-23). Grounds, panels and the `-sampled` groups are as sampled, approximate to a few steps per channel because the screenshot was compressed; text colours, ramps and categories were re-derived here to hold contrast, evenness and colour-vision separation | `tokens/core.tokens.json`, `card.*` and `plate.*` | No licence stated. Colour values only: no wording, wordmark, layout file, map or data of theirs is in this repository. Taken at the owner's request; see the note below the table |
| Flavor key list | `test/fixtures/protomaps-flavor-keys.json` | From protomaps/basemaps (BSD-3-Clause), commit 42ffaaa |

The categorical palettes, the bivariate palette and the hydro ramp are this system's own, found by the searches in `lab/tools/`.

The card and plate palettes are the one place where values, not only ideas, come from a source with no stated licence. The lab's own loop may not do that (`lab/tools/ledger.mjs` refuses `values-ok` for an unlicensed source), and the design skill keeps other products' brand colours out of the repository. These are the editorial colours of one card set, which as far as its publisher's own site shows are not its brand colours, and they entered at the owner's request, not through the loop: the source is recorded here and not in the lab's ledger, and the lab's rule stands unchanged.

Every source the lab has read is in `lab/ledger/sources.jsonl` with its licence and what may be taken from it. Ideas, not material, were taken from: Esri Calcite (two token tiers), Mapbox Standard and Protomaps (the basemap as one configurable flavor), Apple's Human Interface Guidelines for maps (default and muted emphasis, overlay levels), Google's map palette work (measuring common colour pairings), and Ordnance Survey's GeoDataViz principles. Further: Petroff's accessible colour sequences (the CAM02-UCS floor for categories), viscm (how ramp evenness is measured), CARTO Positron and Dark Matter and the Protomaps flavors (what a ground for data measures), VersaTiles and OpenStreetMap Americana (style options and QA), Imhof (label placement), and for the lab's loop Karpathy's autoresearch, ACE, GEPA and the published failures of self-improving agents.
