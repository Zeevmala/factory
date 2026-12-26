# Evals

Two layers, one idea: "works" is something measured, not something an agent says.

| Layer | What it grades | Where it runs | Who reads it |
|---|---|---|---|
| **Project evals** | Each project: geometry, rasters, data, build, size, the page as a visitor sees it, a model's result | `.factory/evals.sh` in the project, daily in `pm.yml` | The project manager, as release gates |
| **Factory evals** | The factory's own agents: does the reviewer catch planted bugs, does the PM call a release right | `evals/factory/`, in `evals.yml` on prompt changes and weekly | You, before a prompt change merges |

Both follow Anthropic's [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents): code graders first, tasks drawn from real failures, regression evals that must stay near 100 % and capability evals that start low, several trials because agents are not deterministic, and transcripts kept so a failure can be read rather than guessed at.

## Project evals

A project opts in by adding `.factory/evals.sh` (templates in `profiles/node` and `profiles/python`; `Add-FactoryRepo.ps1` copies them). Each line records one check into `$EVALS_OUT` with a tool from `evals/bin/`. Unattended build runs cannot edit the script, so the loop never grades itself.

### The contract: `factory-evals/1`

```json
{
  "schema": "factory-evals/1",
  "project": "bike-nav",
  "commit": "3f2c…",
  "generated_at": "2026-12-13T05:41:00Z",
  "checks": [
    { "id": "geo.depots", "department": "geo", "kind": "regression", "status": "pass",
      "value": 0, "threshold": "0 errors", "evidence": "412 features, all inside 34.2,29.4,35.9,33.4" }
  ]
}
```

- **id** starts with a department: `pm`, `dev`, `qa`, `data`, `geo`, `design`, `site`, `ml`. The PM gates on the department prefix, so `geo.*` is the Spatial gate, `design.*` the Design gate and `ml.*` the Result gate.
- **kind**: `regression` must keep passing and blocks a release when it fails. `capability` is a target you are climbing; it is reported, never blocks, and the PM proposes promoting it to regression after four weeks of passing.
- **status**: `pass`, `fail` or `skip`. A skip is not a pass, and a file with no checks is not passing.

### Tools

