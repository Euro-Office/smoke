# Euro-Office smoke tests

Fast checks that a built Euro-Office artifact works: Docker images, deb/rpm packages, the Helm chart and the desktop editors.

One command brings the artifact up and runs the shared checks against it, the same locally and in CI.

![Smoke test structure](docs/structure.svg)

To update the diagram, edit `docs/structure.json` (the distro matrix comes from `distros.json`) and run `npm run diagram`.

## Status

The daily run of the packages DocumentServer's nightly built from main and of the nightly images, from [`distros.json`](distros.json). While the nightly keeps no packages, the daily run falls back to the latest release packages until [#17](https://github.com/Euro-Office/smoke/issues/17), with a warning in the run, and their badges say so, e.g. "passing (release)". The release packages run weekly on the same distros, for distro-side drift (new base images or dependencies), and show in the [workflow runs](https://github.com/Euro-Office/smoke/actions/workflows/documentserver.yml?query=event%3Aschedule), not here. The desktop editors come from the daily run of [`desktop-daily.yml`](.github/workflows/desktop-daily.yml): the builds of DesktopEditors main, or, for a leg without one, the latest release, labelled the same way. `supported` are the distros of the install docs, `candidate` others worth knowing about. A leg with expected failures (known issues, `test.fail`) shows as "known issue", one that didn't run as "unknown".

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

Needs Node.js 22 or later and Docker. Containers get `--memory 4g` and are removed afterwards.

```sh
npm ci

# a Docker image
npx smoke image --artifact ghcr.io/euro-office/documentserver:nightly

# a package, installed in a plain distro container (path or URL)
npx smoke package --artifact euro-office-documentserver_9.3.9-0_amd64.deb --distro ubuntu:24.04
npx smoke package --artifact https://github.com/Euro-Office/DocumentServer/releases/download/v9.3.9/euro-office-documentserver-9.3.9-0.x86_64.rpm --distro fedora:43

# plus DocumentServer's own @smoke e2e specs in Chromium
npx smoke package --artifact euro-office-documentserver_9.3.9-0_amd64.deb --distro ubuntu:24.04 --e2e

# the Helm chart (oci://, a .tgz URL or a checkout) in a kind cluster, with the images of a tag
npx smoke helm --artifact https://github.com/Euro-Office/Kubernetes-Docs/archive/refs/heads/main.tar.gz --image-tag nightly

# Playwright arguments go after --
npx smoke image --artifact ghcr.io/euro-office/cluster-docs:nightly --no-server -- --grep x2t
```

Reports end up in `reports/`: `junit.xml`, `html/` and the container logs.

## Targets

