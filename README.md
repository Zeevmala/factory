# Factory

One central repository that builds tickets for all your projects. You approve designs and merge pull requests; unattended runs on GitHub's runners do the building and a first review in between. Each project holds one small caller workflow and its own gate script, so a fix here reaches every project at once.

Every run reads a shared brain (`brain/`: facts, voice, principles, decisions, playbooks) and leaves what it learned in the project's `docs/brain/`. Once a week a curate run turns the week's lessons, failures, reviews and costs into a dated digest and updated playbooks, and opens a pull request for you to approve.

## Layout

```
.github/workflows/   build.yml, review.yml, drift.yml,  reusable workflows (all the logic)
                     pm.yml                             the daily project manager in each project
                     evals.yml, evals-tools.yml         the factory's own agent evals; their tool tests
                     curate.yml                         weekly loop; runs in this repo only
                     lab.yml, design.yml                the design lab's weekly cycle; the design system's checks
prompts/             build.md, review.md, drift.md, pm.md,  what each run is told
                     curate.md, orchestrate.md,
                     lab-scout.md, lab-experiment.md
scripts/             brain-views.mjs                    compiles the lessons index and decisions in force per run
                     tier.sh                            decides whether a scheduled agent runs in a project
brain/               facts, voice, principles,          shared context every run reads
                     decisions, playbooks, digests
profiles/            node/, python/                     starting gate and eval files per stack
evals/               lib/, bin/, py/, factory/          project eval tools and contract; golden tasks for the agents
skills/              cartowolf-design/                  interface craft skill and design review rubric
status/              sweep.py, dashboard.py             daily status of every public repo; dashboard rows
caller/              files copied into each project
design/              Cartowolf design system and its lab        see design/README.md, design/lab/README.md
Deploy-Factory.ps1   publish or update this repository
Add-FactoryRepo.ps1  connect one project
```

A connected project gets `.github/workflows/factory.yml` (the caller), `.factory/` (`check.sh`, `setup.sh`, `evals.sh`, `allowed-tools.txt`, `review-checklist.md`), `docs/designs/`, `docs/brain/` (`DECISIONS.md`, `lessons/`), `docs/teams.md`, a `project-manager` agent in `.claude/agents/`, and a block in `CLAUDE.md`.

## How a ticket moves

```
you, locally                         GitHub Actions                                   you
/egm:egm-brainstorm, -draft, -review
approved doc -> docs/designs/
/mattpocock-skills:to-tickets
label ready-for-agent ──▶ pick     claim the next unblocked ticket
                          build    agent builds test-first; gate runs      (read-only token)
                          publish  clean runner: scan, push, open PR       (write token, runs no project code)
                          review   new runner, sees diff + ticket only ──▶ review-pass / review-block ──▶ merge
```

Merging closes the ticket and unblocks the ones behind it; a sweep every four hours picks them up. A weekly run compares `docs/designs/` with the code and keeps one `design-drift` issue current.

## The brain and the loop

```
brain/ (this repo, main)  ──read by──▶  build and review runs  ──▶  PR adds docs/brain/lessons/<date>-issue-N.md
        ▲                                                                       │ you merge
        │ you merge                                                              ▼
curate PR: digests/<week>.md + playbooks  ◀── Friday curate run reads every project's week:
                                                lessons, run and review comments, your comments,
                                                merged / rejected / to-human, cost per run
```

