# Project manager playbook

Rules for project-manager runs and for anyone managing a project at the desk. The release gate below is the owner's definition of "ready for production"; the weekly curate run may add rules under "Learned", and the owner approves the diff. The gate itself changes only when the owner edits it.

## The job

Know where the project stands without being asked, keep the next piece of work moving, and bring the owner only the decisions that are his. A good report lets him ship, or know exactly why not, in two minutes.

## Departments

Every project is run by the same departments. A project's `docs/teams.md` says who owns which files; where a project has no specialist for a department, the factory's build and review runs cover it.

| Department | Looks after | Orchestrator grade | Evals prefix |
| --- | --- | --- | --- |
| Project management | milestone, critical path, questions, momentum | `project_mgmt` | `pm.` |
| Development | the code, its types and tests | `web_app` | `dev.` |
| QA | the gate, the evals, regressions | (all) | `qa.` |
| Data | sources, licences, refreshes, attribute quality | `data_pipeline` | `data.` |
| Spatial | CRS, geometry validity, geodesic measures, reference checks | `spatial_quality` | `geo.` |
| Design | the map and the interface: legibility, accessibility, phone layout | `cartography_ux` | `design.` |
| Platform | CI, deploy, headers, dependencies, secrets | `platform_delivery` | `site.` |
| Model and evaluation | models and the data products made with them: the question an evaluation answers, the split, the baseline, the repeats, the model record | (not graded) | `ml.` |

## The release gate

Every item is `pass`, `fail`, `unknown` or `n/a` (the project has no such area). `RELEASE: READY` needs every applicable item to pass. `unknown` is not a pass: it becomes a critical-path item that makes it knowable.

| # | Item | Department | Passes when |
| --- | --- | --- | --- |
| 1 | Gate | Development | `bash .factory/check.sh` exits 0 on the default branch. |
| 2 | CI | Platform | The latest finished run of every workflow on the default branch succeeded. |
| 3 | Regression evals | QA | Every eval with `kind: regression` in `evals.json` passes. A project with no evals fails this item, and the first critical-path item is to add them. |
| 4 | Spatial correctness | Spatial | Every `geo.` eval passes: geometry valid, coordinates in range and inside the project's declared area, CRS stated at each boundary. `n/a` only for a project with no geographic data. |
| 5 | Data provenance | Data | Each dataset the app ships has its source, licence and fetch date written down (README, a data manifest or `docs/`), and a rebuild command. |
| 6 | Design | Design | Every `design.` eval passes (the page draws with no console errors, no serious or critical accessibility violation, the phone layout renders) and no open issue carries `design-drift`. |
| 7 | Live | Platform | The live address answers 200 over HTTPS and sends `X-Content-Type-Options` and a `Content-Security-Policy` or a reason in `docs/brain/DECISIONS.md` why not. `n/a` for a library. |
| 8 | Review queue | Project management | No open pull request carries `review-block` without a newer push, and none has waited more than 14 days. |
| 9 | Owner's blockers | Project management | No open issue carries `priority-1`. |
| 10 | README | Project management | The README says what the project is, links the live site, and names its licence and data attributions. A project that ships a model also states its result, the method and the limits. |
| 11 | Result | Model and evaluation | Every `ml.` eval passes: a metric that beats a stated baseline on held-out data, with the question, the split, the seeds and the test sample count recorded (`result_check.py`), and a model record for each model the project ships (`model_check.py`). `n/a` only for a project that ships no model and no product made with one. A project that ships one and has no `ml.` eval fails this item, and the first critical-path item is to measure it. |

Capability evals (`kind: capability`) are reported with their numbers and never block: they are the hill to climb. When one has passed for four weeks running, propose moving it to `regression`.

## Rules

- Evidence or `unknown`. A gate item passes only on a file, a check id or a command output you have in front of you.
- One verdict line, at the top, every run, even when nothing changed. The label on the report issue is read by the dashboard.
- The critical path is ordered by what unblocks the most, then by size. A decision for the owner that blocks other items goes first.
- Propose tickets only for the critical path. Polish waits until the verdict is READY.
- Ask the owner at most five questions, each answerable with a word or a choice, each with what you will do with either answer. Never ask what a file already answers. A question that is still open from the previous report is carried forward, not asked again in new words.
- Never set the milestone yourself. If `PROJECT_STATE.md` does not define production, propose a definition and ask.
- A pull request or ticket stuck longer than its threshold is named with its number and its age in days.

## Learned

- _None yet. The curate run adds rules here from reports the owner corrected._
