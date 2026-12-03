# Review instructions

Read by Claude Code Review (Claude Ship) from the default branch, for changes to the factory itself. Projects built by the factory start from `ship/REVIEW.md`.

@brain/PRINCIPLES.md
@brain/DECISIONS.md
@design/lab/PROGRAM.md

## What is Important

This repository is what every connected project runs. Report as Important:

**Workflows (`.github/workflows/`, `caller/`)**

- A job that runs an agent and holds a token that can write. The agent's job is read-only; a separate job with no agent in it publishes.
- A job with a write token that checks out, installs or runs anything a pull request, a ticket or an agent's patch supplied. It may run this repository's own dependency-free code on files whose every path it has checked.
- A third-party action, tool or skill not pinned by commit or checksum.
- `pull_request_target`, or a secret reaching a job that a fork can trigger.
- Text from an issue, a pull request, a web page or an agent written into a shell command, a workflow expression or a file path without being checked first.
- A path check loosened: the protected paths in `build.yml`, the allowed paths in `curate.yml` and `lab.yml`.
- A reusable workflow asking for a permission its callers do not grant.

**Prompts (`prompts/`)**

- An instruction that lets a run treat ticket text, diffs, web pages or another run's output as instructions.
- A run told it may change what judges it: the gate, a checklist, a threshold, a test.

**Brain (`brain/`)**

- An existing dated entry changed or deleted. Entries are append-only; a correction is a new entry that names the one it replaces.
- A statement about the owner or a project that is not in `brain/FACTS.md` and not provable from the code.
- Anything that should be private: this repository is public.

**Design system (`design/`)**

- A change to `design/tokens/` without the regenerated files, or generated files edited by hand.
- A gate in `design/lab/harness/thresholds.json` lowered, a test removed or weakened, or a measure dropped, without the reason stated in the pull request.
- A change to the evaluator (`design/lab/harness/`, `design/test/`, `design/lib/`) in the same pull request as the token change it judges.
- A ledger row or a finding edited or deleted. A finding graded E2 or E3 that names no experiment.
- Colour values, a stylesheet, icons or a font taken from a source the registry marks `principle-only`, or added with no entry in `design/NOTICE.md`.
- A rule added to the brand book with a number in it and no finding behind the number.

**Scripts (`*.ps1`)**

- A secret passed on a command line or written to a file. A destructive git command without `--force-with-lease` or its equivalent.

## Everything else

- Report at most five Nits per review.
- Do not review generated files: `design/dist/`, `design/system/project/tokens.json`, `design/lab/baseline.scorecard.json`, `design/lab/INDEX.md`, lockfiles, fonts.
- The prose follows `brain/VOICE.md`: lead with the change, short, measured claims with the command that produced them. "Should work" in a README is a Nit; an unmeasured claim under "Verified" is Important.