- `image`: runs the image as it is, with port 80 published. Images that serve nothing there, such as `cluster-docs` (its services need a database, a broker and redis next to them), run with `--no-server` and get the file checks only
- `package`: boots the distro with systemd as PID 1 (a privileged container with the host's cgroups), installs PostgreSQL, RabbitMQ and redis and then the `.deb` (Ubuntu, Debian) or `.rpm` (Fedora; Rocky and Alma Linux with EPEL and the RabbitMQ repository; openSUSE and SLES with zypper) the way the [install docs](https://github.com/Euro-Office/documentation/tree/main/docs/installation) say, nginx edits included. The package's own units start the services

- `helm`: creates a one-node [kind](https://kind.sigs.k8s.io) cluster (its node limited to 6 GB), installs the NFS provisioner, RabbitMQ and PostgreSQL the way the [chart's README](https://github.com/Euro-Office/Kubernetes-Docs#deploy-prerequisites) says (Redis only serves the non-default editor storage modes), then the chart with `images.tag` from `--image-tag` (`--set key=value` adds chart values). The checks reach the `documentserver` service on a node port and run the file checks in the converter pod (`kubectl exec`, as the image's `ds` user). Needs kind, kubectl and helm. The cluster is deleted after the run, its logs stay in `reports/`

- `desktop`: installs the desktop editors for the OS it runs on: copies the app out of a `.dmg` (or a given `.app`) into a temp folder on macOS, runs the Inno Setup `.exe` silently on Windows, `apt-get install`s the `.deb` on Linux. Windows and Linux install system-wide, so they only run in CI (`CI` set). See [Desktop](#desktop)

## Checks

- Healthcheck: `/healthcheck` answers `true` within 3 minutes. It answers `false` with status 200 when the database or broker is down
- Libraries: `ldd` over every ELF file the image or package adds outside the system directories finds no missing library. `LD_LIBRARY_PATH` holds every directory with a shared library among them, as for the services, see [Euro-Office/DocumentServer#547](https://github.com/Euro-Office/DocumentServer/issues/547)
- x2t: starts as the `ds` user and prints its usage, instead of failing to load (exit 127)
- Conversion: the conversion API with JWT turns docx, xlsx, pptx, odt, ods and odp into PDF and PDF into docx. The server fetches the files in `fixtures/` from this process by URL
- Fonts: `AllFonts.js` and `font_selection.bin` exist and aren't empty
- nginx (packages): where the install docs edit nginx, the server also answers with the nginx config the package left
- e2e (packages, `--e2e`): after the other checks, enables the example app the way the [install docs](https://github.com/Euro-Office/documentation/blob/main/docs/installation/example.md) say and runs the `@smoke` specs of [DocumentServer's `e2e/`](https://github.com/Euro-Office/DocumentServer/tree/main/e2e) (open each editor) in Chromium against the package. The specs come from the commit the package was built from: `--e2e-ref`, else the commit its `NOTICE` names, else the release tag of its version. Anything else fails instead of using main. Their reports land in `reports/e2e/`, a failing spec fails the run
- Kubernetes (helm): every pod is ready, and after a `kubectl rollout restart` of docservice and converter the server is healthy and converts again
- systemd (packages): the `ds-*` units and their backends are enabled and active, systemd restarts a killed `ds-converter` and `ds-docservice`, and the server recovers from a database and broker restart and from a container restart

Known package bugs come from [`known-issues.json`](known-issues.json), see [Known issues](#known-issues).

## Known issues

Package and desktop bugs the checks work around, so the rest of a leg still runs and shows as "known issue". Desktop entries name their legs as `<os>[:<arch>]`, e.g. `windows` or `linux:arm64`, and are expected failures of a check. Each entry is either a workaround of the install (`dummy-deb`: an empty package of the name, what `equivs` would build; `rpm-nodeps`: the requirements with the distro's names, then `rpm -i --nodeps` as the install docs do) or a check that is an expected failure:

- A workaround only applies while the package still declares the dependency and its version is below `fixedIn`; from `fixedIn` on the plain install runs, so a bug that is still there fails the leg
- An entry that no longer shows (a check that passes, or a package that installs without the workaround) passes the leg with a "set fixedIn or remove the entry" warning, so it still shows as "known issue". From `fixedIn` on, only releases warn: a nightly past it tells nothing new
- To drop an entry: delete it from `known-issues.json`, run `node scripts/matrix.mjs write` and tick it off in the overview issue. CI checks this table against the file

<!-- known-issues:start -->
All findings and where they are tracked: [Euro-Office/smoke#13](https://github.com/Euro-Office/smoke/issues/13)

| Issue | Legs | Problem | Workaround | Fixed in |
| --- | --- | --- | --- | --- |
| [Euro-Office/document-server-package@504cca3](https://github.com/Euro-Office/document-server-package/commit/504cca3c9bb4ea7e5a3f059a312d27db5f0c9791) | ubuntu:26.04 | the deb depends on libxml2, which Ubuntu 26.04 no longer has (the server bundles its own) | dummy-deb: no libxml2 | open |
| [Euro-Office/document-server-package#27](https://github.com/Euro-Office/document-server-package/pull/27) | rockylinux/rockylinux:10, almalinux:10 | the rpm requires xorg-x11-server-Xvfb, which EL 10 no longer has (unused) | rpm-nodeps: no xorg-x11-server-Xvfb | open |
| [Euro-Office/document-server-package#55](https://github.com/Euro-Office/document-server-package/issues/55) | opensuse/leap:16.0, registry.suse.com/bci/bci-base:16.0 | the rpm requires Fedora package names, and /usr/bin/psql, which no SUSE package owns (an alternatives link) | rpm-nodeps: /usr/bin/psql → postgresql, libcurl → libcurl4, liberation-mono-fonts → liberation-fonts, liberation-sans-fonts → liberation-fonts, liberation-serif-fonts → liberation-fonts, libstdc++ → libstdc++6, vim-common → vim | open |
| [Euro-Office/document-server-package#55](https://github.com/Euro-Office/document-server-package/issues/55) | registry.suse.com/bci/bci-base:16.0 | the rpm requires certbot and xorg-x11-server-Xvfb, which SLES BCI doesn't have | rpm-nodeps: no certbot, no xorg-x11-server-Xvfb | open |
| [Euro-Office/document-server-package#53](https://github.com/Euro-Office/document-server-package/issues/53) | fedora | the rpm needs the manual nginx edits of the install docs | expected failure of "nginx serves the server without manual edits" | open |
| [Euro-Office/document-server-package#54](https://github.com/Euro-Office/document-server-package/issues/54) | every package | the ds-* units are ordered after redis-server.service only, Restart=always hides it | expected failure of "the services start after the database, broker and redis" | open |
| [Euro-Office/smoke#13](https://github.com/Euro-Office/smoke/issues/13) | windows | closing the window after saving an xlsx does nothing (docx closes) | expected failure of "opens, edits and saves a xlsx" | open |
| [Euro-Office/DesktopEditors#515](https://github.com/Euro-Office/DesktopEditors/issues/515) | linux:arm64 | the arm64 deb doesn't depend on the GStreamer libraries its media plugin links | expected failure of "every ELF file finds its libraries" | open |
<!-- known-issues:end -->

## Desktop

```sh
npx smoke desktop --artifact Euro-Office-DesktopEditors-9.3.9-0-macos-arm64.dmg
npx smoke desktop --artifact https://github.com/Euro-Office/DesktopEditors/releases/download/v9.3.9/Euro-Office-DesktopEditors-9.3.9-0-macos-arm64.dmg
```

- Signature: macOS `codesign --verify --deep --strict` (intact), `spctl` and `stapler` (Gatekeeper, notarization), Windows Authenticode on every `.exe`/`.dll`. The euro-office brand ships unsigned, so a missing signature is only reported unless `--signed` is passed
- Libraries: every Mach-O file resolves its `@rpath`/`@loader_path`/`@executable_path` libraries, every PE file finds its DLLs next to it, in the app or in System32 (`llvm-objdump -p`), every ELF file passes `ldd`
- Edit: opens a docx and an xlsx the way the OS hands them over (Launch Services on macOS, the command line elsewhere), types through the DevTools protocol, saves, quits, and finds the text in the saved file. The app's CEF (Chrome 109) only lists its pages under `/json/list`, so `lib/cdp.ts` talks to them over a raw WebSocket instead of Playwright's `connectOverCDP`
- OS integration: macOS Info.plist types and the `oo-office` scheme, their Launch Services claims after `lsregister -f` (the default apps must stay as they were), the Sparkle feed offers this version or newer. Windows `OpenWithProgids` and the URL protocol in the registry. Linux `.desktop` file (`desktop-file-validate`, MIME types, scheme) and `xdg-mime` defaults

Each launch gets a temp home (`HOME`, `CFFIXED_USER_HOME`, `APPDATA`/`LOCALAPPDATA`), so `settings.xml`, which keeps the launch switches, starts empty. At its first start the app adds `asc-desktop-crypto-key` to the default keychain, on the main thread: each temp home gets its own unlocked keychain as the default (`security` runs with `HOME` set to it, so the real default keychain and search list stay as they are); `SMOKE_KEYCHAINS` overrides it with a folder that is linked as `Library/Keychains`. On a Mac outside CI the launched copy gets its own bundle id (`<id>.smoke`, re-signed ad hoc): macOS keeps preferences per bundle id in the real home, and an installed Euro-Office keeps its own. `.github/workflows/desktopeditors.yml` runs Windows (x64, arm64), macOS and Linux (deb amd64, arm64) against a release of Euro-Office/DesktopEditors or nextcloud-releases/Office-DesktopEditors; the signed Nextcloud Office builds must pass the signature checks. With `builds: main`, as [`desktop-daily.yml`](.github/workflows/desktop-daily.yml) runs it daily on main for the badges, it tests the builds of DesktopEditors main instead: the newest `<os>-packages-euro-office-<arch>` artifact of its build workflow on main, kept three days. A leg without one tests the latest release, with a warning in the run and "(release)" on its badge, until [#17](https://github.com/Euro-Office/smoke/issues/17).

## In CI

Call the reusable workflow, one job per artifact. Run the jobs one after another, the shared runners are small:

```yaml
jobs:
  smoke-image:
    uses: Euro-Office/smoke/.github/workflows/smoke.yml@<sha> # vX.Y.Z
    with:
      target: image
      artifact: ghcr.io/euro-office/documentserver:nightly

  smoke-package:
    needs: [build, smoke-image]
    uses: Euro-Office/smoke/.github/workflows/smoke.yml@<sha> # vX.Y.Z
    with:
      target: package
      artifact-name: packages-amd64 # an artifact of the calling run
      artifact: '*.deb'             # file in it, or a URL without artifact-name
      distro: ubuntu:24.04
      e2e: true                     # DocumentServer's @smoke e2e specs too
      e2e-ref: ${{ github.sha }}    # only for packages whose NOTICE names no commit
```

Pin the workflow to a release commit with its tag in a comment: the checks come from the same release, so there is one version to bump, and Renovate bumps such pins with the org preset. `smoke-ref` runs the checks from another ref, to try a branch. `artifact-repo` and `artifact-run-id` take `artifact-name` from another repository's run, public or readable with the caller's token; an empty `artifact-run-id` fails the job. The reports are uploaded as an artifact when a check fails.

This repo's [DocumentServer workflow](.github/workflows/documentserver.yml) runs the latest release images (amd64 and arm64), the Ubuntu deb with `--e2e` and the Helm chart from Kubernetes-Docs main with the release images on every pull request, and checks that the checks fail on the nightly image without libatomic. The daily run adds the nightly images, the chart with them and the packages from main, with `--e2e`, on every entry of [`distros.json`](distros.json): distro, package type, arch and tier. The packages from main are the `packages-<arch>` artifacts of DocumentServer's latest nightly (kept two days); without them the legs install the latest release instead, with a warning in the run and "(release)" on the package badges, until [#17](https://github.com/Euro-Office/smoke/issues/17). They name no source commit, so the e2e specs come from the head commit of that DocumentServer run. The weekly run (Mondays) installs the latest release packages instead and pushes no badges. A manual run takes `packages`: `main`, `release` or the id of a DocumentServer run with such artifacts, e.g. a `release/*` pull request. Manual runs of main with `main` or `release` update the badges too. `supported` are the distros the install docs cover, `candidate` the ones worth knowing about, SUSE included, which has no install docs and gets the Fedora steps with zypper. Both are report-only for now. DocumentServer reads the same file for the package legs of its release/* pull requests.

## Releasing

1. On a branch, set the `smoke-ref` defaults in `.github/workflows/smoke.yml` and `.github/workflows/desktopeditors.yml` to the new tag, e.g. `v1.2.0`, and merge it
2. Tag that commit `v1.2.0` and push the tag

Callers pinned to that commit then run the checks of `v1.2.0`.
