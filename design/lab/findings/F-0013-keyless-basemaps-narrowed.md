---
id: F-0013
date: 2026-11-28
claim: CARTO's vector basemaps moved to the Protomaps schema and now need an API key.
evidence: E1
experiment_ids: []
source_ids: [S-0007, S-0015]
review_by: 2027-05-28
---

Read in the CARTO basemap-styles repository: the vector basemaps changed schema on 2026-10-21 and keyless access ended. For a static site with no server to hold a key, the basemaps that remain are the ones served as files: a Protomaps PMTiles extract on the site's own host, or VersaTiles.

Use: `brain/STACK.md` already says tiles are PMTiles read by range request. This is the reason not to design around a hosted, key-gated basemap as the only target.
