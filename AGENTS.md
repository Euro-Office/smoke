# AGENTS.md

## What this repo is

Smoke tests for built Euro-Office artifacts (Docker images, deb/rpm packages, Helm chart, desktop editors): one CLI, the same locally and in CI (Node 22 + Playwright Test).

## Run locally

- `npm ci`, then `npx smoke <target> --artifact <ref>` (`image`, `package`, `helm`, `desktop`; see the README)
- Docker runs one after another, always with `--memory` (the targets pass `--memory 4g`, the helm target's kind node gets 6g). Slow matrix runs belong in CI

## Rules

- **Always** update `docs/structure.json` and run `npm run diagram` in the same PR when a target, check, caller workflow, runner, status or `distros.json` changes. CI fails on an outdated `docs/structure.svg`
- `distros.json` is the single source of truth for the distro matrix (README badge table, diagram and workflows read it)
- **Never** edit `docs/structure.svg` by hand
- Releases: follow "Releasing" in the README (the `smoke-ref` default in `smoke.yml` is the repo's own tag)
- Conventional commits, signed off (`git commit -s`)
