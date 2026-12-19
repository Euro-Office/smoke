#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Euro-Office contributors
# SPDX-License-Identifier: AGPL-3.0-only

# Force-pushes the badges branch as a single commit: the endpoint files in
# <dir> over the ones there, so documentserver.yml and desktopeditors.yml
# keep each other's badges. Needs GH_TOKEN and GITHUB_REPOSITORY.
#   scripts/push-badges.sh <dir> <message>
# ponytail: two runs pushing at the same moment drop one's update until its next run
set -euo pipefail
dir=$1 message=$2
remote="https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY.git"
work=$(mktemp -d)
# exit 2: no such branch yet; any other failure stops here instead of dropping the other badges
status=0
git ls-remote --exit-code --heads "$remote" badges >/dev/null || status=$?
if ((status == 0)); then
  git clone -q --depth 1 --branch badges "$remote" "$work"
  rm -rf "$work/.git"
elif ((status != 2)); then
  exit "$status"
fi
cp "$dir"/*.json "$work"/
cd "$work"
git init -q -b badges
git add .
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -qm "chore: $message"
git push -qf "$remote" HEAD:badges