- **What runs read.** Build runs read `FACTS.md`, `PRINCIPLES.md`, `STACK.md`, `playbooks/build.md`, and `VOICE.md` before writing prose; reviewers read `PRINCIPLES.md`, `STACK.md`, `FACTS.md` and `playbooks/review.md`. Build runs also search past decisions and lessons for the ticket's key terms before they design anything. Runs read `brain/` from `main`, so a merged brain change is live at once; prompts and workflows still release through `v1`.
- **Facts file.** A run may state a fact about you or a project only if it is in `FACTS.md` or provable from the code. The reviewer blocks unsupported claims.
- **Compiled views.** Append-only logs are cheap to write and slow to read, and a lesson named `2026-11-20-issue-12.md` says nothing about its subject. So each build and review run starts with two generated files in `.factory-run/`: `lessons-index.md` (date, ticket, tags, rule and path of every lesson in the project) and `decisions-current.md` (shared and project decisions with `(replaces …)` clauses applied; a replacement that does not identify one entry is listed for you, never guessed, and the reviewer reports the pull request that adds one). A project entry may replace a shared decision for that project only when the ticket asks for it; the reviewer reports any other override. If the views cannot be built, the run carries on from the raw logs and the pull request description says so. They are rebuilt every run by `scripts/brain-views.mjs`, with no model involved, and never committed. To read them yourself: `node scripts/brain-views.mjs --out views --shared brain/DECISIONS.md --project C:\dev\<repo>\docs\brain\DECISIONS.md --lessons C:\dev\<repo>\docs\brain\lessons`.
- **Observe, then enforce.** A new review rule starts under observation: the reviewer lists its hits under "Observed" and the verdict ignores them. The Friday digest counts how often each observed rule fired and what you did about it, and recommends promote, keep or drop. You promote a rule by moving it to "What blocks" in `prompts/review.md`, or by deleting `(observe)` from a checklist item. Observed now: an ambiguous `(replaces …)` clause, a shared-decision override the ticket did not ask for, the property-test item in both profile checklists, and five items of the Python checklist (a named datum operation, the question before the split, a baseline with repeats, a test set read once, a model record).
- **Append-only, dated.** Lessons are one file each with the date in the name, so concurrent PRs never conflict, and start with YAML frontmatter (`date`, `ticket`, `tags`) so they can be searched by tag and opened in Obsidian. A build PR that edits or deletes an existing brain entry gets a warning in its description, and the reviewer blocks it.
- **Cost per job.** Every run and review comment carries its cost (API-equivalent USD) and turn count, plus a machine-readable `<!-- factory-cost -->` line. The digest totals them per project and per merged ticket.
- **Curate.** Fridays 06:37 UTC, or by hand from the Actions tab. The agent runs with a read-only token and may edit only `brain/playbooks/` and `brain/digests/`; a separate job applies the patch only if every path is a plain Markdown file under those two folders. Facts, voice, principles, stack and decisions change only when you edit them. It reads public projects only; a private one shows up as unreadable in the digest.
- **A skeptic before approval.** At your desk, the `design-skeptic` agent reads a design cold (the doc, the code, the brain, not the conversation that produced it) and appends up to five ranked challenges to the doc, each with the cheapest check and an `_open_` resolution. You resolve them in the doc; a build run treats an open challenge on its slice as a question. Order bugs (presence, sync, reconnects, timers) get a model-based test, a manual-clock scenario or a TLA+ spec, chosen by `brain/playbooks/state-machines.md`.
- **Private context stays out.** This repo is public. Customer data, private numbers and your personal notes go in a private repository that runs do not read.

## The design system and its lab

`design/` holds Cartowolf, the cartographic design system every map app the factory builds draws from: tokens, basemap flavors, data palettes, MapLibre recipes and the checks that hold them together. Build and review runs receive its brand book with the brain, and apply it where a project uses the system.

`design/lab/` is a second brain, for one question: what makes a map good, and how do we know? It has what the first brain lacks, an evaluator.

```
PROGRAM.md (you) ─▶ scout ─▶ experiment ─▶ measure ─▶ publish ─▶ pull request ─▶ you merge
                    web,      token values,   harness on a   ledger rows from        │
                    no write  no web          clean checkout the gate's output       ▼
                                                                     tokens · findings · INDEX.md
```

- **It measures.** A scorecard computes about a hundred numbers from the tokens (how far apart categories are for seven ways of seeing, how even a ramp is, how much contrast a label keeps on every ground), and MapLibre draws probe scenes in headless Chromium so the pixels can be measured too.
- **It keeps or discards by arithmetic.** Something short of its target must improve; nothing may move away from one. The first dark palette of this version was discarded by that rule and replaced by a better one.
- **It remembers.** Sources with their licences, hypotheses, every experiment kept or discarded, and findings with an evidence grade and a review date, all in git. `design/lab/INDEX.md` is where a run, or you, starts.
- **It cannot reach its judge.** The harness, the thresholds, the tests and the programme are yours. The loop changes token values and writes findings; a script applies each patch in a throwaway worktree and accepts it only for what it actually does.

It is off until you set the repository variable `LAB_ENABLED` to `true`. Then it runs on Tuesdays, or by hand; a good first run is `workflow_dispatch` with hypothesis `H-0012`. Settings: `LAB_SCOUT_MODEL` and `LAB_EXPERIMENT_MODEL` (default `sonnet`), `LAB_SCOUT_MAX_TURNS` (`40`), `LAB_EXPERIMENT_MAX_TURNS` (`60`).

