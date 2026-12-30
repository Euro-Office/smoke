#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Euro-Office contributors
# SPDX-License-Identifier: AGPL-3.0-only
#
# badge-jobs.sh <run id>
#
# Prints the run's jobs as JSON lines {name, conclusion, titles}, titles being
# the annotation titles of the job. A re-run of failed jobs lists the other
# jobs again without their annotations, so those are read from the attempt
# the job ran in: the first one with the same start time.
set -euo pipefail

jobs=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$1/jobs?filter=all&per_page=100" --paginate \
  --jq '.jobs[] | {id, name, conclusion, started_at, run_attempt}')

jq -sc 'group_by(.name)[] | max_by(.run_attempt) as $last
  | $last + {id: (map(select(.started_at == $last.started_at)) | min_by(.run_attempt).id)}' <<<"$jobs" |
  while read -r job; do
    titles=$(gh api "repos/$GITHUB_REPOSITORY/check-runs/$(jq .id <<<"$job")/annotations" --jq '[.[].title]')
    jq -c --argjson titles "$titles" '{name, conclusion, $titles}' <<<"$job"
  done
