---
id: F-0006
date: 2026-11-28
claim: For translucent fills, alpha compositing in encoded sRGB predicts what MapLibre draws to within 0.12 CAM02-UCS.
evidence: E2
experiment_ids: [E-0007]
source_ids: [S-0010]
review_by: 2027-05-28
---

Seven classes drawn by MapLibre GL JS 6.20.0 in headless Chromium (software WebGL) at the choropleth opacity, compared with the same blend computed by `over()` in `lib/color.mjs`: the largest difference over four flavors is 0.118, and it is 0 in three of them. Two runs produced identical bytes.

Use: the scorecard may stand in for the renderer where the question is the colour of a flat fill, which is most of what the lab asks. The renderer is still needed for what arithmetic cannot know: anti-aliased text, thin rings and lines, and whether the recipes produce a valid style at all. `render.blend-error` is gated at 1 so that a renderer or recipe change that breaks this agreement is seen.