## The project manager, evals and design craft

Every project has a project manager whose only job is to get it to production without you digging. Once a day (`pm.yml`, 05:41 UTC) it gathers where the project stands (issues, pull requests, CI, the gate, the evals, the live site), and a read-only agent judges it against the eleven-item release gate in `brain/playbooks/pm.md`. It keeps one issue current, **Road to production** (label `pm-report`), labelled `release-ready` or `release-blocked`: the milestone, each gate item with its evidence, the critical path, what is stuck, and at most five questions for you. Answer in a comment; the next run reads it. It may file up to three tickets labelled `proposal`, which wait for your `ready-for-agent` like any other. It judges and asks; it never builds or merges. At your desk, the `project-manager` agent gives the same view on demand. Departments, and the evidence each owns, are listed in each project's `docs/teams.md`.

Release decisions rest on measurements, not on what an agent says. Each project's `.factory/evals.sh` records checks in one shape (`factory-evals/1`): geometry validity, coordinate order and extent, data provenance, build size, and the page itself at phone and desktop size with axe (WCAG 2.2 AA) and screenshots. A project that ships a model or a raster has three more, in Python: a raster's CRS, nodata, extent and class codes; the model's result, which passes only when a metric beats a stated baseline on held-out data over several seeds and the split answers the question that was asked; and the model's record. That result is the eleventh gate item, owned by the Model and evaluation department (`ml`): a web map is done when its page is live, a model when its number holds up. The factory's own agents have golden tasks too: the reviewer must block five planted problems (lat/lon swapped, degrees as metres, a weakened test, a committed secret, a missed acceptance criterion) and pass two clean changes, and the project manager must call five situations right. Six harder reviewer tasks on geospatial Python (a zonal mean read at the centroid, bilinear resampling of classes, a random split of neighbouring chips, a default datum transform, normalisation statistics from the full dataset, and a clean blocked split that must pass) are reported as capability until they pass reliably. They run on any pull request that changes a prompt or playbook, twice per task, and a regression task must pass every trial. See `evals/README.md`.

Runs check their own work by using the app. A project's `.factory/scenarios/*.json` describe what a person does (open the map, locate, load the depots, press around) and what must then be true, and `evals/bin/drive.mjs` plays them in headless Chromium with `Math.random` seeded, the clock fixed or stepped by hand, a fixed position, and no network but fixtures, so the same scenario sees the same app every run. An app can expose its state to the checks with `window.__factory.state()`. Build runs get the browser and the driver, add scenarios of their own under `scenarios/`, and look at the screenshots; after the gate the factory runs the project's evals on the change and puts the table in the pull request (report only; the gate still decides). When a run lacked something (a tool, a fixture, a state hook, a doc, access) it says so in `MISSING.md`; the note on the ticket carries it, and the Friday digest groups these across projects and proposes the fixes. See `evals/DRIVE.md`.

Interface work loads the `cartowolf-design` skill: decide the one job and the first glance before drawing, the map as the hero, phone first with a bottom sheet, every state designed (loading, empty, error, offline, partial, long content), screens named and flows walked step by step, motion with a reason, WCAG 2.2 AA including dragging alternatives and unobscured focus, Core Web Vitals as a design property. Its `REVIEW.md` rubric goes to the reviewer; its gate lines are observed before they block.

## Status of every project

Three things look at every project, and each does one job: one counts, one judges, one rolls up.

```
03:17 UTC  sweep (GitHub Actions, no agent)         counts, and copies each manager's report ──▶ status branch
04:23 UTC  portfolio check (a scheduled Claude run) rolls up: the cap, who is stuck, what waits for you
05:41 UTC  project manager, in each active project  judges, against the release gate ──▶ "Road to production"
you        label a proposal ready-for-agent ──▶ the factory builds it
```

The sweep and the portfolio check run before the day's project-manager runs, so they read the reports written the morning before.

**One set of departments, one grader.** The departments are the eight in `evals/lib/departments.json` (`pm`, `dev`, `qa`, `data`, `geo`, `design`, `site`, `ml`). Eval ids start with them, the sweep files its counts under them and the project manager's gate names them; a test fails when any of the lists drifts. The only judgement of a project is its project manager's release gate: `pass`, `fail`, `unknown` or `n/a` per item. Nothing else grades. Until 2026-12 the sweep gave letter grades for five departments of its own and the orchestrator graded seven others, and both filed proposals beside the project manager's.

