# Factory

One central repository that builds tickets for all your projects. You approve designs and merge pull requests; unattended runs on GitHub's runners do the building and a first review in between. Each project holds one small caller workflow and its own gate script, so a fix here reaches every project at once.

Every run reads a shared brain (`brain/`: facts, voice, principles, decisions, playbooks) and leaves what it learned in the project's `docs/brain/`. Once a week a curate run turns the week's lessons, failures, reviews and costs into a dated digest and updated playbooks, and opens a pull request for you to approve.

## Layout

```
.github/workflows/   build.yml, review.yml, drift.yml   reusable workflows (all the logic)
                     curate.yml                         weekly loop; runs in this repo only
                     lab.yml, design.yml                the design lab's weekly cycle; the design system's checks
prompts/             build.md, review.md, drift.md,     what each run is told
                     curate.md, lab-scout.md,
                     lab-experiment.md
scripts/             brain-views.mjs                    compiles the lessons index and decisions in force per run
brain/               facts, voice, principles,          shared context every run reads
                     decisions, playbooks, digests
profiles/            node/, python/                     starting gate files per stack
status/              sweep.py                           twice-daily status of every public repo
caller/              files copied into each project
ship/                REVIEW.md, .claude/approvals.yml           Claude Ship files, copied with -ClaudeShip
design/              Cartowolf design system and its lab        see design/README.md, design/lab/README.md
REVIEW.md, .claude/  Claude Ship files for this repository itself
Deploy-Factory.ps1   publish or update this repository
Add-FactoryRepo.ps1  connect one project
```

A connected project gets `.github/workflows/factory.yml` (the caller), `.factory/` (`check.sh`, `setup.sh`, `allowed-tools.txt`, `review-checklist.md`), `docs/designs/`, `docs/brain/` (`DECISIONS.md`, `lessons/`), and a block in `CLAUDE.md`.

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

Where Claude Ship is switched on, Claude Code Review and Claude Approvals report on the same pull request as two more checks; see "Claude Ship" below.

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
- **Observe, then enforce.** A new review rule starts under observation: the reviewer lists its hits under "Observed" and the verdict ignores them. The Friday digest counts how often each observed rule fired and what you did about it, and recommends promote, keep or drop. You promote a rule by moving it to "What blocks" in `prompts/review.md`, or by deleting `(observe)` from a checklist item. Observed now: an ambiguous `(replaces …)` clause, a shared-decision override the ticket did not ask for, and the property-test item in both profile checklists.
- **Append-only, dated.** Lessons are one file each with the date in the name, so concurrent PRs never conflict, and start with YAML frontmatter (`date`, `ticket`, `tags`) so they can be searched by tag and opened in Obsidian. A build PR that edits or deletes an existing brain entry gets a warning in its description, and the reviewer blocks it.
- **Cost per job.** Every run and review comment carries its cost (API-equivalent USD) and turn count, plus a machine-readable `<!-- factory-cost -->` line. The digest totals them per project and per merged ticket.
- **Curate.** Fridays 06:37 UTC, or by hand from the Actions tab. The agent runs with a read-only token and may edit only `brain/playbooks/` and `brain/digests/`; a separate job applies the patch only if every path is a plain Markdown file under those two folders. Facts, voice, principles, stack and decisions change only when you edit them. It reads public projects only; a private one shows up as unreadable in the digest.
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

## Claude Ship

