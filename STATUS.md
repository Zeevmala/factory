# Project status

Generated 2026-12-19T09:09:24Z by `status/sweep.py`. 10 repositories, 18 open pull requests, 0 waiting for you.

| Repository | Health | Scorecard | Audit | CI | PRs | Issues | Waiting | Commits 7d / 30d | Last push |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [3D-hydrology](https://github.com/Zeevmala/3D-hydrology) | failing | A (96) | – | failing | 1 | 0 | 0 | 6 / 6 | 2026-12-15 |
| [3D](https://github.com/Zeevmala/3D) | ok | D (57) | – | passing | 1 | 0 | 0 | 10 / 10 | 2026-12-18 |
| [bike-nav](https://github.com/Zeevmala/bike-nav) | ok | C (67) | – | passing | 2 | 3 | 0 | 2 / 38 | 2026-12-15 |
| [darkmap](https://github.com/Zeevmala/darkmap) | ok | C (74) | C* (2026-12-08) | passing | 1 | 3 | 0 | 2 / 13 | 2026-12-15 |
| [factory](https://github.com/Zeevmala/factory) | ok | C (67) | – | passing | 5 | 0 | 0 | 6 / 46 | 2026-12-19 |
| [meet-me-halfway](https://github.com/Zeevmala/meet-me-halfway) | ok | A (90) | B* (2026-12-08) | passing | 2 | 3 | 0 | 2 / 9 | 2026-12-19 |
| [solelot](https://github.com/Zeevmala/solelot) | ok | A (96) | B+* (2026-12-08) | passing | 1 | 3 | 0 | 2 / 99+ | 2026-12-15 |
| [surfs-up](https://github.com/Zeevmala/surfs-up) | ok | B (87) | B+* (2026-12-08) | passing | 2 | 3 | 0 | 2 / 8 | 2026-12-15 |
| [world-population-globe](https://github.com/Zeevmala/world-population-globe) | ok | B (77) | B* (2026-12-08) | passing | 3 | 3 | 0 | 2 / 16 | 2026-12-17 |
| [Zeevmala](https://github.com/Zeevmala/Zeevmala) | ok | – | – | none | 0 | 0 | 0 | 4 / 6 | 2026-12-15 |

## Departments

**3D-hydrology**

- scorecard, factory: A (100)
- scorecard, delivery: B (80): missing CI passing on the default branch
- scorecard, quality: A (100)
- scorecard, momentum: A (100)
- scorecard, design: A (100)

**3D**

- scorecard, factory: F (0): missing caller workflow, gate .factory/check.sh, setup and tool list, review checklist, project brain, design documents, CLAUDE.md
- scorecard, delivery: B (80): missing dependency updates automated
- scorecard, quality: B (80): missing tests
- scorecard, momentum: A (100)
- scorecard, design: F (25): missing Cartowolf tokens, web app manifest, icons

**bike-nav**

- scorecard, factory: A (100)
- scorecard, delivery: B (80): missing dependency updates automated
- scorecard, quality: B (80): missing licence
- scorecard, momentum: B (75): missing no pull request open over 14 days
- scorecard, design: F (0): missing Cartowolf tokens, web app manifest, icons, self-hosted fonts

**darkmap**

- scorecard, factory: A (100)
- scorecard, delivery: D (40): missing deploy target configured, live URL on the repository, dependency updates automated
- scorecard, quality: B (80): missing licence
- scorecard, momentum: A (100)
- scorecard, design: D (50): missing web app manifest, icons
- audit of 2026-12-08 at `4e72d45`, the branch has moved since:
  - cartography_ux: B-. Token-only night basemap and a legend with units; web/src/design is copied from an unmerged factory branch; style.css has no @media rule.
  - web_app: B. ruff, strict mypy, 37 pytest and 20 vitest tests and the build pass; no ESLint, no render test.
  - platform_delivery: D. Only ci.yml; no deploy workflow, CSP, favicon or LICENSE; one 1.2 MB chunk.
  - data_pipeline: D. A typed model library and a synthetic fixture; no VNP46A4 reader, CLI, calibration or validation code.
  - spatial_quality: B+. Great-circle distances, true pixel areas, antimeridian and polar rows tested; no property tests.
  - factory_adoption: D. check.sh, designs and brain present; caller, setup.sh, allowed-tools.txt and review-checklist.md missing.
  - project_mgmt: C. Milestones M0 to M5 written; M0 done; blocked on an Earthdata token and the Cartowolf branch merge.
  - next: VNP46A4 reader, mosaic and masking for one region
  - next: Calibration and validation report against SQM data
  - next: Connect the factory caller; merge the night flavor into the factory
  - next: Pages deploy that refuses a synthetic archive
  - next: Mobile layout, ESLint, one render test

**factory**

- scorecard, delivery: D (40): missing deploy target configured, live URL on the repository, dependency updates automated
- scorecard, quality: C (60): missing licence, lint or type configuration
- scorecard, momentum: A (100)

**meet-me-halfway**

- scorecard, factory: A (100)
- scorecard, delivery: A (100)
- scorecard, quality: A (100)
- scorecard, momentum: A (100)
- scorecard, design: D (50): missing Cartowolf tokens, self-hosted fonts
- audit of 2026-12-08 at `19db6d9`, the branch has moved since:
  - cartography_ux: B-. en/he key parity 83/83 and jsx-a11y lint; no Cartowolf tokens, 60 hand-written colours by check-colors.mjs; legal pages English only.
  - web_app: A-. eslint, prettier, tsc, 682 unit tests and the build pass; e2e and rules tests not run.
  - platform_delivery: B. web.yml covers lint to deploy with CSP and HSTS in firebase.json; main red since 2026-12-02 on npm audit (websocket-driver 0.8.0), so no deploy can run.
  - data_pipeline: n/a. No datasets; runtime GPS and live API calls.
  - spatial_quality: A-. 3D-vector centroid, haversine, antimeridian and pole tests; sphericalMidpoint returns lng 185 across the antimeridian (unused in production).
  - factory_adoption: D. Nothing on main; the caller and .factory sit in draft PR #115, open since 2026-11-12 and missing statuses: write.
  - project_mgmt: B. Five merges 11-25 to 12-02 and a store design draft; no open issues; a green fix branch with no pull request.
  - next: Bump websocket-driver to 0.8.3 in apps/web/package-lock.json
  - next: Open a pull request for the green fix branch
  - next: Refresh and merge PR #115
  - next: Cartowolf tokens and the --live-gray contrast
  - next: Stored destination and wake lock (store-beta slices)

**solelot**

- scorecard, factory: A (100)
- scorecard, delivery: B (80): missing dependency updates automated
- scorecard, quality: A (100)
- scorecard, momentum: A (100)
- scorecard, design: A (100)
- audit of 2026-12-08 at `f2222dd`, the branch has moved since:
  - cartography_ux: B+. Hebrew RTL, skip link, ARIA, reduced motion and 44 px targets in style.css; cartowolf/tokens.css is 194 lines behind design/dist.
  - web_app: B+. Gate passes in 12.7 s; 106 node tests, 224 and 121 browser checks, 3572 locations valid; app.js is one 1,752-line untyped script.
  - platform_delivery: C+. Solid PWA, vendored Leaflet, tight meta CSP; no CI at all, so every push deploys ungated; no HTTP security headers, robots.txt or 404 page.
  - data_pipeline: B. scraper.js has save guards, overrides and 32 validator checks; refresh is manual, data fetched 2026-11-28; a refresh fails gate step 9 on data_meta.json.
  - spatial_quality: B+. Haversine checked (Tel Aviv to Jerusalem 53.89 km); bounds validated in scraper and app.
  - factory_adoption: C. .factory, designs, brain and cartowolf present; no .github/workflows, so no caller, no factory labels and no gate in CI.
  - project_mgmt: B-. Five pull requests merged 11-23 to 12-02; no open tickets and no written next milestone.
  - next: Add CI for the gate and the factory caller
  - next: Vercel launch: vercel.json headers, .vercelignore, URLs, cache bump
  - next: Weekly data refresh by pull request
  - next: Retire the Pages origin with a redirect and a self-unregistering worker
  - next: Update the Cartowolf copy and remap the pin colour

**surfs-up**

- scorecard, factory: A (100)
- scorecard, delivery: B (80): missing dependency updates automated
- scorecard, quality: B (80): missing licence
- scorecard, momentum: A (100)
- scorecard, design: B (75): missing web app manifest
- audit of 2026-12-08 at `73cfceb`, the branch has moved since:
  - cartography_ux: B. Basemap built from tokens with 16 passing contrast and colour-vision tests; English only; the Cartowolf copy is the v1 release, one major version behind main.
  - web_app: A-. npm ci, typecheck, lint, 57 tests and build pass; strict TypeScript; no ESLint or DOM tests; src/main.ts ships window.__map.
  - platform_delivery: B. pages.yml runs the gate then deploys; no CSP, no LICENSE file, og:image is relative; live URL not verified.
  - data_pipeline: B. Every generated file has a script and a credited source; the network build scripts are manual.
  - spatial_quality: B+. Great-circle maths holds to 1.3e-6 m over 200,000 seeded round trips; no property tests; 21 of 131 breaks have a sea share under 0.2 in data/windows.json.
  - factory_adoption: A-. Caller and .factory match the v1 release; the caller lacks statuses: write, which the main review workflow needs.
  - project_mgmt: C. One commit, no tickets or milestones; six follow-up slices exist only as prose in docs/designs/2026-12-02-surf-map.md.
  - next: File the six follow-up slices as tickets
  - next: Add statuses: write to the caller before v1 moves
  - next: LICENSE, absolute og:image, CSP, drop window.__map
  - next: Coast check against Natural Earth in the gate
  - next: fast-check property tests for the spherical maths

**world-population-globe**

- scorecard, factory: A (100)
- scorecard, delivery: B (80): missing dependency updates automated
- scorecard, quality: B (80): missing licence
- scorecard, momentum: B (75): missing no pull request open over 14 days
- scorecard, design: D (50): missing Cartowolf tokens, self-hosted fonts
- audit of 2026-12-08 at `fc1f0dc`, the branch has moved since:
  - cartography_ux: B. log1p density on one domain with a truthful legend, keyboard and mobile handled; no Cartowolf tokens; no OSM credit for Nominatim.
  - web_app: A. typecheck, lint, 382 tests and build pass; render gate on every pull request.
  - platform_delivery: B. CI and Pages deploy with a live check; no CSP, Dependabot or LICENSE file; npm audit shows 30 advisories.
  - data_pipeline: B. Reproducible DuckDB scripts and a data gate that reads every tile; 686 MB of tiles committed to git; refresh is manual.
  - spatial_quality: B. Global total conserved across H3 r4 to r8; 18 antimeridian cells in overview.parquet store a wrong longitude; density divides by nominal cell area.
  - factory_adoption: D. No caller, .factory or project brain; a separate PROMPT.md and specs/TODO.md loop is in place.
  - project_mgmt: B. Active, but only on PR #4 (39 commits ahead); main unchanged since 2026-11-25.
  - next: Review and merge PR #4
  - next: Move the r7 and r8 tiles out of git
  - next: Adopt the factory caller and retire the separate loop
  - next: LICENSE, OSM credit, CSP, npm audit fix
  - next: Scheduled freshness check

## Why

**3D-hydrology** (failing)

- workflow 'uv in /pipeline - Update #1789505693' last ended in failure

Health: `failing` = a workflow's latest run on the default branch failed; `attention` = something carries a label that waits for you; `stale` = no push for more than 45 days. Scorecard: counted by the sweep (pieces present, numbers moving), A to F. Audit: judged by an orchestrator run that read the code; `*` means the branch has moved since. Public repositories only; private ones are left out on purpose.
