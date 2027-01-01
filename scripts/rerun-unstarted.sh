#!/usr/bin/env bash
# SPDX-FileCopyrightText: Euro-Office contributors
# SPDX-License-Identifier: AGPL-3.0-only
#
# rerun-unstarted.sh <run id> [rounds] [seconds before each round] [seconds between polls]
#
# Re-runs the jobs of a completed run that GitHub cancelled because no runner
# was free, one at a time, each with the jobs that need it. A job that ran is
# never re-run, whatever its result. Stops when someone cancelled the run, or
# when its workflow has a newer run on main, whose badges a re-run would replace.
set -euo pipefail
id_of_run=$1
run=repos/$GITHUB_REPOSITORY/actions/runs/$id_of_run
rounds=${2:-3} pause=${3:-600} poll=${4:-30}

# <id> <name> of each job that never got a runner
unstarted() {
  gh api "$run/jobs?per_page=100" --paginate \
    --jq '.jobs[] | select(.conclusion == "cancelled" and (.runner_id // 0) == 0) | "\(.id) \(.name)"'
}
# exits unless the run may still be re-run
check() {
  local conclusion newest
  conclusion=$(gh api "$run" --jq .conclusion)
  [[ "$conclusion" == failure ]] || { echo "the run is $conclusion, done"; exit 0; }
  newest=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?branch=main&per_page=50" \
    --jq '[.workflow_runs[] | select(.event != "pull_request") | .id] | max')
  ((newest <= id_of_run)) || { echo "run $newest is newer, done"; exit 0; }
}
workflow=$(gh api "$run" --jq .workflow_id)

for ((round = 1; round <= rounds; round++)); do
  jobs=$(unstarted)
  [[ -n "$jobs" ]] || exit 0
  echo "round $round of $rounds, in $pause s:"$'\n'"$jobs"
  sleep "$pause"
  while read -r _ name; do
    check
    # every attempt gives the jobs new ids
    id=$(unstarted | while read -r id other; do [[ "$other" != "$name" ]] || echo "$id"; done)
    [[ -n "$id" ]] || continue
    attempt=$(gh api "$run" --jq .run_attempt)
    gh api -X POST "repos/$GITHUB_REPOSITORY/actions/jobs/$id/rerun" >/dev/null
    echo "re-running $name"
    # the run still says completed for a moment after the request; a failed poll is tried again
    until state=$(gh api "$run" --jq '"\(.run_attempt) \(.status)"') &&
      [[ "$state" == *" completed" && "${state% *}" -gt "$attempt" ]]; do
      sleep "$poll"
    done
  done <<<"$jobs"
done
jobs=$(unstarted)
[[ -z "$jobs" ]] || echo "::warning::still no runner after $rounds rounds: $(cut -d' ' -f2- <<<"$jobs" | paste -sd, -)"
