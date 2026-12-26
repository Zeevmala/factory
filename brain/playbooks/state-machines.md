# State machines and ordering

How to check code whose bugs are about order: what happens when two things race, a message arrives late or twice, a connection drops and comes back. Unit tests pick one order; these bugs live in the orders nobody wrote down. The owner maintains this file; the curate run may add evidence to it but not rules.

## Pick the cheapest check that can see the bug

| The code | Check | Why |
|---|---|---|
| One process, one reducer or store, no timers that race (a trip planner's steps, a UI's phases, a form wizard) | Model-based test: fast-check `fc.commands` (TS/JS) or Hypothesis `RuleBasedStateMachine` (Python) against a small model of the state, with a fixed seed | Generates long sequences of actions and shrinks a failure to the shortest one. Lives in the normal test suite and the gate. |
| Timers, debounces, retries, animations inside one page | A drive scenario with `"clock": {"mode": "manual"}` and `tick` steps, plus the model-based test | The clock is stepped by hand, so "the retry fires before the response" is a scenario, not luck. See the factory's `evals/DRIVE.md`. |
| Two or more actors over a network: clients and a server, a socket that drops, writes that can be reordered, lost or replayed, something armed per connection (presence, sync, locking, leader choice, slot claims, offline queues) | A TLA+ spec of the protocol, checked by TLC in CI, plus the model-based test for each client's local state | The bug needs an interleaving of several actors that no test enumerates. TLC tries every interleaving of a small model (2–3 clients, 1–2 drops) in seconds. |
| A pipeline, a pure function, a data transform | Neither: property tests for its invariants (`PRINCIPLES.md`, 2026-12-02) | No state to race. |

TLA+ costs a day to write and an hour per protocol change to keep true. It pays when the protocol is the product (people rely on seeing each other, on not double-booking, on not losing a write) and when a wrong order would be silent. It does not pay for a reducer a model-based test can explore.

## Writing the model-based test

- Model only what the user would notice: phase, selection, counts, who is present. Not the implementation's fields.
- Commands are the real actions (add a stop, remove one, reorder, go offline, come back) with preconditions from the UI (you can't remove from an empty trip).
- After each command, check the real state against the model and the invariants (a trip's legs connect its stops in order; no stop appears twice unless added twice).
- `fc.assert(fc.property(fc.commands(all, { maxCommands: 50 }), ...), { seed: 42, numRuns: 200 })`. A fixed seed in the gate; run a wider unseeded sweep by hand when the model changes.

## Writing the spec

- Model the protocol, not the code: actors, the messages between them, what the server does atomically, what a disconnect does. One variable per thing a peer can observe.
- Write the assumptions about the platform as actions you can switch off (a write lost on disconnect, an `onDisconnect` handler that fails to arm, a message delivered after a newer one). Say in a comment which ones the platform's documentation guarantees and which you assumed.
- Safety invariants first (a slot has one holder and never changes; a participant who left has no position in the database once their socket is gone; a superseded write is never reported as current). Liveness (`<>` / `~>`) only with fairness stated.
- Keep the model small enough for TLC to finish in under a minute in CI: 2 clients, 2 slots, 1–2 drops. Bugs in these protocols show up at small sizes.
- Check it in CI with `tla2tools.jar` at a pinned version and checksum, on changes to the spec or the files it models.
- When TLC finds a trace, write the trace as a test or a drive scenario before fixing the code, so the fix is checked by the gate too.

## Where each project stands (2026-12-15)

- **meet-me-halfway:** the live session (`presence-rtdb.ts`, `useLiveSession.ts`) is the factory's one protocol worth a spec: write-once slot claims, positions removed by an `onDisconnect` that must be re-armed on every new connection, superseded writes discarded by an epoch guard, a leave that races in-flight writes. Candidate invariants: one holder per slot; no position left behind by a client whose connection is gone; the midpoint never uses a superseded write. Not written yet; the owner decides.
- **bike-nav** (`src/state/trip.ts`) and **litmap** (the reducer in `web/src/App.tsx`, with its 1.8 s tick): one process each. Model-based tests, and manual-clock scenarios for litmap's tick.
- **surfs-up, solelot, darkmap, world-population-globe:** no shared state across actors; property tests and scenarios cover them.
