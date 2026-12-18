# Euro-Office smoke tests

Fast checks that a built Euro-Office artifact works: Docker images and deb/rpm packages now, the Nextcloud integration and the desktop editors later.

One command brings the artifact up and runs the shared checks against it, the same locally and in CI.

## Run locally

Needs Node.js 22 or later and Docker. Containers get `--memory 4g` and are removed afterwards.

```sh
npm ci

# a Docker image
npx smoke image --artifact ghcr.io/euro-office/documentserver:nightly

# a package, installed in a plain distro container (path or URL)
npx smoke package --artifact euro-office-documentserver_9.3.9-0_amd64.deb --distro ubuntu:24.04
npx smoke package --artifact https://github.com/Euro-Office/DocumentServer/releases/download/v9.3.9/euro-office-documentserver-9.3.9-0.x86_64.rpm --distro fedora:43

# Playwright arguments go after --
npx smoke image --artifact ghcr.io/euro-office/cluster-docs:nightly -- --grep x2t
```

Reports end up in `reports/`: `junit.xml`, `html/` and the container logs.

## Targets

- `image`: runs the image as it is, with port 80 published. When nothing answers HTTP there within 2 minutes, as with `cluster-docs` (its services need a database, a broker and redis next to them), only the file checks run and the server checks are skipped
- `package`: installs a `.deb` (Ubuntu, Debian) or `.rpm` (Fedora) with PostgreSQL, RabbitMQ and redis in the same container, then starts the services from their systemd units, as the container has no systemd. Rocky and other EL distros aren't set up yet, they need EPEL and a RabbitMQ repository

## Checks

- Healthcheck: `/healthcheck` answers `true` within 3 minutes. It answers `false` with status 200 when the database or broker is down
- Libraries: `ldd` over every ELF file the image or package adds outside the system directories finds no missing library. `LD_LIBRARY_PATH` holds every directory with a shared library among them, as for the services, see [Euro-Office/DocumentServer#547](https://github.com/Euro-Office/DocumentServer/issues/547)
- x2t: starts as the `ds` user and prints its usage, instead of failing to load (exit 127)
- Conversion: the conversion API with JWT turns docx, xlsx, pptx, odt, ods and odp into PDF and PDF into docx. The server fetches the files in `fixtures/` from this process by URL
- Fonts: `AllFonts.js` and `font_selection.bin` exist and aren't empty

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
```

Pin the workflow to a release commit with its tag in a comment: the checks come from the same release, so there is one version to bump, and Renovate bumps such pins with the org preset. `smoke-ref` runs the checks from another ref, to try a branch. The reports are uploaded as an artifact when a check fails.

This repo's own CI runs the latest release images and deb on every pull request, and checks that the checks fail on the nightly image without libatomic. The daily run adds the nightly images and the other distros.

## Releasing

1. On a branch, set the `smoke-ref` default in `.github/workflows/smoke.yml` to the new tag, e.g. `v1.2.0`, and merge it
2. Tag that commit `v1.2.0` and push the tag

Callers pinned to that commit then run the checks of `v1.2.0`.
