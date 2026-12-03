---
id: F-0016
date: 2026-11-29
claim: A style's `font-faces` property makes MapLibre GL JS 6.20 draw labels in the bundled IBM Plex files, Latin and Hebrew, with no glyph server; a CSS font family of the same name does not.
evidence: E2
experiment_ids: [E-0008]
source_ids: [S-0010, S-0011]
review_by: 2027-05-29
---

Three ways were tried. Declaring the family in CSS as `IBM Plex Sans` changed nothing: the renderer asks for a face by the full name in `text-font`. Declaring a CSS face named exactly like the stack entry (`IBM Plex Sans SemiBold`) worked, and so did the style-level `font-faces` map from face name to file, with a `unicode-range` per file. The last is the one an app should use: it travels with the style.

`fontFaces(base)` in the recipes returns that map for the four faces the label recipes name. The system bundles no italic, so the italic face points at the upright file and water labels are told apart by colour and spacing until an italic is added.