**The sweep.** `status.yml` runs `status/sweep.py` once a day (and by hand from the Actions tab). It reads each public repository you own through the GitHub API and pushes `status.json` and [`STATUS.md`](../../blob/status/STATUS.md) to the `status` branch. Per repository: latest commit, commits in 7 and 30 days, open issues and pull requests, the age of the oldest open pull request, factory labels, open milestones, the latest finished run of each workflow on the default branch, the tier, the release report and the pieces.

- **Health.** `failing`: a workflow's latest run on the default branch failed. `attention`: something carries `ready-for-human`, `review-block`, `needs-info` or `design-drift`. `stale`: no push for more than 45 days. `unknown`: the sweep could not read enough to say `ok`.
- **Release.** The verdict, the date and the gate table of the project's open `pm-report` issue, copied row by row. A table the sweep cannot read is shown as `unreadable`, a project without a report as `no report`; neither is filled in with a guess.
- **Pieces.** Arithmetic on the file list and the numbers above, per department: the caller, gate, checklist and evals (`qa`); project brain, designs, README, licence and movement (`pm`); tests, lockfile, lint or types (`dev`); CI, deploy target, live URL, dependency updates (`site`); Cartowolf tokens, manifest, icons, fonts, only where there is a page (`design`). It names each missing piece. It says a piece exists, not that it is good, and it gives no grade.
- **Public only.** The `status` branch is public, so private repositories are left out on purpose.
- **No agent, no project code.** The job calls the API and nothing else. Only the publish job holds a write token, and it writes one branch.

**Active projects and the cap.** One person merges for every project, so agents work unasked only where you say. A project is active when its repository carries the topic `factory-active` (`gh repo edit <owner>/<repo> --add-topic factory-active`, or the gear beside "About" on the repository page); every other project is resting. In a resting project nothing scheduled spends an agent run: the daily project manager and the weekly drift report skip it, while CI, the sweep and everything you start yourself (a `ready-for-agent` label, a manual run, your own pull request) work as before. `brain/portfolio.json` sets `max_active`, three to begin with. While more projects are active than that, each active project's manager still reports and files no new proposals, and `STATUS.md` says so in its first lines. `scripts/tier.sh` makes the decision in each run. It counts active projects through GitHub's search with the project's own token, which sees your public repositories and that project; the portfolio check counts the private ones too.

**The portfolio check.** A scheduled Claude Code run follows [`prompts/orchestrate.md`](prompts/orchestrate.md). It reads the sweep and, for private repositories, the same report issues; says first if the cap is exceeded or a project manager has stopped reporting; then lists what is blocked and on what, what advanced, and what waits for you.

- **It does not grade.** No letters, no gate runs, no clones. Where a report contradicts what the sweep shows, it puts both in front of you under "Second look"; your correction becomes a playbook rule or a golden task for the project manager.
- **It proposes one kind of ticket:** connecting a repository that has no factory caller. Inside a connected project the project manager proposes, up to three a day.
- **Private projects** are read too, but what it finds goes only to their own issues and to the private dashboard.
- **The dashboard reads generated rows.** `status/dashboard.py` turns `status.json` into four flat files: projects, the queue of what waits for you, commits per week, and the release gate item by item. Each project sits on a rung (Gated, Connected, Live, Maintained) worked out from the sweep, with what the next rung needs; Maintained asks for a project manager's report from the last seven days with no failing item. Delivery is counted per project over 30 days: merged pull requests, median time from opening one to merging it, deploys, and the share of workflow runs that failed. The portfolio check uploads the files daily; nobody types a number into the page.
- **Not here: sessions and tokens.** Claude Code session logs and context usage live on your machine, not on GitHub.

## Rollout

**0. Prerequisites (once):** PowerShell 7, `git`, `gh auth login`, Claude Code.

**1. Publish this repository (once):**

```powershell
$env:CLAUDE_CODE_OAUTH_TOKEN = Read-Host -MaskInput 'Token'   # from `claude setup-token`; used by the weekly curate run
./Deploy-Factory.ps1          # creates the public repo <you>/factory and its v1 release branch
```

