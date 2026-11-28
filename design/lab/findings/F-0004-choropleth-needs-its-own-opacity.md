---
id: F-0004
date: 2026-11-28
claim: At the opacity of a light zone fill (0.35), neighbouring choropleth classes are 2.2 to 5.9 apart; at 0.85 they are 6.9 to 11.8.
evidence: E2
experiment_ids: [E-0005]
source_ids: [S-0024]
review_by: 2027-05-28
---

One opacity token served two jobs. A zone or an isochrone wants the basemap to read through it, and leans on its outline. A choropleth is read by comparing fills, and blending every class 65% toward the same land colour removes most of what separates them.

`opacity.fill-choropleth` (0.85) is now separate from `opacity.fill-area` (0.35), and the scorecard measures classes as drawn (`ramp.drawn-min-step`), not as tokens. Roads and labels stay readable because the choropleth goes in the bottom slot, under them.

Related, measured once and not in the scorecard: a multiply blend keeps linework under a fill on the light map, and on dark land leaves the top class at 1.2:1 against the ground. Multiply is a light-theme technique.
