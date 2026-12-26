An editorial card for explaining one idea with one figure: a flat ground, near-black or white ink, and an inset panel that holds a small gridded map or chart. For explainer sets, landing sections and social images. It is not app chrome and it never sits over a live map.

**You provide:** an index and a tag, a title that names the answer, one or two lines of lede, the figure panel with its title, grid and key, one large figure with its unit, and at most three stats as a `dl`.

- Pick the palette with a modifier: `cw-explainer` alone is paper; `--ember`, `--harbor`, `--bloom`, `--saffron`, `--sky`, `--pine`, `--lime`, `--wine`, `--lilac` are the others. A card does not follow the theme: it carries its own ground into light and dark pages.
- In a set, lead with paper and use each loud ground (ember, bloom, saffron, lime) once. Harbor, pine and wine are the dark cards: one in a phone view. Sky and lilac are the soft ones.
- Two pairs of grounds look alike to a colour-blind reader: saffron and lime, sky and lilac. Never place a pair side by side, and never let a ground carry meaning.
- Draw the figure only from `--cw-plate-*` tokens, on the panel they were tuned for:

  | Palette | Tokens | Panel | Use for |
  | --- | --- | --- | --- |
  | relief | `--cw-plate-div-relief-1` to `-7` | dark | change around a midpoint; name the midpoint |
  | kiln | `--cw-plate-seq-kiln-1` to `-7` | dark | amounts, low is dark |
  | harvest | `--cw-plate-seq-harvest-1` to `-7` | dark | amounts, low is dark |
  | frost | `--cw-plate-seq-frost-1` to `-7` | dark | amounts, low is dark |
  | moss | `--cw-plate-seq-moss-1` to `-7` | dark | amounts, low is dark |
  | tide | `--cw-plate-seq-tide-1` to `-4` | paper (harbor, pine, wine) | a neutral "none" and three ordered classes |
  | lagoon | `--cw-plate-seq-lagoon-1` to `-7` | paper | amounts, low is light |
  | thermal | `--cw-plate-div-thermal-1` to `-7` | paper | change around a midpoint; name the midpoint |
  | orchid | `--cw-plate-cat-orchid-1` to `-6` | dark | up to six categories, used in order |

- The key sits under the grid: `div.cw-explainer__ramp` with one `span` per step, low at the inline start, and `div.cw-explainer__scale` with the end values; or `ul.cw-explainer__key` with a `cw-explainer__swatch` per category, coloured with `--cw-swatch`.
- `cw-explainer__accent` colours one phrase of the title. Only paper, harbor, pine and wine have a second colour; on paper it holds 3:1, so use it at title size only.
- Wrap every number with a unit in `<bdi>`, as everywhere else.

**Do:** keep one idea per card. Say in the panel title what the grid shows and where it is from.

**Don't:** use a token ending in `-sampled`: those record the source colours and each fails a check named in its description. Don't put card colours on buttons, sheets or the map, or map data colours (`--cw-data-*`) in the panel. Don't set body text smaller than 15px on ember or pine, where ink reaches 5.9:1 and 6.3:1.