Then fill in the blanks in `brain/FACTS.md` and the examples in `brain/VOICE.md`, and correct anything in `brain/PRINCIPLES.md` and `brain/STACK.md` that is not how you decide.

It must be public so that public and private projects can both call it. It contains no secrets.

**2. Get a credential (once per machine session):**

```powershell
claude setup-token
$env:CLAUDE_CODE_OAUTH_TOKEN = Read-Host -MaskInput 'Token'
```

Personal accounts have no shared secrets, so the next step stores it in each project for you.

**3. Connect a project (once each, including every future one):**

```powershell
./Add-FactoryRepo.ps1 -RepoPath C:\dev\meet-me-halfway -Global -OpenPr   # -Global only the first time
```

This detects the stack and app folder, copies the files, creates the labels, lets Actions open pull requests, stores the secret, adds the repo to `brain/projects.txt` if it is public, and opens a pull request. Run `./Deploy-Factory.ps1` afterwards so the curate run sees the new repo. Before merging it, edit `.factory/check.sh` until it runs the project's real checks and passes locally. That file defines "done".

**4. First live run:** on the first project, label one small ticket `ready-for-agent` and read the Actions log end to end before labelling a second.

Then in Claude Code, once per project: `/mattpocock-skills:setup-matt-pocock-skills` (choose GitHub, keep the default labels).

### Your repositories

Which pieces each repository has, and which it lacks, is no longer kept by hand here: [`STATUS.md`](../../blob/status/STATUS.md) lists them every day, beside each project manager's latest verdict. Private repositories spend your plan's Actions minutes and are not read by the curate run or the sweep.

## Daily use

- Label a ticket `ready-for-agent` to start a run. `priority-1` to `priority-4` jump the queue.
- Read `review-pass` pull requests first. For `review-block`, fix it or re-apply `ready-for-agent`; the next run continues on the same branch with the review in front of it.
- `needs-info` means the run posted a question. Answer in a comment and re-apply `ready-for-agent`.
- `ready-for-human` means the attempt cap was hit or the branch was held.
- Read each project's **Road to production** issue for where it stands; `release-ready` means every gate item passed with evidence.
- Add the topic `factory-active` to the few projects you are pushing now, and take it off when you rest one. Up to three at a time unless you change `brain/portfolio.json`.

## Settings (repository variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `FACTORY_MAX_ATTEMPTS` | `3` | Runs per ticket before `ready-for-human` |
| `FACTORY_BUILD_MODEL` / `FACTORY_REVIEW_MODEL` | `sonnet` / `opus` | Models |
| `FACTORY_BUILD_MAX_TURNS` / `FACTORY_REVIEW_MAX_TURNS` | `80` / `40` | Turn caps |
| `FACTORY_MAX_FILE_MB` | `5` | Largest file a run may add |
| `FACTORY_AUTO_REWORK` | `false` | `true` sends a blocked factory PR back to the queue without you |
| `FACTORY_CURATE_MODEL` / `FACTORY_CURATE_MAX_TURNS` | `opus` / `60` | Weekly curate run (set on this repo) |
| `FACTORY_PM_MODEL` / `FACTORY_PM_MAX_TURNS` | `opus` / `40` | Daily project manager |
| `FACTORY_BUILD_EVALS` | `true` | `false` skips the browser and the evals run on the change in build runs |
| `FACTORY_EVAL_TRIALS` | `2` | Trials per golden task in `evals.yml` (set on this repo, 1 to 5) |

## What protects your default branch

1. **The agent's token is read-only.** It cannot push, comment or label. Its work leaves the runner as a git bundle.
2. **A clean runner publishes.** It refuses the bundle if it touches `.github/` or `.factory/`, adds a file over the size cap, or trips the secret scan (gitleaks, checksum-pinned; fails closed). It never checks out or runs the code.
3. **Deny rules** stop the agent editing `.github/` and `.factory/` or reading `.env`, key files and `secrets/`, whatever a ticket says.
4. **The gate** is the default branch's `check.sh`. The agent cannot change it.
5. **The reviewer** runs on another machine and never saw the build. It can write one report.
6. **You merge.** Nothing in the factory approves or merges. Add a branch rule on `main` that requires a pull request, so this holds even if a workflow is changed later.

Limits: the secret scan matches known key formats, not every possible secret. Code the agent runs (`npm`, `pytest`) can reach the network; the action is asked to strip secrets from those processes. Only text you wrote reaches the build prompt: the ticket and comments from repo owners and collaborators.