| Tool | Records |
|---|---|
| `geo-check.mjs --id geo.x --file f.geojson --bbox minLon,minLat,maxLon,maxLat` | Coordinates that are numbers and in range, not projected, not lat/lon swapped (outside the box but inside it when swapped), inside the box; rings closed, ≥ 4 positions, non-zero area; no null geometry; no non-WGS84 `crs` member. Winding order is a warning (RFC 7946 says *should*). Self-intersection is not checked; use `shapely`'s `is_valid` in a `run-check` for that. Also reads CSV-like arrays of records with `--lat-field`/`--lon-field`. |
| `run-check.mjs --id x -- cmd …` | Pass when the command exits 0. Wraps existing tests (golden routes, tier totals, pytest markers). |
| `budget-check.mjs --id site.x --dir dist --ext .js,.css --max-kb 500` | Gzip total of what a visitor downloads. |
| `page-check.mjs --dir dist --base /repo/ --prefix design.home --wait-for canvas` | Serves the build, opens it at phone (390×844) and desktop (1440×900) size and records three checks: `.console-clean`, `.a11y` (axe, WCAG 2.2 A/AA, serious or critical) and `.map-visible` (the `--wait-for` element fills ≥ 50 % of the width and 40 % of the height, which catches a map that renders at 0 px). Screenshots go to `$EVALS_SCREENS` and travel with the PM report. Records skip when Playwright is not installed. |
| `drive.mjs --dir dist --scenarios .factory/scenarios --repeat 2` | Plays scenario files against the build in Chromium with a seeded `Math.random`, a fixed or hand-stepped clock, a fixed position and no network but fixtures, checking the app's state (`window.__factory.state()`), text and console. Records `qa.drive.<scenario>` and, with `--repeat`, `qa.drive-deterministic`. An `autopilot` step presses seeded random controls and names the path that broke. Contract and examples: [DRIVE.md](DRIVE.md). |
| `record.mjs --id x --status pass --value n --threshold "…"` | Any number you computed yourself. |
| `evals-report.mjs [file] [--strict]` | Markdown table; `--strict` exits 1 on a regression miss. |
| `python3 py/raster_check.py --id geo.x --file f.tif --crs EPSG:32636 --bbox minLon,minLat,maxLon,maxLat [--classes 0,10,20] [--cog]` | One raster: it has a CRS (the one named), declares nodata, lies inside the box, holds data, has no unmasked NaN; with `--classes`, only the legend's codes, which catches a class raster resampled with anything but nearest neighbour; with `--cog`, tiling and overviews. Needs rasterio; records skip without it. |
| `python3 py/result_check.py --id ml.result --file result.json` | A model's result record (below): the split answers the question asked, a random split never passes, at least three seeds, and the mean beats the stated baseline by the margin and by more than twice the standard error. |
| `python3 py/model_check.py --id ml.model --file model.json` | A model record, a STAC Item with the [Machine Learning Model extension](https://github.com/stac-extensions/mlm): the fields the extension requires, bands and value scaling for every input, and a model asset that is an address with a checksum. Not the extension's full JSON Schema. |

Run locally: `FACTORY_EVALS=../factory/evals bash .factory/evals.sh && node ../factory/evals/bin/evals-report.mjs`.

### A model's result

A page is done when it is live. A model is done when a number on data it has not seen beats the simple method it replaces, and four things decide whether that number means anything:

- **The question.** A score answers one question, and the split has to match it. *How does the model do somewhere it has not seen?* needs whole areas held out (`spatial-block`). *How accurate is this map over its own area?* needs reference points drawn by probability sampling (`probability-sample`); a blocked split does not answer it. *Did it change?* needs the sets separated in time (`temporal`, `spatial-temporal`).
- **The leak.** Neighbouring pixels look alike. Split them at random and the model has seen the answer next door, so the score measures memory of a place. A `random` split never passes.
- **The baseline.** A classifier that does not beat a spectral index with a threshold is not a result. The record names the baseline and its score on the same test set.
- **The noise.** Training has randomness, so one run cannot tell a gain from luck. The record carries one value per seed, and the gain has to exceed the margin the project set and twice the standard error of the difference. That second test is a rule of thumb, not a significance test.

The project writes the record when it evaluates, and `result_check.py` judges it:

```json
{
  "schema": "factory-result/1",
  "task": "water and land, 10 m",
  "question": "transfer",
  "dataset": { "name": "coast-chips-v2", "uri": "https://example.org/coast-chips-v2.parquet", "checksum": "sha256:…" },
  "split": { "method": "spatial-block", "detail": "25 km blocks, 20 % held out", "test_samples": 1840 },
  "metric": { "name": "f1", "higher_is_better": true, "margin": 0.01 },
  "baseline": { "name": "NDWI threshold", "value": 0.871 },
  "runs": [ { "seed": 1, "value": 0.912 }, { "seed": 2, "value": 0.909 }, { "seed": 3, "value": 0.915 } ]
}
```

The checker reads what the record says; it does not retrain anything. The honesty of the record rests on the same rule as the rest of the factory: the script that writes it runs from the default branch, where an unattended build cannot edit it, and the test set is read once. Tests for the Python tools: `python3 -m unittest discover -s evals/py -p 'test_*.py'`.

## Factory evals

Golden tasks for the agents whose judgement the owner relies on most.

- `evals/factory/review/<task>/`: a small repo with a real diff, a ticket and a checklist. Five must be blocked for a planted reason (lat/lon swapped, degrees used as metres, a test weakened to pass, a committed secret, an acceptance criterion missed) and two clean changes must pass, so over-blocking fails too. The grader reads `VERDICT:` and checks that the reason appears under `## Blocking`, not just anywhere.
- Six more reviewer tasks are geospatial Python, where a wrong answer still looks right and the planted change ships with tests that pass: a zonal mean read from the one cell under the polygon's centroid, a class raster resampled bilinearly, chips split at random beside the neighbours they overlap, a datum change left to the library's default pick, normalisation statistics taken from every row before the split, and one clean blocked split that must pass. They start as `capability`: nobody has seen the reviewer meet them yet.
- `evals/factory/pm/<task>/`: the PM's inputs for one situation (a geometry failure, a PR stuck in review for 19 days, no evals at all, no milestone, everything green, and a model whose README quotes a score nothing measured) and the right verdict, the facts the report must name and the most questions it may ask.

`evals.yml` runs every task 2 times by default (`FACTORY_EVAL_TRIALS`, 1 to 5), with the prompts and playbooks of the pull request under test. The factory checkout is moved out of the workspace before the agent starts, so the agent cannot read the expected answers. The summary reports, per task, pass@k (it got it right at least once) and pass^k (it got it right every time). **A regression task must pass every trial**; that is what "the reviewer reliably catches a lat/lon swap" means. Capability tasks are reported only. The summary is posted on the pull request and each trial's output is kept as an artifact for 30 days.

### Adding a task

Add a task when an agent gets something wrong in a real project: that failure, reduced to the smallest repo that shows it, is the best eval you will get. Give it `task.json` with `expect` (`BLOCK`/`PASS` or `READY`/`BLOCKED`), `kind` and `must_mention` (a regex for the reason). Start a new behaviour as `capability`; promote it to `regression` once it passes reliably. `diff.patch` is `git diff` from the state before the change to `repo/`, so that it undoes cleanly from `repo/`; a grader test checks that, and checks that a sentence blocking for something else does not match `must_mention` (a pattern that matches the file's own name matches every finding). Watch for saturation: when every task passes every trial for a month, the suite has stopped telling you anything, and harder tasks belong in it.

Grader tests: `node --test evals/test/*.test.mjs`.

## How the PM reads it

The release gate in `brain/playbooks/pm.md` lists eleven items. Four come straight from here: *Regression evals pass* (no evals file is a fail, not a pass), *Spatial* (`geo.*`), *Design* (`design.*`, plus the screenshots) and *Result* (`ml.*`, for a project that ships a model). The rest come from the gate script, CI, the live site, the review queue, issues and the README. The PM writes `RELEASE: READY` only when every item passes with evidence; anything unknown is blocked, with the question that would settle it.
