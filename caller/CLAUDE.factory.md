<!-- factory:start -->
## Factory

This repo uses the factory's shared toolkit. Sessions with the owner plan, build and open pull requests. The gate and a fresh-context reviewer check each change. The owner approves designs and merges.

- Approved designs live in `docs/designs/`, indexed by `docs/designs/SITEMAP.md`. A ticket implements one slice of one design and links it.
- EGM artifact directory: docs/designs/drafts
- The gate is `bash .factory/check.sh`. Run it before opening a pull request.
- Every pull request from a branch of this repo gets a review by an agent that saw only the diff, the ticket and the docs. Its verdict is the label `review-pass` or `review-block` and the commit status `factory/review`. Link the ticket in the description (`Closes #N`) so the reviewer can read what was asked. `ready-for-human` marks an issue only the owner can settle.

### Brain
Shared context lives in the factory repository's `brain/` (`../factory/brain/` beside this clone; the reviewer gets a copy in `.factory-run/brain/`); this project's own is `docs/brain/`.
- Read `brain/FACTS.md`, `brain/PRINCIPLES.md`, `brain/STACK.md` and the playbook for your role before any task, and `docs/brain/DECISIONS.md` and `docs/brain/lessons/` before changing this project. Search the decisions and lessons for the ticket's key terms before you design anything. The reviewer also gets `.factory-run/decisions-current.md` (decisions in force) and `.factory-run/lessons-index.md` (one line per lesson), compiled from these files at the start of its run; build them yourself with the factory's `scripts/brain-views.mjs`.
- Never overwrite a brain entry. Add a new dated entry that says what it replaces: `(replaces YYYY-MM-DD)`, plus that entry's opening words when the date has more than one. Replace a shared decision from this project only when the ticket asks for it.
- Always date: entries start with `YYYY-MM-DD`; new lesson files are named `docs/brain/lessons/YYYY-MM-DD-issue-N.md` and start with YAML frontmatter (`date`, `ticket`, `tags`).
- State facts about the owner or the project only if they are in `brain/FACTS.md` or provable from the code. Otherwise leave them out.

### Project manager and evals
- The `project-manager` agent in `.claude/agents/` judges where the project stands when the owner asks: the release gate from the factory's `brain/playbooks/pm.md` with evidence for each item, the critical path, what is stuck, and at most five questions for the owner. It judges and asks; it does not build. Nothing runs it on a schedule. Departments are in `docs/teams.md`.
- `.factory/evals.sh` measures what "works" means here (geometry, data, build size, the page at phone and desktop size). Check ids start with a department: `pm`, `dev`, `qa`, `data`, `geo`, `design`, `site`, `ml`. A `regression` check that fails blocks a release; a `capability` check is a target. When a bug is fixed, add the check that would have caught it. See the factory's `evals/README.md`.
- Before a design is approved, or a hard-to-reverse decision is made, run the `design-skeptic` agent on it. It appends a "Challenges" section to the design doc; each challenge is resolved there (changed, kept or checked) before approval, and a resolution that sets a rule goes into `docs/brain/DECISIONS.md`.
- Code whose bugs are about order (presence, sync, retries, reconnects, timers) is checked with a model-based test, a manual-clock scenario or a TLA+ spec, picked by the factory's `brain/playbooks/state-machines.md`.
- `.factory/scenarios/` holds scenarios that drive the app (see the factory's `evals/DRIVE.md`). A user-facing change is checked by using the app, not only by unit tests.

### Always
- Write the failing test before the code that makes it pass.
- Run the gate commands and report what they printed before saying anything passes.
- Use the terms in `GLOSSARY.md` for names. Keep changes inside the ticket.

### Ask first
Ask the owner before any of these, and wait for the answer.
- Changing `.github/` or `.factory/`: the gate, the review checklist, the evals and the scenarios are the owner's definition of done.
- Adding or upgrading a dependency the design does not name.
- Changing a public interface, a database schema, or a data format.
- Anything the ticket and the design disagree about.

### Never
- Weaken or delete a test, lint rule or type check to get to green.
- Commit credentials, `.env` files, model weights or data files.
- Push to the default branch or merge a pull request.
<!-- factory:end -->
