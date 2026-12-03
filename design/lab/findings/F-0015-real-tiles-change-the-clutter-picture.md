---
id: F-0015
date: 2026-11-29
claim: On real tiles of a dense city the muted flavor carries 64% (dark) and 77% (light) of the default flavor's edge density; the synthetic scenes said 95% and 80%.
evidence: E2
experiment_ids: [E-0008]
source_ids: [S-0021, S-0039]
review_by: 2027-05-29
---

The probe scenes have a dozen features, so their edge density is dominated by the same few lines in both flavors and says little about receding. Florence at zoom 14 has thousands of buildings, paths and road casings, and there the muted flavor removes a third of the edges on the dark map and a quarter on the light one.

The light muted map is the weaker of the two: white roads on a pale ground keep their casings visible, and buildings are outlined in the casing colour. That is where H-0008 should look first. `render.city-clutter-share` is now the measure to move; its 0.6 target is a guess, marked as one in the thresholds.

Use: judge anything about the basemap as a ground on the city scenes. The probe scenes remain right for what they were built for: exact positions, marks against casings, classes side by side.
