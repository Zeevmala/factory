---
id: F-0001
date: 2026-11-28
claim: A fixed OKLab distance is not a defensible floor for categorical colours.
evidence: E2
experiment_ids: [E-0001, E-0003]
source_ids: [S-0002, S-0012]
review_by: 2027-05-28
---

The first palette held 0.08 in OKLab between every pair, under three simulated deficiencies, with 0.02 to spare. Measured in CAM02-UCS, its closest pair was 11.9 (light, navy against plum for a protan reader) and 14.0 (dark): about 60% of the 20 that Petroff's search holds for six colours. OKLab's distance is uneven across lightness and hue, so one number means different things for different pairs.

The reverse also holds. The new dark palette measures 17.3 in CAM02-UCS and fails the old 0.08 gate. The gate was removed; `cat.min-ucs` replaced it.

Use: judge categories in CAM02-UCS, over every way of seeing in `VISIONS`. Keep OKLab for building and mixing colours.
