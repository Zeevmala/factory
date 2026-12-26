#!/usr/bin/env bash
# Decide whether a scheduled factory agent runs in this repository, and whether it may propose
# tickets. One person merges for every project, so agents work unasked only in the few projects
# marked active, and stop proposing when more are active than the cap allows.
#
#   active   the repository carries the topic factory-active: scheduled agents run.
#   resting  every other repository: scheduled agents skip it. What the owner starts (a label,
#            a manual run, a pull request of their own) runs in any tier.
#
# The cap is max_active in brain/portfolio.json. Over the cap, an active project's manager still
# reports, and files no new proposals. A count that cannot be read holds proposals too: a limit
# that fails open is not a limit.
#
# In:  REPO (owner/name), EVENT (github.event_name), GH_TOKEN for gh,
#      PORTFOLIO (path to portfolio.json, optional), TIER_JSON (path to write, optional)
# Out: tier, run, proposals, active, cap as key=value lines in $GITHUB_OUTPUT (stdout without it);
#      notices on stdout; the same facts as JSON in $TIER_JSON for the agent to read.
set -euo pipefail

: "${REPO:?REPO is required}" "${EVENT:?EVENT is required}"
owner=${REPO%%/*}

cap=""
if [ -n "${PORTFOLIO:-}" ] && [ -f "$PORTFOLIO" ]; then
  cap=$(jq -r '.max_active // empty' "$PORTFOLIO" 2>/dev/null || true)
fi
[[ "$cap" =~ ^[0-9]+$ ]] || cap=3

tier=resting
if topics=$(gh api "repos/$REPO" --jq '(.topics // []) | join(" ")' 2>/dev/null); then
  case " $topics " in *" factory-active "*) tier=active ;; esac
else
  echo "::warning::Could not read this repository's topics; treating it as resting."
fi

run=true
proposals=false
active=""
why=""
if [ "$tier" != active ]; then
  why="This project is resting: it does not carry the topic factory-active."
  if [ "$EVENT" = schedule ]; then
    run=false
    why="$why Scheduled agent runs skip it; start one by hand from the Actions tab, or add the topic."
  else
    why="$why It runs because you started it; no proposals are filed."
  fi
else
  active=$(gh api -X GET search/repositories -f q="user:$owner topic:factory-active archived:false" --jq '.total_count' 2>/dev/null || true)
  if [[ "$active" =~ ^[0-9]+$ ]] && [ "$active" -le "$cap" ]; then
    proposals=true
  elif [[ "$active" =~ ^[0-9]+$ ]]; then
    why="$active projects are active and the cap is $cap, so no new proposals are filed until one is rested."
  else
    active=""
    why="Could not count the active projects, so no new proposals are filed this run."
  fi
fi

[ -z "$why" ] || echo "::notice::$why"
{
  echo "tier=$tier"
  echo "run=$run"
  echo "proposals=$proposals"
  echo "active=$active"
  echo "cap=$cap"
} >> "${GITHUB_OUTPUT:-/dev/stdout}"

if [ -n "${TIER_JSON:-}" ]; then
  jq -n --arg tier "$tier" --arg why "$why" --arg active "$active" --argjson cap "$cap" \
    --argjson proposals "$proposals" \
    '{tier: $tier, active_projects: ($active | tonumber? // null), max_active: $cap, proposals: $proposals, why: $why}' \
    > "$TIER_JSON"
fi