[Claude Ship](https://code.claude.com/docs/en/claude-ship) is Anthropic's managed pull-request service: **Code Review** (generally available) posts findings, **PR Steward** (beta) pushes fixes for failing checks, conflicts and review feedback, and **Claude Approvals** (beta) approves, comments or blocks according to a policy file. It runs on Anthropic's infrastructure from the Claude GitHub App. There is no workflow to call, so the factory integrates with it through files and one status check:

| Piece | What it does |
| --- | --- |
| `ship/REVIEW.md` | Tells Code Review what is Important in a factory project: unmet criteria, missing tests, the spatial rules, hand-written colours, edited brain entries. Includes the project's own checklist and decisions. |
| `ship/.claude/approvals.yml` | The approvals policy, in observe mode. One human seat on every change; Claude approves only when Code Review has no Important finding open; Claude never approves `.github/`, `.factory/`, `.claude/`, `REVIEW.md`, `CLAUDE.md`, approved designs or recorded decisions. |
| `factory/review` commit status | The factory reviewer's verdict on the reviewed commit. Approvals cannot read labels or CI, so the two meet in the branch rule as two required checks. |
| Protected paths | A build run can no longer change `REVIEW.md`, `.claude/approvals.yml` or `.claude/classifiers/`: denied to the agent, reverted by the gate, and held by the publish job, the same as `.github/` and `.factory/`. |

The factory reviewer stays. It reads the ticket, the design and the shared brain, which Code Review does not see; Code Review runs several agents over the diff and verifies its findings. They are independent, and that is the point. Compare their findings yourself for the first weeks; nothing in the factory does it for you yet.

**How each kind of pull request moves**

| | Factory reviewer | Code Review | PR Steward | Approvals |
| --- | --- | --- | --- | --- |
| Factory pull request (opened by `github-actions`) | Reviews, sets `factory/review` | Reviews | Skips pull requests a bot opened. Rework stays with the factory (`FACTORY_AUTO_REWORK`, or re-label the ticket) | A bot opener fills no seat: you approve in GitHub, then merge |
| Your own pull request | Reviews, sets `factory/review` | Reviews | On request: `@claude steward` | You fill the seat as author. Claude's approval is the approving review a one-person repository could never get before |

**Switch it on, in this order, on one repository first**

```powershell
./Add-FactoryRepo.ps1 -RepoPath C:\dev\meet-me-halfway -ClaudeShip -OpenPr   # adds REVIEW.md and .claude/approvals.yml
```

1. Install the [Claude GitHub App](https://github.com/apps/claude) on the repository and link it. Do not grant it write access to workflows.
2. In Organization settings > Claude Ship, switch on Code Review. Read a week of reviews beside the factory's.
3. Set PR Steward to Manual. It then acts only when you comment `@claude steward`.
4. Merge the policy file. It is in observe mode: the `Claude Approvals` check reports what it would decide.
5. When the observed decisions match what you would have done, delete the `mode: observe` line and merge.
6. Add a branch rule on the default branch: require a pull request, at most one approval, dismiss stale approvals on push, and two required checks: `factory/review` and `Claude Approvals` with its source set to the Claude app, not "any source".

At your desk, `/ship` in Claude Code (2.1.330 or later, local sessions only) commits, pushes, opens the pull request, reviews it and watches it. It asks for no confirmation; the factory reviews that pull request like any other.

**What to know before relying on it**

- **Plan.** Claude Ship is for Claude Team and Enterprise organisations and is billed on usage credits, apart from the plan. Observe mode is billed too: a policy that reads `claude/code_review` starts a review. Set the monthly limits in Organization settings > Usage first.
- **Personal GitHub accounts.** The setup pages are written for a GitHub organisation. Nothing in them rules out a personal account, and nothing confirms one. Test on one repository.
- **PR Steward pushes do not pass the factory's publish job.** No secret scan, no size cap, no protected-path hold. What still stands: Claude does not approve guard-rail paths, the factory reviewer runs again on the new commit, and without workflow write the app cannot change CI. Keep Steward on Manual.
- **Approval is not merge.** No policy here lets a pull request merge with no person: the seat is always `humans`, and a factory pull request has no human author. If you turn on auto-merge, your own pull requests merge on Claude's approval alone; that is the trade a solo maintainer makes, so make it knowingly.
- **The policy cannot see CI.** Keep the project's own checks required in the branch rule.
- **Beta.** PR Steward and Approvals are in beta. The policy follows the reference as read on 2026-11-28; `@claude approvals rerun` after any change to it.

## Status of every project

`status.yml` runs twice a day, at 05:17 and 17:17 UTC (and by hand from the Actions tab). It reads each public repository you own through the GitHub API and pushes two files to the `status` branch of this repository: `status.json` for dashboards and [`STATUS.md`](../../blob/status/STATUS.md) to read on GitHub. Per repository: latest commit, commits in 7 and 30 days, open issues and pull requests, factory labels, open milestones, and the latest finished run of each workflow on the default branch.

- **Health.** `failing`: a workflow's latest run on the default branch failed. `attention`: something carries `ready-for-human`, `review-block`, `needs-info` or `design-drift`. `stale`: no push for more than 45 days. `unknown`: the sweep could not read enough to say `ok`.
- **Public only.** The `status` branch is public, so private repositories are left out on purpose.
- **No agent, no project code.** The job calls the API and nothing else. Only the publish job holds a write token, and it writes one branch.
- **Not here: sessions and tokens.** Claude Code session logs and context usage live on your machine, not on GitHub. Use the status line and a local session viewer for those.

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

This detects the stack and app folder, copies the files, creates the labels, lets Actions open pull requests, stores the secret, adds the repo to `brain/projects.txt`, and opens a pull request. Run `./Deploy-Factory.ps1` afterwards so the curate run sees the new repo. Before merging it, edit `.factory/check.sh` until it runs the project's real checks and passes locally. That file defines "done".

**4. First live run:** on the first project, label one small ticket `ready-for-agent` and read the Actions log end to end before labelling a second.

Then in Claude Code, once per project: `/mattpocock-skills:setup-matt-pocock-skills` (choose GitHub, keep the default labels).

### Your repositories

| Repo | State | What to do |
| --- | --- | --- |
| meet-me-halfway | public, app in `apps/web` (detected) | Connect first. Make `check.sh` mirror the commands in its existing `web.yml`. |
| world-population-globe | public, Node, no `test` script | The default gate fails on `npm run test`. Point `check.sh` at `typecheck`, `lint`, `build`, `verify`, or add tests first. |
| solelot | public, static `index.html`, no manifest | Nothing to gate yet. Skip until it has a test command. |
| litmap, SLG | private, not inspected | Private repos spend your plan's Actions minutes. SLG has been idle since 2024. |
| chat-with-national-map, israel-coastline-change | not on GitHub under those names | Run step 3 the day each repo is created. |

## Daily use

- Label a ticket `ready-for-agent` to start a run. `priority-1` to `priority-4` jump the queue.
- Read `review-pass` pull requests first. For `review-block`, fix it or re-apply `ready-for-agent`; the next run continues on the same branch with the review in front of it.
- `needs-info` means the run posted a question. Answer in a comment and re-apply `ready-for-agent`.
- `ready-for-human` means the attempt cap was hit or the branch was held.
- With Claude Ship: `@claude review` asks for a Code Review, `@claude steward` asks for fixes on your own pull request, `@claude approvals rerun` re-evaluates the policy.

## Settings (repository variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `FACTORY_MAX_ATTEMPTS` | `3` | Runs per ticket before `ready-for-human` |
| `FACTORY_BUILD_MODEL` / `FACTORY_REVIEW_MODEL` | `sonnet` / `opus` | Models |
| `FACTORY_BUILD_MAX_TURNS` / `FACTORY_REVIEW_MAX_TURNS` | `80` / `40` | Turn caps |
| `FACTORY_MAX_FILE_MB` | `5` | Largest file a run may add |
| `FACTORY_AUTO_REWORK` | `false` | `true` sends a blocked factory PR back to the queue without you |
| `FACTORY_CURATE_MODEL` / `FACTORY_CURATE_MAX_TURNS` | `opus` / `60` | Weekly curate run (set on this repo) |

## What protects your default branch

1. **The agent's token is read-only.** It cannot push, comment or label. Its work leaves the runner as a git bundle.
2. **A clean runner publishes.** It refuses the bundle if it touches `.github/`, `.factory/`, `REVIEW.md` or the approvals policy, adds a file over the size cap, or trips the secret scan (gitleaks, checksum-pinned; fails closed). It never checks out or runs the code.
3. **Deny rules** stop the agent editing `.github/`, `.factory/`, `REVIEW.md` and the approvals policy, or reading `.env`, key files and `secrets/`, whatever a ticket says.
4. **The gate** is the default branch's `check.sh`. The agent cannot change it.
5. **The reviewer** runs on another machine and never saw the build. It can write one report.
6. **You merge.** Nothing in the factory merges, and nothing in it approves. With Claude Ship, Claude may add an approving review where the policy allows; the policy always keeps a human seat, and no policy the factory ships lets Claude approve a change to CI, the gate, the review instructions or the policy itself. Add a branch rule on `main` that requires a pull request, so this holds even if a workflow is changed later.

Limits: the secret scan matches known key formats, not every possible secret. Code the agent runs (`npm`, `pytest`) can reach the network; the action is asked to strip secrets from those processes. Only text you wrote reaches the build prompt: the ticket and comments from repo owners and collaborators.

## Verified, and not

Verified here: workflows pass `actionlint` (callers and reusable workflows together) and `shellcheck`. Every shell step ran against scratch repositories: ticket selection, context building, pinned-skill loading, the gate, bundle hand-off, and publishing in eight outcomes, including a forged bundle that changed a workflow, a planted secret, a 6 MB file, a dead build job and a tampered result file (all held or retried as intended). Both scripts ran under PowerShell 7.4 against stand-ins for `gh`, on a monorepo, a Python repo, a static site and a dirty tree.

The brain and loop were checked the same way: the curate gather step against a scratch project (a lesson from this week collected, an old one skipped, a malformed `projects.txt` line and an unreadable repo skipped); the curate publish check against nine patches (accepted only the plain Markdown one under the allowed folders; rejected a symlink, binary, executable, rename, nested path, non-Markdown file, a forged edit to a prompt, and a `..` path); the brain fetch from `main` with fallback to `v1`; the append-only warning on five branches; cost parsing; and both PowerShell scripts under 7.4 against a stand-in `gh`.

The design system: 73 checks pass under Node 22 (`node --test design/test/*.test.mjs`), and the rendered check passes with MapLibre GL JS 6.20.0 in headless Chromium, on probe scenes and on real tiles of Florence, with labels in the bundled IBM Plex, twice with identical output. The colour maths matches colorspacious, apca-w3 and DaltonLens reference values. Every recipe's output is accepted by MapLibre's style validator. The gate judged this version against the previous tokens and kept it: none of the measures it judges moved away from its target. Read its count of improvements with care: one change is counted once per theme and emphasis, and several measures were introduced with the change they favour (the choropleth opacity, ramps that start at the ground). The honest summary is in `design/lab/benchmark/` and the findings, not in a count. Three later changes (heavier small labels, a darker muted label, a darker water label) were each kept by the gate on real tiles.

The lab's cycle: the measure and publish steps of `lab.yml` ran, as written in the workflow and under the shell flags GitHub uses (`bash -e -o pipefail`), against a scratch clone: a kept change (tokens, regenerated files, ledger rows and a finding committed; the resulting tree passes the build check and all the design checks), a discarded one (ledger rows only; a finding with broken frontmatter dropped without stopping the job), a change to a measurement parameter (discarded), and a cycle with no change. `check-patch.mjs` refused every hostile patch tried: one that also loosened a threshold, a forged header that deletes a test file, an edit to an existing finding hidden behind a junk header line, an executable, and a symlink padded with 200,000 mode lines; it accepted the legitimate ones. The step that cleans the scout's file ran against a hostile one (a non-https link, control characters, wrong shapes, extra keys) and against one that was not JSON. The brand-book hand-off in `build.yml` and `review.yml` ran on its fetch, fallback and missing-file paths, and the protected-path revert on a file name with a space and a non-ASCII letter.

Not verified: the lab's two agent jobs (they need the action and a credential), and Playwright's browser install on a GitHub runner. The city scenes are one city; no terrain has been drawn. The palettes are measured by simulation: no colour-blind reader has been asked.

The Claude Ship pieces: the wider protected-path revert against a scratch repository (a run that edited `REVIEW.md`, the root policy, a nested policy and a classifier had all four undone and its other changes kept; a clean branch was left alone); `Add-FactoryRepo.ps1` under PowerShell 7.4 with and without `-ClaudeShip`.

Not verified, because it needs a Claude Team or Enterprise organisation: anything Claude Ship does. The policy file parses as YAML and follows the published reference; no `Claude Approvals` check has evaluated it. Whether Code Review reviews pull requests opened by `github-actions` automatically is not stated in its documentation (drafts and forks are the documented exceptions); if it does not, comment `@claude review`.

The compiled views: `node --test test/*.test.mjs` (16 tests) covers lesson parsing with and without frontmatter, full and partial replacements, several entries on one date, a replacement that matches no entry, a project entry replacing a shared one, and this repository's own decision log, which resolves with nothing left for a human. The step that calls the script in `build.yml` and `review.yml` has not run on a runner.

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
| Second reviewer, fixes on request and policy-bound approval | [Claude Ship](https://code.claude.com/docs/en/claude-ship): Code Review, PR Steward, Claude Approvals |
| Evaluator a loop cannot edit, fixed budget per experiment, keep or discard | [karpathy/autoresearch](https://github.com/karpathy/autoresearch); Pareto selection from [GEPA](https://github.com/gepa-ai/gepa); edits by id, never a rewrite, from [ACE](https://arxiv.org/abs/2510.04618) |
| Shared brain, facts file, append-only dated entries, weekly playbook rewrite, cost per job | Greg Isenberg's "most AI-pilled company" list (items 1–9, 30, 38–41), adapted to a public repo |
