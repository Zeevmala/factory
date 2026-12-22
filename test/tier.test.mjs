import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "tier.sh");

// A stand-in for `gh`: the repository call prints the topics, the search call prints a count.
// Either can be told to fail, as a rate limit or an outage would.
const stub = `#!/usr/bin/env bash
echo "$*" >> "$STUB_LOG"
case "$*" in
  *search/repositories*) [ "\${STUB_ACTIVE:-fail}" = fail ] && exit 1; echo "$STUB_ACTIVE" ;;
  *repos/*) [ "\${STUB_TOPICS:-}" = fail ] && exit 1; echo "\${STUB_TOPICS:-}" ;;
  *) exit 1 ;;
esac
`;

/** Run tier.sh against the stand-in. Returns its outputs, its notices, the JSON it wrote and the gh calls. */
function decide({ event = "schedule", topics = "", active, cap, portfolio } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "factory-tier-"));
  writeFileSync(join(dir, "gh"), stub);
  chmodSync(join(dir, "gh"), 0o755);
  const env = {
    PATH: `${dir}:${process.env.PATH}`, REPO: "owner/project", EVENT: event, GH_TOKEN: "x",
    STUB_LOG: join(dir, "calls.log"), STUB_TOPICS: topics, GITHUB_OUTPUT: join(dir, "out.txt"), TIER_JSON: join(dir, "tier.json"),
  };
  if (active !== undefined) env.STUB_ACTIVE = String(active);
  if (cap !== undefined || portfolio !== undefined) {
    env.PORTFOLIO = join(dir, "portfolio.json");
    writeFileSync(env.PORTFOLIO, portfolio ?? JSON.stringify({ max_active: cap }));
  }
  writeFileSync(env.STUB_LOG, "");
  writeFileSync(env.GITHUB_OUTPUT, "");
  const run = spawnSync("bash", [script], { env, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const out = Object.fromEntries(readFileSync(env.GITHUB_OUTPUT, "utf8").trim().split("\n").map((l) => l.split("=")));
  return { out, notices: run.stdout, json: JSON.parse(readFileSync(env.TIER_JSON, "utf8")), calls: readFileSync(env.STUB_LOG, "utf8") };
}

test("a resting project skips a scheduled run and says how to start one", () => {
  const { out, notices, json, calls } = decide({ topics: "maps pwa" });
  assert.deepEqual(out, { tier: "resting", run: "false", proposals: "false", active: "", cap: "3" });
  assert.match(notices, /::notice::This project is resting.*Scheduled agent runs skip it/);
  assert.equal(json.proposals, false);
  assert.doesNotMatch(calls, /search/, "a resting project spends no search call");
});

test("a run the owner starts by hand goes ahead in a resting project, without proposals", () => {
  const { out, notices } = decide({ event: "workflow_dispatch", topics: "maps" });
  assert.deepEqual([out.tier, out.run, out.proposals], ["resting", "true", "false"]);
  assert.match(notices, /It runs because you started it/);
});

test("an active project under the cap runs and may propose", () => {
  const { out, notices, json, calls } = decide({ topics: "maps factory-active", active: 2 });
  assert.deepEqual(out, { tier: "active", run: "true", proposals: "true", active: "2", cap: "3" });
  assert.equal(notices, "");
  assert.deepEqual(json, { tier: "active", active_projects: 2, max_active: 3, proposals: true, why: "" });
  assert.match(calls, /search\/repositories -f q=user:owner topic:factory-active archived:false/);
});

test("at the cap proposals go on; over it the manager still reports and proposes nothing", () => {
  assert.equal(decide({ topics: "factory-active", active: 3 }).out.proposals, "true");
  const over = decide({ topics: "factory-active", active: 4 });
  assert.deepEqual([over.out.run, over.out.proposals, over.out.active], ["true", "false", "4"]);
  assert.match(over.notices, /4 projects are active and the cap is 3/);
});

test("a count that cannot be read holds proposals instead of letting them through", () => {
  const { out, notices, json } = decide({ topics: "factory-active" });
  assert.deepEqual([out.run, out.proposals, out.active], ["true", "false", ""]);
  assert.match(notices, /Could not count the active projects/);
  assert.equal(json.active_projects, null);
});

test("topics that cannot be read mean resting, with a warning", () => {
  const { out, notices } = decide({ topics: "fail" });
  assert.deepEqual([out.tier, out.run], ["resting", "false"]);
  assert.match(notices, /::warning::Could not read this repository's topics/);
});

test("a topic that only contains the word is not the topic", () => {
  assert.equal(decide({ topics: "not-factory-active factory-active-once" }).out.tier, "resting");
});

test("the cap comes from the portfolio file, and a file that says nothing usable means three", () => {
  const one = decide({ topics: "factory-active", active: 2, cap: 1 });
  assert.deepEqual([one.out.cap, one.out.proposals], ["1", "false"]);
  assert.equal(decide({ topics: "factory-active", active: 2, portfolio: "not json" }).out.cap, "3");
  assert.equal(decide({ topics: "factory-active", active: 2, portfolio: '{"max_active": "many"}' }).out.cap, "3");
});
