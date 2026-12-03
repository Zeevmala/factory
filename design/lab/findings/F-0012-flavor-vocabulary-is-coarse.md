---
id: F-0012
date: 2026-11-28
claim: Cartowolf fills Protomaps' 72 required flavor keys from 14 colours.
evidence: E1
experiment_ids: []
source_ids: [S-0008, S-0014]
review_by: 2027-05-28
---

Read at the source: the Protomaps `Flavor` interface has 72 required colour keys, among them tunnel and bridge sets and early and late pairs that crossfade by zoom, plus optional point-of-interest and land-cover blocks. Mapbox Standard exposes 22 colour options. The adapter maps all of Protomaps' keys onto 14 tokens, so tunnels look like buildings and every green is one green.

This is deliberate restraint for a data ground, and a real limit for the default flavor, where the map is the content. H-0015 proposes deriving the missing keys by rule. It is parked: the harness draws synthetic scenes, and this needs real tiles to measure.
