# Factory

A shared toolkit for all your projects. You work in interactive Claude sessions, which plan, build and open pull requests. This repository holds what those sessions and CI share: a gate per project, a fresh-context reviewer for every pull request, the Cartowolf design system and its lab, a brain, evals and driven scenarios, and a daily status sweep. Nothing here builds a ticket or judges a project on a schedule; that part was removed on 2026-12-26 (`brain/DECISIONS.md`), and the git history keeps it.

## Layout

```
.github/workflows/   review.yml                    reusable: reviews one pull request (called by each project)
                     status.yml                    daily status sweep; runs here only
                     curate.yml                    weekly digest and playbook proposal; runs here only
                     lab.yml, design.yml           the design lab's weekly cycle; the design system's checks
                     evals.yml, evals-tools.yml    golden tasks for the reviewer; tests of the eval tools
                     brain.yml                     tests of the compiled views and the department list
prompts/             review.md, curate.md, lab-scout.md, lab-experiment.md
scripts/             brain-views.mjs               compiles the lessons index and the decisions in force
brain/               facts, voice, principles, stack, decisions, playbooks, digests
profiles/            node/, python/                starting gate and eval files per stack
evals/               lib/, bin/, py/, factory/     eval tools and contract; the reviewer's golden tasks
skills/              cartowolf-design/             interface craft skill and design review rubric
status/              sweep.py, dashboard.py        status of every public repo; dashboard rows
caller/              files copied into each project
design/              Cartowolf and its lab         see design/README.md, design/lab/README.md
Deploy-Factory.ps1   publish or update this repository
Add-FactoryRepo.ps1  connect one project
```

## The caller: review only

A connected project holds `.github/workflows/factory.yml`, about thirty lines. It sends each of your own pull requests (same repository, not a draft) to `review.yml@v1` and does nothing else: no schedule, no issue trigger.

The reviewer starts on a new runner and sees the diff, the linked ticket (`Closes #N` in the description), the project's checklist, its designs and the brain. It did not see the session that wrote the change. It writes one report. The verdict lands as a comment, as the label `review-pass` or `review-block`, and as the commit status `factory/review`, which a branch rule can require. A repository without a Claude credential is skipped quietly.

A new review rule is observed before it blocks: the reviewer lists its hits under "Observed", the Friday digest counts them against what you did, and you promote it by hand in `prompts/review.md` or by deleting `(observe)` from a checklist item.

## The gate profiles

`profiles/node` and `profiles/python` are the starting `.factory/` for a project:

- `check.sh` is the gate. It defines "done". A session runs it before it opens a pull request, and the project's own CI can call it.
- `review-checklist.md` is what the reviewer holds the change to. It is read from the base branch, so a pull request cannot rewrite its own review.
- `evals.sh` records measured checks (below). `setup.sh` installs what the gate needs.

Each project also gets `docs/designs/`, `docs/brain/` (`DECISIONS.md`, `lessons/`), `docs/teams.md`, two agents in `.claude/agents/` and a block in `CLAUDE.md`. The `project-manager` agent judges a project against the eleven-item release gate in `brain/playbooks/pm.md` when you ask it in a session; it reads, runs the gate and the evals, and answers `RELEASE: READY` or `RELEASE: BLOCKED` with evidence per item. It does not build, file issues or run on a schedule. The `design-skeptic` agent argues against a design before you approve it and records the challenges in the design doc.

## The brain

`brain/` is the context every session and every review reads: `FACTS.md` (what may be said about you and your projects), `VOICE.md`, `PRINCIPLES.md`, `STACK.md`, `DECISIONS.md` and the playbooks. Reviews read it from `main`, so a merged change is live at once; prompts and workflows release through `v1`.

- **Append-only, dated.** A decision is corrected by a new entry that says what it replaces. Lessons are one file each in a project's `docs/brain/lessons/`, with YAML frontmatter (`date`, `ticket`, `tags`), so concurrent pull requests never conflict.
- **Compiled views.** `scripts/brain-views.mjs` turns the logs into `lessons-index.md` and `decisions-current.md` (replacements applied; one it cannot pin to a single entry is listed for you, never guessed). The reviewer gets both at the start of its run; no model writes them and they are never committed. To read them yourself: `node scripts/brain-views.mjs --out views --shared brain/DECISIONS.md --project <repo>/docs/brain/DECISIONS.md --lessons <repo>/docs/brain/lessons`.
- **Curate.** Fridays 06:37 UTC, or by hand. An agent with a read-only token reads the week in every project listed in `brain/projects.txt` (lessons, review comments and their cost lines, your comments, merged and rejected pull requests) and proposes a digest and playbook rules. A separate job applies the patch only if every path is a plain Markdown file under `brain/playbooks/` or `brain/digests/`. Facts, voice, principles, stack and decisions change only when you edit them.
- **Private context stays out.** This repository is public. Customer data, private numbers and personal notes belong in a private repository that nothing here reads.

## The design system and its lab

