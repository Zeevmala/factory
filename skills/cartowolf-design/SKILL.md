---
name: cartowolf-design
description: Craft rules for the interface of a map application built on Cartowolf, so it looks intentional, reads at a glance and holds on a phone. Use whenever a change touches what a person sees or presses - a screen, a sheet, a legend, a control, a place card, an explainer card or landing section, empty, loading or error states, motion, colour, type, layout, RTL or accessibility - and before calling such a change done. Works with the brand book (.factory-run/design/BRANDBOOK.md or design/system/project/README.md), which owns the tokens; this skill owns the judgement.
---

# Cartowolf design: making it impeccable

The brand book says which token to use. This skill says how to make a screen that people trust in the first second and still enjoy on the hundredth visit. When the two disagree, the brand book's token wins and this skill has a bug.

The standard is the best map products shipping today, held to WCAG 2.2 AA, Core Web Vitals and the platform conventions people already know (Apple's Human Interface Guidelines, Material 3). "Impeccable" is not decoration. It is every state designed, every pixel on purpose, and nothing a person has to work out.

## 1. Decide before you draw

Before writing markup, write three lines in the PR or the plan:

1. **The one job.** What a person opens this screen to do, in their words ("see which beach has waves now"). Everything on screen either serves it or waits behind a tap.
2. **The first glance.** What they must understand in one second without reading. Usually: where am I, what is the answer, what can I press.
3. **The character.** One sentence on how it should feel (calm and exact; playful and quick; dense and expert). Pick from the project's `docs/designs/` or its brand notes; do not invent a new one per screen.

### Study what ships before inventing a pattern

When the change introduces a pattern the project does not have yet (a new kind of sheet, a filter bar, a route summary, a first-run prompt), look at how two or three shipping products solve the same job before drawing it. Map products first, because a pattern proven on a feed or a form often fails over a map: the big map apps, the national and outdoor map apps people in the project's audience already use, and the platform guidelines. A screen library is a fair place to look for general patterns such as sheets, chips, search and empty states.

- Write down what you learned as a rule in your own words, in the PR or the plan: "the active filter sits inside the search field as a chip with its own clear button", not "like app X".
- Bring back the pattern, never the artefact. No screenshot, icon, illustration, wording or brand colour of another product goes into the repo, an issue or a PR. The brand book still owns every token.
- Popular or high-earning is not the same as right for this screen. A reference earns its place by doing this screen's one job well, on a phone, with a map behind it.
- Patterns built to sell or retain (splash screens, tours, sign-up walls, paywalls, streaks, review prompts) are out of scope for these apps unless the ticket asks for one by name.

A screen designed without these drifts toward a generic dashboard. That is the most common failure in generated interfaces: the same centred card, the same purple gradient, the same Inter at one weight, the same emoji in buttons. Cartowolf already rules most of it out (Plex type, one accent, no emoji, tokens only). Do not reintroduce it through layout.

## 2. The map is the hero

- The map takes the full viewport. Interface floats over it on `--cw-overlay` or `--cw-surface-1`; it does not sit beside it in a column on a phone.
- Show the answer on the map first, then in words. A place card explains a selection; it does not replace showing it.
- Frame the camera to what is visible: pass the space covered by sheets and panels as camera padding, so `fitBounds` centres on the open part of the map. Re-fit when a sheet changes height.
- Default to the muted basemap whenever data is drawn. Default emphasis only when the map itself is the content.
- Never leave a blank map. While tiles or data load, the basemap shows at once and data fades in; if data fails, the map still works and says what is missing.
- Map controls live in two stacks at the lower corners, just above the sheet, and ride up with it to the half height; at full height they hide. View controls (compass, 2D or 3D, layers) at inline-start, position controls (locate, mode) at inline-end, at most three in a stack. The compass appears only when the map is rotated or tilted.
- A filter that is on is visible without opening anything: a chip inside or beside the search field, naming the filter in the person's words ("Within 1 hour") with its own clear button. The map never shows a filtered answer that looks unfiltered.
- Filter chips carry their count when the count is known ("Sandy 12"). A choice that would return nothing stays in place, disabled, instead of vanishing, so the row does not reshuffle.

## 3. Phone first, then wider

Design at 390 × 844 first, then check 1440 × 900. Both are what the evals screenshot (`page-check.mjs`).

- **Phone:** a bottom sheet with three heights (peek showing the answer in one line; half; full), dragged or tapped, with a visible handle and a button alternative for every drag (WCAG 2.5.7). Primary actions within thumb reach in the lower third. Search, if any, at the top.
- **Desktop:** a side panel of 360 to 420 px at the inline-start edge, the map filling the rest. Do not stretch phone cards to 1440 px wide.
- Nothing important under the fold of the first view on a phone. The verdict, the selected place, the main action: visible without scrolling.
- Respect safe areas (`env(safe-area-inset-*)`), and the browser's own bars on iOS (`100dvh`, not `100vh`).
- Mirror the whole layout in RTL with logical properties. Check a Hebrew string and a mixed Hebrew-English string with a number and unit in every new text slot.

## 4. Hierarchy you can see with your eyes half closed

- One primary action per view. It is the only `--cw-accent` fill on screen.
- Three levels of text at most in one card: title (`cw-title-2`), body (`cw-body`), meta (`cw-small` in `--cw-text-muted`). Size and weight carry rank; colour does not.
- Align to the 4 px grid and to each other. Every element shares an edge with something. Uneven gaps read as mistakes even when no one can say why.
- Group with space before lines. A border is the last resort, and a shadow is reserved for the three depths the brand book names.
- Numbers that people compare are tabular (`cw-data`) and right-aligned in tables, with units in `<bdi>`.
- Squint test: blur the screenshot. The one job should still be the most prominent thing.

## 5. Every state, designed

A screen is not done until each of these is designed and reachable in a test or a story:

| State | What good looks like |
|---|---|
| First visit | The map already shows something useful; one sentence or one control says what to do. No splash, no tour. |
| Loading | The basemap at once; skeletons in the exact shape of the content that is coming; no spinner over a blank page; nothing jumps when data arrives (CLS under 0.1). |
| Empty | Says why it is empty and what to do ("No beaches within 20 km. Zoom out or move the map."), with that action as a button. |
| Error | Says what failed in plain words, keeps whatever still works, offers retry. Never a raw message or a stack trace. Status colour plus a word or icon. |
| Offline or slow | Last good data with its age ("Updated 14 min ago"); stale data is marked, not hidden. |
| Partial | Some layers loaded, one failed: the map shows the rest and names the missing one. |
| Long content | The longest real name, in Hebrew and English, in every slot. Truncate with an ellipsis and a full value on focus or in the card, never by clipping. |
| Permission denied | Location refused: the app still works from a default view or search. |

## 6. Name the screens, walk the flow

A person does not meet screens; they meet a path through them. Design and review the path.

- Give every screen and state a name made of its function and its state, and use the same name in code, tests, screenshots and the PR: `map-first-visit`, `search-typing`, `search-no-results`, `place-selected-peek`, `place-selected-full`, `route-loading`, `location-denied`. The project keeps the list in `docs/designs/SCREENS.md`; a change that adds a screen or a state adds its line.
- Use one vocabulary for the parts, so two agents never build the same thing twice under two names: sheet, place card, search field, filter chip, control stack, legend, callout, toast, banner. Before adding a part, check whether one of these already does the job.
- Write the main flow as numbered steps before building, for example: open, find (search, locate or pan), select, read, act, go back. Each step names the screen it lands on and the one thing pressed to leave it.
- Count the steps. If the one job takes more than three presses from a cold open, remove a step before polishing any of them.
- Going back always works and always lands where the person was: closing a place card restores the earlier camera and sheet height, and the browser's back button closes the topmost sheet before it leaves the page.
- Review the flow as a sequence. Capture each named step at 390 x 844, lay the frames side by side and look at the joins: does the sheet keep its height, does the camera hold still when nothing was asked of it, does the primary action stay in one place, does anything flash or jump between frames. Most defects live between two screens that each look fine alone.

## 7. Motion with a reason

- Motion explains a change of place or state: a sheet rising from where it was pressed, the camera flying to a selection. If it explains nothing, remove it.
- Use the brand book's durations and its one easing. Camera moves of more than a few hundred kilometres jump instead of flying.
- One orchestrated moment beats ten small ones: on first load, data can fade in once, staggered by 20 to 40 ms per group. Nothing loops except a live indicator.
- `prefers-reduced-motion: reduce` turns off camera animation and transitions entirely, not only shortens them.

## 8. Accessibility is part of the look (WCAG 2.2 AA)

- Contrast: text 4.5:1, large text and non-text indicators 3:1. The tokens hold this on their own surfaces; check anything over the map on `--cw-overlay`.
- Targets: at least 24 × 24 CSS px with spacing (2.5.8), and 44 px on touch per the brand book. Map markers that are tappable get an invisible 44 px hit area.
- Focus is always visible and never hidden behind a sheet, a sticky header or a cookie bar (2.4.11).
- Every drag has a single-pointer alternative (2.5.7): zoom buttons beside pinch, a button to expand the sheet beside dragging it, arrow keys to pan.
- The map is reachable by keyboard: Tab into it, arrows to pan, +/− to zoom, and a list view or "next result" control that reaches every feature on the map without a mouse.
- Every icon button has an `aria-label`; live results announce through a polite live region ("6 beaches found").
- Colour is never the only cue (the brand book's rule), in states, legends and validation.
- `axe` reports no serious or critical violation at phone and desktop sizes: `page-check.mjs` records this as `design.*.a11y`.

## 9. Fast is a design property

- Core Web Vitals at the 75th percentile on a mid-range phone: LCP under 2.5 s, INP under 200 ms, CLS under 0.1.
- The interface shell and the basemap paint before data. Data loads by viewport and zoom, not all at once.
- Fonts: preload the one weight used above the fold, `font-display: swap`, subset to the scripts used (Latin and Hebrew).
- Keep the gzip budget the project's `evals.sh` sets (`site.bundle-budget`). A map library is large; everything else must be small.
- Interactions answer within 100 ms visually even when the work takes longer: press state at once, then a skeleton.

## 10. Words

- The brand book's writing rules apply. In addition: the interface speaks to one person, in the second person or imperative, in under 12 words per line of UI text.
- Labels name the thing, buttons name the action, headings name the answer ("Waves 1.2 m at Gordon Beach", not "Results").
- Units always; precision only as far as the data supports it.

## 11. Explainer cards and landing sections

Everything above is about a map application. A card that explains one idea, a band on a landing page, a README or social image is a poster, and the brand book gives it palettes of its own: `--cw-card-*` for the card and `--cw-plate-*` for the figure inside it, drawn with the `cw-explainer` component. They sit beside the map palettes and replace none of them.

- **When.** Explainer sets, the sections of a project's landing page, README and social images, and the legend of a figure inside any of those. Never app chrome, a sheet, a control or anything over a live map: there the semantic and `--cw-data-*` tokens rule, as before.
- **One idea, one figure.** A card holds a tag, a title that names the answer, one or two lines, one figure panel, one large number and at most three stats. If it needs a second figure it is two cards.
- **A set has a rhythm.** Lead with paper, and use it for anything long. Each loud ground (ember, bloom, saffron, lime) appears once in a set and never next to another loud one in a single phone view. The dark cards (harbor, pine, wine) are the pauses: one in a phone view. Sky and lilac are soft and can carry length. Past ten cards, repeat paper before repeating a loud ground.
- **A ground is never a legend.** Saffron and lime look alike to a deutan reader, sky and lilac to a protan reader. Keep each pair apart in a set, and never let a ground's colour say what a card is about: the tag does that.
- **The panel decides the figure.** On the dark panel: kiln, harvest, frost or moss for amounts, relief for change around a midpoint, orchid for up to six categories. On the paper panel of harbor, pine or wine: lagoon for amounts, thermal for change around a midpoint, tide for a quiet "none" class and three ordered blues. Do not move a plate palette to the other panel; its low end is tuned to recede into its own.
- **The data decides the ramp, not the card.** A diverging ramp needs a real midpoint, named in the key. A sequential ramp needs amounts. One family of yellows and browns is a ramp, not a set of categories. The tokens ending in `-sampled` show what the source looked like and why it was changed: never draw with them.
- **The gridded figure.** Cells on a regular pitch with a gap in the panel colour; a title inside the panel that says what the grid shows and where it is from; a key under the grid; end values on a ramp. Real data, or the word "synthetic" in the title.
- **Type and size.** Plex, as everywhere. Title 28px, body 15px, figures and scales in mono. Nothing under 15px on ember or pine, where ink reaches 5.9:1 and 6.3:1.
- **Checks.** `node --test design/test/cards.test.mjs` holds text contrast and colour-vision separation for these tokens. It cannot see a layout: screenshot the card at 390px wide and blur it. The large number and the figure should survive.
- **Where the look came from.** These palettes began as colours sampled from a card set another company published (`design/NOTICE.md`). The colours were measured and corrected here and the rules above are in our words. Section 1 still holds for everything else: no wordmark, wording, map, icon or screenshot of theirs.

## 12. Before you call it done

Run the project's evals and look at the result, not only the numbers:

```bash
FACTORY_EVALS=../factory/evals bash .factory/evals.sh && node ../factory/evals/bin/evals-report.mjs
```

Then open the screenshots in `.factory-run/evals/screens/` (phone and desktop) and walk `REVIEW.md` beside this file. Fix what fails before opening the PR. Say in the PR which named screens and states you checked, and which flow you walked, and attach or describe the screenshots. A design change with no screenshot and no state list is not finished.
