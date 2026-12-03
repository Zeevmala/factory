---
id: F-0007
date: 2026-11-28
claim: At 1x, most pixels of a 10 to 12px label reach about half the contrast its colour token holds.
evidence: E2
experiment_ids: [E-0007]
source_ids: [S-0004]
review_by: 2027-05-28
superseded_by: F-0014
---

On the light map the label tokens hold 4.8:1 to 8.4:1 against the grounds. Measured on the drawn map, by comparing each pixel with and without labels, three quarters of a label's pixels reach 2.9:1 to 3.8:1. Thin strokes at one device pixel per CSS pixel are mostly anti-aliased edge; the full colour appears only in the cores of the heaviest glyphs. On the dark map the same measure is 4.0 to 6.7.

Use: a token-level contrast check is an upper bound for small text. This is why the map typography has a 10px floor and why rank is carried by weight as well as size. H-0011 tests a darker muted label and weight 500 for the smallest classes. The measure is at 1x; on a 2x screen the gap is smaller, and the lab does not yet render at 2x.