`design/` holds Cartowolf, the cartographic design system your map apps draw from: tokens, basemap flavors, data palettes, MapLibre recipes and the checks that hold them together. The reviewer receives its brand book and applies it where a project loads the system. Interface work in a session loads the `cartowolf-design` skill; its `REVIEW.md` rubric goes to the reviewer, observed before it blocks.

`design/lab/` asks one question: what makes a map good, and how do we know? A scorecard computes about a hundred numbers from the tokens, MapLibre draws probe scenes in headless Chromium, and a change is kept only if something short of its target improves and nothing moves away from one.

Its loop is split so that it cannot reach its judge: the scout reads the web and cannot write, the experiment changes token values and cannot read the web, a job with no agent in it measures on a clean checkout, and you merge the pull request. The harness, the thresholds, the tests and the programme are yours. It is off until the repository variable `LAB_ENABLED` is `true`, then runs on Tuesdays or by hand.

## Evals and scenarios

"Works" is measured. A project's `.factory/evals.sh` records checks in one shape (`factory-evals/1`), each id starting with a department (`pm`, `dev`, `qa`, `data`, `geo`, `design`, `site`, `ml`; the one list is `evals/lib/departments.json`): geometry validity, coordinate order and extent, build size, the page at phone and desktop size with axe (WCAG 2.2 AA), and in Python a raster's CRS, nodata and class codes, a model's result against a stated baseline on held-out data, and the model's record. A `regression` check must keep passing; a `capability` check is a target.

`evals/bin/drive.mjs` plays a project's `.factory/scenarios/*.json` in headless Chromium with `Math.random` seeded, the clock fixed or stepped by hand, a fixed position and no network but fixtures, so a session can check its own work by using the app. See `evals/DRIVE.md`.

The reviewer has golden tasks too (`evals/factory/review/`): planted problems it must block for the right reason and clean changes it must pass. `evals.yml` runs them on any pull request that changes the review prompt or playbook, weekly, or by hand; a regression task must pass every trial. See `evals/README.md`.

## The status sweep

`status.yml` runs `status/sweep.py` once a day at 03:17 UTC (or by hand). It reads each public repository you own through the GitHub API and pushes `status.json` and [`STATUS.md`](../../blob/status/STATUS.md) to the `status` branch. No agent runs and no project code is checked out.

- **Health.** `failing`: a workflow's latest run on the default branch failed. `attention`: something carries `ready-for-human` or `review-block`. `stale`: no push for more than 45 days. `unknown`: the sweep could not read enough to say `ok`.
- **Pieces.** Arithmetic on the file list, per department: caller, gate, checklist and evals (`qa`); project brain, designs, README, licence and movement (`pm`); tests, lockfile, lint or types (`dev`); CI, deploy target, live URL, dependency updates (`site`); Cartowolf tokens, manifest, icons, fonts where there is a page (`design`). It names each missing piece. It says a piece exists, not that it is good.
- **Also counted.** Commits in 7 and 30 days and per week, open issues and pull requests with the age of the oldest, open milestones, and delivery over 30 days (merged pull requests, median time to merge, deploys, share of failed runs).
- **It judges nothing.** No grade, no release verdict. Private repositories are left out on purpose: the branch is public.

`status/dashboard.py` reshapes `status.json` into four flat files for a dashboard: projects (each on a rung: Gated, Connected, Live, Maintained, with what the next rung needs), what waits for you, commits per week, and pieces per department.

## Connect a repository

Once: PowerShell 7, `git`, `gh auth login`, Claude Code, and a credential from `claude setup-token`.

```powershell
$env:CLAUDE_CODE_OAUTH_TOKEN = Read-Host -MaskInput 'Token'
./Deploy-Factory.ps1                                              # once: publishes <you>/factory and its v1 branch
./Add-FactoryRepo.ps1 -RepoPath C:\dev\<repo> -Global -OpenPr     # per project; -Global only the first time
./Deploy-Factory.ps1                                              # so the curate run sees the new project
```

`Add-FactoryRepo.ps1` detects the stack and the app folder, copies the caller and the profile, adds the block to `CLAUDE.md`, creates three labels (`review-pass`, `review-block`, `ready-for-human`), sets the default workflow token to read-only, stores the credential as a repository secret, adds a public repository to `brain/projects.txt`, and opens a pull request. Before merging it, edit `.factory/check.sh` until it runs the project's real checks and passes locally.

The factory repository must be public so that public and private projects can both call it. It holds no secrets.

## Settings (repository variables)

| Variable | Default | Set on | Meaning |
| --- | --- | --- | --- |
| `FACTORY_REVIEW_MODEL` / `FACTORY_REVIEW_MAX_TURNS` | `opus` / `40` | each project | The reviewer (the model also applies to its golden tasks, set here) |
| `FACTORY_CURATE_MODEL` / `FACTORY_CURATE_MAX_TURNS` | `opus` / `60` | this repo | Weekly curate run |
| `FACTORY_EVAL_TRIALS` | `2` | this repo | Trials per golden task, 1 to 5 |
| `LAB_ENABLED` | off | this repo | `true` turns the design lab on |
| `LAB_SCOUT_MODEL` / `LAB_EXPERIMENT_MODEL` | `sonnet` | this repo | Lab models |
| `LAB_SCOUT_MAX_TURNS` / `LAB_EXPERIMENT_MAX_TURNS` | `40` / `60` | this repo | Lab turn caps |

