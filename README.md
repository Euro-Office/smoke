# Euro-Office smoke tests

Checks that a built Euro-Office artifact installs, starts and works: Docker images, deb/rpm packages, the Helm chart and the desktop editors. One command, the same locally and in CI.

![Smoke test structure](docs/structure.svg)

## Status

Daily runs of DocumentServer's nightly (images, Helm chart, packages) and of DesktopEditors main. Without a main build a leg tests the latest release and its badge says "(release)", until [#17](https://github.com/Euro-Office/smoke/issues/17).

Green: passing. Yellow: a known issue, tracked in [#13](https://github.com/Euro-Office/smoke/issues/13). Red: failing. Grey: didn't run. `Supported` distros are those of the [install docs](https://github.com/Euro-Office/documentation/tree/main/docs/installation), `candidate` ones are worth knowing about.

<!-- status:start -->
**Supported packages**

| Distro | amd64 | arm64 |
| --- | --- | --- |
| ubuntu:24.04 | [![package-ubuntu-24.04-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-24.04-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-ubuntu-24.04-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-24.04-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| ubuntu:26.04 | [![package-ubuntu-26.04-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-26.04-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-ubuntu-26.04-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-26.04-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| debian:12 | [![package-debian-12-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-debian-12-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-debian-12-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-debian-12-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| debian:13 | [![package-debian-13-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-debian-13-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-debian-13-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-debian-13-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| fedora:44 | [![package-fedora-44-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-fedora-44-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-fedora-44-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-fedora-44-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| fedora:45 | [![package-fedora-45-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-fedora-45-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-fedora-45-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-fedora-45-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |

**Candidate packages**

| Distro | amd64 | arm64 |
| --- | --- | --- |
| ubuntu:22.04 | [![package-ubuntu-22.04-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-22.04-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-ubuntu-22.04-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-ubuntu-22.04-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| rockylinux/rockylinux:10 | [![package-rockylinux-rockylinux-10-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-rockylinux-rockylinux-10-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-rockylinux-rockylinux-10-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-rockylinux-rockylinux-10-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| almalinux:10 | [![package-almalinux-10-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-almalinux-10-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-almalinux-10-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-almalinux-10-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| opensuse/leap:16.0 | [![package-opensuse-leap-16.0-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-opensuse-leap-16.0-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-opensuse-leap-16.0-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-opensuse-leap-16.0-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| registry.suse.com/bci/bci-base:16.0 | [![package-registry.suse.com-bci-bci-base-16.0-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-registry.suse.com-bci-bci-base-16.0-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![package-registry.suse.com-bci-bci-base-16.0-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/package-registry.suse.com-bci-bci-base-16.0-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |

**Nightly images**

| Image | amd64 | arm64 |
| --- | --- | --- |
| documentserver | [![image-documentserver-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/image-documentserver-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) | [![image-documentserver-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/image-documentserver-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |
| cluster-docs | [![image-cluster-docs-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/image-cluster-docs-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |  |

**Helm chart with the nightly images**

| Chart | amd64 | arm64 |
| --- | --- | --- |
| docs (Kubernetes-Docs main) | [![helm-docs-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/helm-docs-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule) |  |

**Desktop editors of DesktopEditors main**

| Package | amd64 | arm64 |
| --- | --- | --- |
| Windows (.exe) | [![desktop-windows-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/desktop-windows-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/desktop-daily.yml?query=event%3Aschedule) | [![desktop-windows-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/desktop-windows-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/desktop-daily.yml?query=event%3Aschedule) |
| macOS (.dmg) |  | [![desktop-macos-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/desktop-macos-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/desktop-daily.yml?query=event%3Aschedule) |
| Linux (.deb) | [![desktop-linux-amd64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/desktop-linux-amd64.json)](https://github.com/Euro-Office/smoke/actions/workflows/desktop-daily.yml?query=event%3Aschedule) | [![desktop-linux-arm64](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Euro-Office/smoke/badges/desktop-linux-arm64.json)](https://github.com/Euro-Office/smoke/actions/workflows/desktop-daily.yml?query=event%3Aschedule) |
<!-- status:end -->

## Run locally

Needs Node.js 22+ and Docker (containers get `--memory 4g`). Reports land in `reports/`.

```sh
npm ci
npx smoke image   --artifact ghcr.io/euro-office/documentserver:nightly
npx smoke package --artifact euro-office-documentserver_9.3.10-0_amd64.deb --distro ubuntu:24.04 --e2e
npx smoke helm    --artifact https://github.com/Euro-Office/Kubernetes-Docs/archive/refs/heads/main.tar.gz --image-tag nightly
npx smoke desktop --artifact Euro-Office-DesktopEditors-9.3.10-0-macos-arm64.dmg
npx smoke image   --artifact ghcr.io/euro-office/cluster-docs:nightly --no-server -- --grep x2t  # Playwright args after --
```

## What it checks

| Target | Brings up | Checks |
| --- | --- | --- |
| `image` | the image as is, port 80 (`--no-server`: file checks only) | healthcheck, libraries, x2t, conversion, fonts |
| `package` | a distro container with systemd, PostgreSQL, RabbitMQ, Redis, then the package as the install docs say | the above, plus nginx, systemd units (order, restart, recovery, reboot) and with `--e2e` DocumentServer's `@smoke` specs |
| `helm` | a kind cluster (needs kind, kubectl, helm) with the chart's prerequisites, then the chart | the image checks, plus ready pods and a rollout restart |
| `desktop` | the app for the runner's OS (`.dmg`, `.exe`, `.deb`) | signatures, libraries, OS integration, opens/edits/saves a docx and xlsx |

The specs in [`checks/`](checks) say what each check does. A missing desktop signature fails only with `--signed` (the euro-office brand ships unsigned).

## Known issues

Bugs found by the smoke tests are tracked in [#13](https://github.com/Euro-Office/smoke/issues/13). [`known-issues.json`](known-issues.json) lets a leg keep running past them: an install workaround (`dummy-deb`, `rpm-nodeps`) or an expected failure of one check. Once a bug no longer shows, the leg warns "set fixedIn or remove the entry". Dropping an entry: delete it and tick it off in #13.

## In CI

Call the reusable workflow, pinned to a release commit (Renovate bumps it):

```yaml
jobs:
  smoke-package:
    needs: build
    uses: Euro-Office/smoke/.github/workflows/smoke.yml@<sha> # vX.Y.Z
    with:
      target: package
      artifact-name: packages-amd64 # an artifact of this run, or artifact-repo + artifact-run-id
      artifact: '*.deb'
      distro: ubuntu:24.04
      e2e: true
```

Every input (`smoke-ref`, `e2e-ref`, `artifact-repo`, ...) is described in [`smoke.yml`](.github/workflows/smoke.yml). Desktop: [`desktopeditors.yml`](.github/workflows/desktopeditors.yml) with a release or `builds: main`.

This repo runs:

| When | What |
| --- | --- |
| Pull request | release images, Ubuntu deb with e2e, Helm, a known-broken image must fail |
| Daily | nightly images, Helm, main packages on every [`distros.json`](distros.json) entry; DesktopEditors main. Updates the badges |
| Weekly (Monday) | release packages on every distro, for distro drift. No badges |
| Manual | `packages`: `main`, `release` or a DocumentServer run id |

DocumentServer runs the package legs itself on `release/*` pull requests, from the same `distros.json`.

## Releasing

1. Set the `smoke-ref` defaults in `smoke.yml` and `desktopeditors.yml` to the new tag, merge
2. Tag that commit and push the tag
