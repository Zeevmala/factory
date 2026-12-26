# Brain

The factory's shared context. Sessions read it from this repository, and every review run gets a copy of this folder in `.factory-run/brain/` and reads it before it starts. The models are the same for everyone; this folder is the part that is yours.

This repository is public, so only public-safe material goes here. Customer data, private decisions, numbers you would not post, and your personal second brain belong in a private repository. Runs never read that one.

## Files

| File | What it holds | Who writes it |
| --- | --- | --- |
| `FACTS.md` | True statements about you and your projects that agents may repeat. Anything not here or in the code is left out, not guessed. | You |
| `VOICE.md` | How prose an agent writes for you should read: READMEs, PR text, docs, commit messages. | You |
| `PRINCIPLES.md` | How you decide: engineering rules, stack defaults, GIS conventions. | You |
| `STACK.md` | Default technology choices for new work, and where they do not apply. | You |
| `DECISIONS.md` | Decisions that apply across projects, with the reason and the date. | You |
| `playbooks/build.md`, `playbooks/review.md` | Lessons from past work, condensed into rules for the next. | The weekly curate run proposes; you merge |
| `playbooks/pm.md` | The departments and the release gate the `project-manager` agent judges against. | You |
| `playbooks/state-machines.md` | How to check code whose bugs are about order. | You |
| `digests/` | One file per week: what shipped, what failed, what reviews cost, what to stop. | The weekly curate run proposes; you merge |
| `projects.txt` | Repositories connected to the factory. The curate run reads their week. | `Add-FactoryRepo.ps1` |

Review runs also get the design system's brand book (`design/system/project/README.md`) as `.factory-run/design/BRANDBOOK.md`. What makes a map good, and the evidence for it, is a second brain with its own loop: `design/lab/`.

Each project also keeps its own `docs/brain/`: `DECISIONS.md` for that project and `lessons/`, one dated file per lesson, written by sessions inside their pull requests.

## Compiled views

The logs are append-only, so they are easy to write and slow to read. At the start of every review run, `scripts/brain-views.mjs` compiles two views into `.factory-run/`; a session can run the script itself:

| View | Built from | What it gives the run |
| --- | --- | --- |
| `lessons-index.md` | the project's `docs/brain/lessons/` | One line per lesson: date, ticket, tags, the rule (the file's first heading), the path. |
| `decisions-current.md` | `DECISIONS.md` here and the project's | The decisions in force. An entry a later one replaced is moved out; one replaced in part stays and points at its amendment; a replacement the log does not pin to one entry is listed for a human. A project entry may replace a shared one for that project, and the reviewer reports it unless the ticket asked for the override (observed, not yet blocking). |

Neither is committed. They are derived from the files above, which stay the authority, and no model writes them.

## Rules

1. Read before any task: `FACTS.md`, `PRINCIPLES.md`, `STACK.md` and the playbook for the role; `VOICE.md` before writing prose.
2. Never overwrite an entry. Correct a dated entry by adding a new one that says what it replaces.
3. Always date. Entries start with `YYYY-MM-DD`. Files that agents create carry the date in the name.
4. Agents propose, you approve. Nothing here changes without a pull request that you merge, and the curate run can only touch `playbooks/` and `digests/`.
5. Small beats complete. A rule that fits on one line is read; a page of caveats is skimmed.