## Verified, and not

Verified here: workflows pass `actionlint` (callers and reusable workflows together) and `shellcheck`. Every shell step ran against scratch repositories: ticket selection, context building, pinned-skill loading, the gate, bundle hand-off, and publishing in eight outcomes, including a forged bundle that changed a workflow, a planted secret, a 6 MB file, a dead build job and a tampered result file (all held or retried as intended). Both scripts ran under PowerShell 7.4 against stand-ins for `gh`, on a monorepo, a Python repo, a static site and a dirty tree.

The brain and loop were checked the same way: the curate gather step against a scratch project (a lesson from this week collected, an old one skipped, a malformed `projects.txt` line and an unreadable repo skipped); the curate publish check against nine patches (accepted only the plain Markdown one under the allowed folders; rejected a symlink, binary, executable, rename, nested path, non-Markdown file, a forged edit to a prompt, and a `..` path); the brain fetch from `main` with fallback to `v1`; the append-only warning on five branches; cost parsing; and both PowerShell scripts under 7.4 against a stand-in `gh`.

The design system: 73 checks pass under Node 22 (`node --test design/test/*.test.mjs`), and the rendered check passes with MapLibre GL JS 6.20.0 in headless Chromium, on probe scenes and on real tiles of Florence, with labels in the bundled IBM Plex, twice with identical output. The colour maths matches colorspacious, apca-w3 and DaltonLens reference values. Every recipe's output is accepted by MapLibre's style validator. The gate judged this version against the previous tokens and kept it: none of the measures it judges moved away from its target. Read its count of improvements with care: one change is counted once per theme and emphasis, and several measures were introduced with the change they favour (the choropleth opacity, ramps that start at the ground). The honest summary is in `design/lab/benchmark/` and the findings, not in a count. Three later changes (heavier small labels, a darker muted label, a darker water label) were each kept by the gate on real tiles.

The lab's cycle: the measure and publish steps of `lab.yml` ran, as written in the workflow and under the shell flags GitHub uses (`bash -e -o pipefail`), against a scratch clone: a kept change (tokens, regenerated files, ledger rows and a finding committed; the resulting tree passes the build check and all the design checks), a discarded one (ledger rows only; a finding with broken frontmatter dropped without stopping the job), a change to a measurement parameter (discarded), and a cycle with no change. `check-patch.mjs` refused every hostile patch tried: one that also loosened a threshold, a forged header that deletes a test file, an edit to an existing finding hidden behind a junk header line, an executable, and a symlink padded with 200,000 mode lines; it accepted the legitimate ones. The step that cleans the scout's file ran against a hostile one (a non-https link, control characters, wrong shapes, extra keys) and against one that was not JSON. The brand-book hand-off in `build.yml` and `review.yml` ran on its fetch, fallback and missing-file paths, and the protected-path revert on a file name with a space and a non-ASCII letter.

Not verified: the lab's two agent jobs (they need the action and a credential), and Playwright's browser install on a GitHub runner. The city scenes are one city; no terrain has been drawn. The palettes are measured by simulation: no colour-blind reader has been asked.

The compiled views: `node --test test/*.test.mjs` (16 tests) covers lesson parsing with and without frontmatter, full and partial replacements, several entries on one date, a replacement that matches no entry, a project entry replacing a shared one, and this repository's own decision log, which resolves with nothing left for a human. The step that calls the script in `build.yml` and `review.yml` has not run on a runner.

The Python eval tools: `python3 -m unittest discover -s evals/py -p 'test_*.py'` (34 tests) passes on Python 3.13 with rasterio 1.5 and numpy 2.5. The raster check ran against GeoTIFFs written for the purpose: a sound class raster, one with no CRS and no nodata, the wrong CRS, an extent outside its box, classes resampled bilinearly (caught by its codes), an empty and a sparse raster, unmasked NaN, and a strip-layout file asked to be tiled with overviews. The Node report reads a results file the Python tools wrote. Not verified: the tools inside `pm.yml` on a runner, against a real project's rasters, or against a model record written by another tool; the model check covers the extension's required fields as read from its README at version 1.6.0, not its JSON Schema.

