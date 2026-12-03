# Decisions

Decisions that apply to every project, and why. Append; never edit an entry. To reverse one, add a new entry that names the one it replaces. Project-only decisions go in that project's `docs/brain/DECISIONS.md`.

Format: `YYYY-MM-DD — decision. Why. (replaces YYYY-MM-DD, if it does)`

Runs read a compiled view of this log, built by `scripts/brain-views.mjs` in the factory repository, in which a replaced entry no longer binds. For the view to resolve a replacement: when the replaced date has more than one entry, follow the date with that entry's opening words, `(replaces 2026-11-16 No GCP)`; when only part of the entry changes, say so, `(replaces the hosting part of 2026-11-16 No GCP)`, and the old entry stays in force with a pointer to the new one.

- 2026-11-12 — One central factory repository; each project holds only a thin caller workflow and its own gate. A fix here reaches every project at once.
- 2026-11-12 — The factory repository is public. Public and private projects can both call it, so it never holds secrets.
- 2026-11-12 — The building agent's token is read-only; a separate clean runner scans and publishes. A run that is tricked into misbehaving still cannot push.
- 2026-11-12 — One build at a time per repository. Parallel builds would race on shared files and on the ticket queue.
- 2026-11-12 — Releases go out by moving the `v1` branch, not a tag, so a release is an ordinary push.
- 2026-11-15 — Shared context lives in `brain/` in this repository and holds only public-safe material. Private context goes in a separate private repository that runs do not read.
- 2026-11-15 — Lessons are written one file per lesson, with the date in the name. Concurrent pull requests then never conflict on a shared file.
- 2026-11-15 — The weekly curate run may change only `brain/playbooks/` and `brain/digests/`, through a pull request. Facts, voice, principles and decisions are yours alone.
- 2026-11-15 — Runs read `brain/` from the factory's `main` branch; prompts and workflows stay on `v1`. Brain is content: an approved playbook change should be live on merge, without a code release.
- 2026-11-15 — Every run records its cost and turn count on the ticket or PR. A job that costs more than it saves gets fixed or dropped.
- 2026-11-16 — Lesson files start with YAML frontmatter (`date`, `ticket`, `tags`). Searchable by tag, readable in Obsidian, and the curate run can group repeated causes.
- 2026-11-16 — Stack defaults live in `brain/STACK.md` and bind new services and new dependency choices only. A global "modern stack only" rule would make reviewers reject correct code in projects built on something else.
- 2026-11-16 — No GCP. Stack defaults stay provider-neutral and no hosting platform is chosen yet; a run that needs one asks.
- 2026-11-16 — GitHub is the platform, static-first: Pages for frontends and static geodata, Actions for batch jobs, ghcr.io for images. Backend add-ons (database, API host, object storage) are chosen per design, one per need, and recorded there. Keeps cost and moving parts near zero until a project needs a server. (replaces the "no hosting platform chosen yet" part of the 2026-11-16 No GCP entry)
- 2026-11-28 — Claude Ship runs beside the factory, not inside it. It is a managed service with no workflow entry point, so the factory ships its policy as files: `REVIEW.md` for Code Review and `.claude/approvals.yml` for Approvals, in observe mode first. The factory reviewer stays and reports as the `factory/review` commit status; two independent reviewers disagree usefully.
- 2026-11-28 — Claude may add an approval; it never replaces a person. Every policy the factory ships keeps one human seat on every change and keeps Claude off the paths that decide how work is built, checked and reviewed. You still merge. (refines the 2026-11-12 read-only-token entry: an approving review is now possible, a merge by an agent is not)
- 2026-11-28 — A build run may not edit `REVIEW.md`, `.claude/approvals.yml` or `.claude/classifiers/`, the same as `.github/` and `.factory/`. A run that could rewrite what its reviewer is told has no reviewer.
- 2026-11-28 — The design system judges itself by measurement. A lab (`design/lab/`) scores every token change with a harness a person owns, draws it in a real renderer, and keeps a change only if something short of its target improves and nothing moves away from one. A palette that looks right and measures worse is not kept.
- 2026-11-28 — The lab's loop follows the factory's split and adds one: the run that reads the web cannot write, the run that changes tokens cannot read the web, the job that judges has no agent in it, and a person merges. A loop that can reach its evaluator learns to pass.
- 2026-11-28 — The lab remembers in git: sources with their licence and what may be taken from them, hypotheses, every experiment kept or discarded, and findings with an evidence grade and a review date. A discarded experiment is recorded as carefully as a kept one.
- 2026-11-28 — Build and review runs receive the design system's brand book with the brain. It binds only where a project loads Cartowolf; a run does not introduce the design system unless a design says to.
- 2026-12-01 — Runs get two compiled views of the brain, rebuilt at the start of every build and review run and never committed: an index of the project's lessons and the decisions in force. Lesson file names carry no topic and append-only logs leave every reader to resolve replacements; a committed index would bring back the merge conflicts that one file per lesson avoids. The logs and lesson files stay the authority.
- 2026-12-02 — A new review rule is observed before it is enforced: the reviewer reports its hits without blocking, the weekly digest counts them against what you did, and you promote it by hand. A rule nobody has seen fire can block good work as easily as bad. Starts with the two decision-log rules and the property-test checklist item.