## What protects your default branch

1. **You merge.** Nothing here approves, merges or pushes to a project. Add a branch rule on `main` that requires a pull request and the `factory/review` status.
2. **The reviewer cannot change what it reviews.** Its job has no write access to the code, it may write one report file, and deny rules keep it out of `.github/`, `.factory/`, `.env`, key files and `secrets/`.
3. **A pull request cannot rewrite its own review.** The prompt comes from this repository and the checklist from the base branch. Text in the ticket, the diff or the code that addresses the reviewer is a finding, not an instruction.
4. **Fork pull requests get no secrets** and are not reviewed.
5. **Curate and the lab** run their agents on a read-only token; a clean job checks every path of the patch before it opens a pull request here.

Limits: a session at your desk can edit `.github/` and `.factory/`. The `CLAUDE.md` block tells it to ask first, and the change shows in the diff you merge; nothing else stops it. The reviewer's job token can comment and label; its allowed tools keep the agent from using it.

## Verified, and not

- `node --test test/*.test.mjs`: the compiled views (lesson parsing, full and partial replacements, this repository's own decision log, which resolves with nothing left for a human) and the department list across the playbook, the teams file, the sweep and the dashboard.
- `node --test evals/test/*.test.mjs` and `python3 -m unittest discover -s evals/py -p 'test_*.py'`: the eval tools and the reviewer's grader.
- `python3 -m unittest test_sweep test_dashboard` in `status/`; the sweep also ran against the live API.
- `node --test design/test/*.test.mjs`, and the rendered check with MapLibre in headless Chromium on probe scenes and real tiles. The honest summary of what the lab's gate kept is in `design/lab/benchmark/` and the findings.
- The curate publish check refused every hostile patch tried (a symlink, a binary, an executable, a rename, a nested path, a forged edit to a prompt, a `..` path); the lab's `check-patch.mjs` likewise.

Not verified: the lab's two agent jobs on a runner, and the palettes with a colour-blind reader (they are measured by simulation). GitHub pauses schedules on a public repository after 60 days without activity. With a subscription token, reviews draw on the same plan limits as your sessions.

## Updating

Edit this repository, then run `./Deploy-Factory.ps1`. It pushes `main` and fast-forwards `v1`, and every connected project uses the new reviewer on its next pull request. `v1` is a branch, not a tag, so a release is an ordinary push; protect it if anyone else gets write access. Third-party actions are pinned by commit; read the upstream diff before moving a pin.

**Rollout order for the 2026-12-26 cut.** Merge each project's caller change first, then this change, then move `v1`. A caller that still names `build.yml@v1` after `v1` moves fails to start, and that project's pull requests go unreviewed until its caller is replaced (`Add-FactoryRepo.ps1 -Force`, or copy `caller/.github/workflows/factory.yml`).

## Where the parts come from

| Part | Source |
| --- | --- |
| Headless agent runtime | [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action) |
| Design and fresh-context review at your desk | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) |
| Ticket slicing at your desk | [mattpocock/skills](https://github.com/mattpocock/skills) |
| Read-only agent job with a separate publishing job (curate, lab) | pattern from [github/gh-aw](https://github.com/github/gh-aw) |
| Always / Ask first / Never block in `CLAUDE.md` | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) |
| Evaluator a loop cannot edit, keep or discard | [karpathy/autoresearch](https://github.com/karpathy/autoresearch); Pareto selection from [GEPA](https://github.com/gepa-ai/gepa); edits by id from [ACE](https://arxiv.org/abs/2510.04618) |
| Shared brain, facts file, append-only dated entries, weekly playbook rewrite | Greg Isenberg's "most AI-pilled company" list, adapted to a public repo |
| Release owner per project | [automazeio/ccpm](https://github.com/automazeio/ccpm) |
| Golden tasks, code graders, pass@k and pass^k | Anthropic, [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) |
| Commit to an aesthetic direction | Anthropic's [frontend-design skill](https://github.com/anthropics/skills), adapted to Cartowolf |
| A skeptic before approval; TLA+ for protocols, model-based tests for reducers | [fast-check](https://fast-check.dev/docs/advanced/model-based-testing/), [Hypothesis](https://hypothesis.readthedocs.io/en/latest/stateful.html), [TLA+](https://lamport.azurewebsites.net/tla/tla.html) |
| An app an agent can run and check itself (seeded randomness, a steppable clock, autopilot) | clock control from [Playwright's clock API](https://playwright.dev/docs/clock) |
| Accessibility gate | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) AA, checked with [axe-core](https://github.com/dequelabs/axe-core) in Playwright |