Tiers and the roll-up: `node --test test/*.test.mjs` runs `scripts/tier.sh` against a stand-in for `gh` in eight situations (resting on a schedule and by hand, active under, at and over the cap, a count that cannot be read, topics that cannot be read, a look-alike topic, the cap from the portfolio file), and checks that the playbook, the teams file, the sweep and the dashboard name only departments from the one list. `python3 -m unittest test_sweep test_dashboard` in `status/` (63 tests) covers the report parser on a table with bold results, an escaped pipe, a numbered column, a second table that is not the gate, Windows line endings and a body with no verdict line. The sweep ran against this repository through the API, and the tier step of `pm.yml` and `drift.yml` ran as written, under `bash -e -o pipefail`, against a clone of this repository and a stand-in for `gh`. Not verified: topics and the search count read with a real project's Actions token, and the report parser against a report a real project manager wrote, because none exists yet.

Not verified, because it needs GitHub: a live run. In particular, the cross-repository workflow call, the one-build-at-a-time lock on the caller job, the action running on a read-only token, and the deny rules inside the action. Step 4 is the test.

Known behaviour: scheduled runs come only from the default branch, and GitHub pauses schedules on public repos after 60 days without activity. One build runs at a time per repo. A retry waits for the next sweep. With a subscription token, runs draw on the same plan limits as your own sessions.

## Updating

A project connected before 2026-11-28 needs `statuses: write` on the two review jobs of its `.github/workflows/factory.yml` (re-run `Add-FactoryRepo.ps1 -Force`, or add the line by hand); the review workflow now requests it and GitHub refuses a call that grants less.

Edit this repository, then run `./Deploy-Factory.ps1` again. It pushes `main` and fast-forwards the `v1` branch, and every connected project uses the new version on its next run. `v1` is a branch, not a tag, so a release is an ordinary push; protect it in the repo's branch settings if anyone else gets write access. Third-party pieces are pinned in `build.yml` by commit or checksum; read the upstream diff before moving a pin.

## Where the parts come from

| Part | Source |
| --- | --- |
| Headless agent runtime | [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action) |
| Claim, reconcile, priority order, attempt counter, hand-off state | [openai/symphony](https://github.com/openai/symphony) `SPEC.md` |
| Evidence-before-claims and root-cause skills, loaded per run | [obra/superpowers](https://github.com/obra/superpowers) |
| Test-first skill per run; ticket slicing at your desk | [mattpocock/skills](https://github.com/mattpocock/skills) |
| Design and fresh-context review at your desk; drift report | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) |
| Read-only agent job with a separate publishing job | pattern from [github/gh-aw](https://github.com/github/gh-aw) |
| Always / Ask first / Never block in `CLAUDE.md` | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) |
| Evaluator a loop cannot edit, fixed budget per experiment, keep or discard | [karpathy/autoresearch](https://github.com/karpathy/autoresearch); Pareto selection from [GEPA](https://github.com/gepa-ai/gepa); edits by id, never a rewrite, from [ACE](https://arxiv.org/abs/2510.04618) |
| Shared brain, facts file, append-only dated entries, weekly playbook rewrite, cost per job | Greg Isenberg's "most AI-pilled company" list (items 1–9, 30, 38–41), adapted to a public repo |
| Release owner per project, PRD to epic to issues with GitHub as the record | [automazeio/ccpm](https://github.com/automazeio/ccpm); orchestrator, quality gates and a human merge from Addy Osmani's "The Code Agent Orchestra" |
| Golden tasks, code graders, pass@k and pass^k, regression versus capability evals | Anthropic, [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) |
| Commit to an aesthetic direction; no generic defaults | Anthropic's [frontend-design skill](https://github.com/anthropics/skills), adapted to Cartowolf |
| A reviewer that argues the other side, recorded in the design doc; TLA+ for protocols, model-based tests for reducers | Agent practices the owner shared in December 2026; [fast-check model-based testing](https://fast-check.dev/docs/advanced/model-based-testing/), [Hypothesis stateful testing](https://hypothesis.readthedocs.io/en/latest/stateful.html), [TLA+](https://lamport.azurewebsites.net/tla/tla.html) |
| An app the agent can run and check itself (seeded randomness, a steppable clock, autopilot); ask a run what it was missing and fix that | Agent practices the owner shared in December 2026; clock control from [Playwright's clock API](https://playwright.dev/docs/clock) |
| Accessibility gate | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) AA, checked with [axe-core](https://github.com/dequelabs/axe-core) in Playwright |
