# Teams

Who owns what in this repository. Department ids match the check prefixes in `.factory/evals.sh`
and the release gate in the factory's `brain/playbooks/pm.md`.

| Department | Id | Owns | Release gate items | Where it shows |
|---|---|---|---|---|
| **Project management** | `pm` | The milestone, the release gate, the critical path, the owner's questions | All; signs off release | "Road to production" issue (`pm-report`), `.claude/agents/project-manager.md` |
| Development | `dev` | Code, build, tests | Gate, CI | `.factory/check.sh`, `dev.*` evals |
| QA | `qa` | Acceptance criteria, regression tests, the review checklist | Regression evals, review queue | `.factory/review-checklist.md`, `qa.*` evals |
| Data | `data` | Sources, licences, fetch and rebuild scripts, freshness | Data provenance | `data.*` evals, README attributions |
| Spatial | `geo` | CRS, geometry validity, coordinate order, units, extents | Spatial | `geo.*` evals |
| Design | `design` | The interface and the map: brand book, accessibility, phone and desktop layout | Design | `design.*` evals and screenshots, `docs/designs/` |
| Platform | `site` | Hosting, HTTPS, headers, size budget, uptime | Live | `site.*` evals |
| Model and evaluation | `ml` | The question an evaluation answers, the split, the baseline, the repeats, the model record | Result | `ml.*` evals, the result record. Empty for a project with no model |

The project manager does not build. It reads every department's evidence once a day, keeps the
"Road to production" issue current and asks the owner only what the owner alone can decide.
