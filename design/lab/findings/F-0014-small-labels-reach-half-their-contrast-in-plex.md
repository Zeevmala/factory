---
id: F-0014
date: 2026-11-29
claim: Drawn in IBM Plex at 1x on a real city, three quarters of a small label's pixels reach between a third and a half of the contrast its colour token holds; weight 500 and a darker muted label recover part of it.
evidence: E2
experiment_ids: [E-0008, E-0009]
source_ids: [S-0004]
review_by: 2027-05-29
supersedes: F-0007
---

F-0007 said this from scenes drawn in a fallback system font. Re-measured with the bundled IBM Plex loaded through the style's `font-faces`, on probe scenes and on real tiles of Florence, the direction holds and the numbers are worse where it matters: with road, point-of-interest and region labels at weight 400, the light muted map reached 2.6:1 at zoom 14 and 2.05:1 at zoom 15.6, where 10px road names crowd in. The tokens held 5.2:1.

Two changes, each kept by the gate. Weight 500 for the three lightest label classes lifted every light-map scene (2.05 to 2.28 at the worst). A darker muted label (#434b52) and point-of-interest colour (#5a636b) lifted the muted scenes again (2.28 to 2.63), with the city's muted clutter share moving from 0.766 to 0.769.

Use: a token-level contrast check is an upper bound for small text. Hierarchy for the smallest classes is carried by weight 500, not 400. The measure is at 1x; the lab does not yet render at 2x, where the gap will be smaller.
