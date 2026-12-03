---
id: F-0011
date: 2026-11-28
claim: MapLibre GL JS 6.20 shapes Hebrew labels and draws text from local fonts with no glyph server and no right-to-left plugin.
evidence: E2
experiment_ids: [E-0007]
source_ids: [S-0010]
review_by: 2027-05-28
---

The rendered scenes set `text-font` and omit `glyphs`; mixed Latin and Hebrew place names draw correctly shaped and ordered, with halos, in headless Chromium. The changelog states the same: Hebrew and Arabic without the plugin from 6.9.0, which deprecates `setRTLTextPlugin`.

Use: a map app on MapLibre 6 does not load the RTL plugin. Version 6 is ESM-only and needs WebGL2; a page that loads it with a classic script tag goes blank. The recipes name IBM Plex faces; an app either serves glyphs for them or declares the font files, and the system bundles no italic, so water labels fall back to the browser's slant.
