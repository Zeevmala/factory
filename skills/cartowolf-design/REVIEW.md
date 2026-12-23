# Design review rubric

For a reviewer (human or agent) looking at a change to what a person sees. Each line is pass, fail or n/a, with the evidence: a file and line, a screenshot, or an eval check id. A fail on a line marked **(gate)** is a blocking finding once the rule leaves observation; the rest are suggestions.

## Look

1. **(gate)** No hex, rgb or hsl value written in app code without `cw-allow-color`; colours come from tokens and recipes.
2. **(gate)** One primary action per view, and it is the only accent fill on screen.
3. Text uses the brand book's classes; at most three text levels in one card; rank shown by size and weight, not colour.
4. Spacing on the 4 px scale; edges align; groups separated by space before borders; only the three named shadows.
5. The screen has a clear first glance: blurred, the one job is still the most prominent thing.

## Phone and desktop

6. **(gate)** At 390 × 844 the answer and the primary action are visible without scrolling, and nothing overlaps or is clipped (`design.*` screenshots).
7. **(gate)** The map is visible and sized: `design.*.map-visible` passes at both sizes.
8. Bottom sheet on phone, side panel on desktop; camera padding matches what covers the map.
9. RTL: logical properties only; a Hebrew and a mixed string with a number and unit render correctly in each new text slot.

## States

10. **(gate)** Loading, empty and error states exist for every new data-driven view, and each says what to do next.
11. Long names truncate with an ellipsis and remain readable in full somewhere.
12. Stale or partial data is marked with its age or the missing layer, not hidden.

## Accessibility (WCAG 2.2 AA)

13. **(gate)** `design.*.a11y` passes (no serious or critical axe violation at either size).
14. **(gate)** Every icon button has an accessible name; focus is visible and not hidden behind a sheet or header.
15. Every drag has a button or key alternative; the map is usable from the keyboard.
16. Targets at least 24 px with spacing, 44 px on touch; colour is never the only cue.

## Motion and speed

17. Motion uses the brand book's durations and easing, explains a change, and stops entirely under `prefers-reduced-motion`.
18. **(gate)** `site.bundle-budget` passes; nothing jumps when data arrives.
19. No console error on load at either size (`design.*.console-clean`).

## Words

20. Sentence case, buttons name the action, headings name the answer, units on every number, no emoji.

## Flow and references

21. New screens and states are named by function and state, the same in code, tests and the PR, and listed in `docs/designs/SCREENS.md`.
22. The main flow is written as steps and reviewed as a sequence of phone frames; the sheet height, the camera and the primary action hold steady between steps, and going back restores the earlier view.
23. An active filter is visible without opening anything and can be cleared in one press; map controls sit above the sheet and move with it.
24. A new pattern cites what was learned from shipping products as a rule in the author's words. Nothing of another product (screenshot, icon, illustration, wording, brand colour) is in the diff.

## Cards and landing sections

25. An explainer card or landing band uses `cw-explainer` with `--cw-card-*` and `--cw-plate-*` tokens only, each plate palette on its own panel, and no token ending in `-sampled`. Card colours stay off app chrome and the map; `--cw-data-*` colours stay out of the card's panel.
