#!/bin/bash
# SPDX-FileCopyrightText: 2026 Euro-Office contributors
# SPDX-License-Identifier: AGPL-3.0-only

# The desktop target in a distro container (smoke desktop --distro): adds what
# the hosted Ubuntu runners have (Xvfb, the desktop file tools, Node), then
# runs the same target as a user with sudo, as on a desktop. The target
# installs the rpm with dnf. As few packages as possible, each one may bring
# a library the rpm forgets: no ImageMagick (screenshots of failures), and
# Xvfb's libXt already hides the missing libSM. Run as root by
# bin/smoke.mjs, arguments go to smoke. SMOKE_UID: the caller's uid, which
# keeps reports/ theirs.
set -euo pipefail

dnf install -yq nodejs sudo xorg-x11-server-Xvfb xauth desktop-file-utils xdg-utils
useradd -m -o -u "${SMOKE_UID:-1000}" smoke
echo 'smoke ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/smoke
# CI: the target only installs system-wide there, here the container is the system
exec sudo -u smoke CI=1 xvfb-run -a -s '-screen 0 1600x1000x24' node bin/smoke.mjs desktop "$@"
