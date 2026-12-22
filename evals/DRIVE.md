# Driving the app: `factory-drive/1`

A project's built site, run by an agent the same way every time. `bin/drive.mjs` opens it in headless
Chromium with the randomness seeded, the clock fixed or stepped by hand, a fixed position and no
network but the app's own origin and the fixtures you map. It plays the scenario files in
`.factory/scenarios/`, checks the app's state and text, takes screenshots, and
records one check per scenario in the evals file.

It exists so that an agent can check its own change by using the app, not only by reading tests:
"it built" and "the unit tests pass" say little about whether the map still opens on a phone.

```
node $FACTORY_EVALS/bin/drive.mjs --dir dist [--base /repo/] [--scenarios .factory/scenarios]
     [--kind regression|capability] [--repeat 2] [--only name] [--prefix qa.drive] [--shots dir] [--strict]
```

Without Playwright (`$EVALS_TOOLS` or `NODE_PATH`) or a built `index.html`, every scenario records
skip, which the release gate reads as unknown. A scenario file that does not parse records fail.

## What the driver pins down

| What | How | Why |
|---|---|---|
| Randomness | `Math.random` is mulberry32 from `seed` (default 1); `crypto.getRandomValues` and `randomUUID` too with `"crypto_seed": true` | The same seed gives the same jitter, IDs and shuffles, so a failure replays |
| Time | `clock.mode: "fixed"` pins `Date` at `clock.at` and lets timers run; `"manual"` stops all timers until a `tick` step | Animations, "tonight", "this month" and timeouts stop depending on when CI ran |
| Position | `geolocation` (lat, lon) with the permission granted | Locate buttons work without a device |
| Network | Only the local origin. `network.fixtures` maps a URL glob to a file in the scenario's folder; `network.allow` lets a host through; everything else is aborted and listed | Tiles, APIs and analytics can't make a run flaky or slow, and you see what the app tried to reach |
| Motion | `prefers-reduced-motion: reduce`, service workers blocked | Screenshots settle |
| Errors | Any console error, page error or failed local request fails the step that was running (`console.allow` takes a regex list for known noise) | A run that "passed" while throwing is not a pass |

The page sees `window.__FACTORY__ = { seed, scenario, clock }`. An app can expose its state for
`state` and `until` steps by adding, only when that flag is there:

```js
if (window.__FACTORY__) window.__factory = { state: () => store.getState() };
```

Return plain JSON. Keep it small: the parts a person would check by looking (phase, selection,
counts, the route's ends, the map's centre and zoom).

## A scenario

```json
{
  "schema": "factory-drive/1",
  "name": "find-midpoint",
  "description": "Two people in Tel Aviv and Haifa get a midpoint near Hadera.",
  "kind": "regression",
  "viewport": "phone",
  "seed": 7,
  "clock": { "at": "2026-06-21T09:00:00Z", "mode": "fixed" },
  "geolocation": { "latitude": 32.0853, "longitude": 34.7818 },
  "network": { "fixtures": { "https://api.example.com/route*": "route.json" } },
  "steps": [
    { "wait": ".maplibregl-canvas" },
    { "fill": ["#from", "Tel Aviv"] },
    { "click": "role=button[name='Find']" },
    { "until": { "result.point": { "near": [34.92, 32.43], "within_m": 3000 } } },
    { "expect": { "selector": "[data-testid=result]", "text": "Hadera" } },
    { "screenshot": "result" },
    { "autopilot": { "actions": 25 } }
  ]
}
```

Fields: `path` (default `/`), `viewport` (`phone` 390×844, `desktop` 1440×900, or `{width, height}`),
`locale` (en-US), `timezone` (UTC), `timeout` per step (10000 ms), `kind` (from the file, else `--kind`, else `regression`),
`console.allow` (regexes for known console noise), `network.allow` (host globs let through).

Steps, one key each, with an optional `note` and `timeout`:

- `goto` path; `wait` selector (or `{selector, state}`); `click` selector, `fill [selector, text]`, `press key` or `press [selector, key]`
- `tick` ms: move the clock (needs `clock`)
- `expect` selector, or `{selector, text?, count?, visible?}`: `text` is a regex, `count` a number or matcher
- `state {path: value | matcher}`: read `window.__factory.state()` once
- `until {...}`: the same, polled until it holds or the step times out
- `screenshot` name: saved as `<prefix>.<scenario>.<name>.png` beside the trace; give it a `timeout` when the app renders slowly in software WebGL (the default is 30 s)
- `autopilot {actions, seed?, selector?, settle?}`: press seeded random controls; skips `[data-factory-skip]`, disabled controls, off-site links and controls an overlay covers; picks a random enabled option in a `select`. It fails on the first error and names the path of presses that led there

Matchers: `eq`, `gt`, `gte`, `lt`, `lte`, `between [a,b]`, `match` (regex), `length`, `type`,
`exists`, and `near [lon, lat]` with `within_m` (haversine; the error says when lat and lon look swapped).

## Checks it records

- `qa.drive.<name>`: the scenario passed on every run. Evidence names the first failing step, or the
  steps, seed and clock, plus any off-site hosts it blocked and the trace file.
- `qa.drive-deterministic` (with `--repeat 2` or more): every passing scenario saw the same states,
  texts and autopilot path each run. Capability by default: a promotion to regression is a decision,
  like any other rule here (observe, then enforce).

## Where scenarios live

- `.factory/scenarios/`: the owner's. Protected like the rest of `.factory/`; a build run can't
  change them, so they stay a fixed check on its work.
- `scenarios/`: the agent's own, added while it works on a change. Run with
  `--kind capability --prefix qa.drive-own`, so they report but don't block until the owner moves one
  into `.factory/scenarios/`.

Every top-level `*.json` in a scenarios folder is read as a scenario, and one that does not parse records fail. Keep fixtures in a subfolder (`.factory/scenarios/fixtures/`) and map them by that relative path. A basemap fixture is usually a style with only a background layer, or a TileJSON with empty tiles; leave `vector_layers` out of such a TileJSON, or MapLibre rejects every style layer's `source-layer` with a console error.

Start each project with two or three scenarios that mirror its smoke test (the first screen draws,
the main action works with a fixture, one error path), then an autopilot run.
