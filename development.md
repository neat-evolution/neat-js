# Development Guide

Use this guide to set up a clone of neat-js, make a change, open a pull request, and cut a release.

## Setup

1. **Install Node and Yarn.** Node and Yarn versions are pinned by `.node-version` and
   `packageManager` in `package.json`, and managed by [Vite+](https://vite.plus). Install it with
   the Node and Yarn managers enabled, then verify the pinned versions from the repo root:

   ```bash
   curl -fsSL https://vite.plus | VP_NODE_MANAGER=yes VP_YARN_MANAGER=yes bash
   vp env current
   ```

   Install global tools with `vp install -g <pkg>`.

2. **Install dependencies.** `@heygrady/publish` and `@heygrady/vibes-config` are public packages
   on GitHub Packages (`https://npm.pkg.github.com`), which still requires a GitHub token with
   `read:packages` to download. Pass `GITHUB_PACKAGES_TOKEN` (or configure `~/.yarnrc.yml`):

   ```bash
   GITHUB_PACKAGES_TOKEN="$(gh auth token)" yarn install
   ```

   The install also sets up the Git hooks.

3. **Older clones only:** a clone that used Husky still points Git at the old hooks, which are gone.
   Run this once. The setting is shared by all worktrees of the clone, and `yarn install` adds the
   files that it needs in each of the others:

   ```bash
   git config --unset core.hooksPath
   yarn vp hooks enable
   ```

   `yarn vp hooks status` shows whether the hooks are on.

## The daily loop

1. **Create a feature branch.** Do all work on a branch, never on `main`:

   ```bash
   git checkout -b my-feature-branch
   ```

2. **Edit and verify.** [AGENTS.md](AGENTS.md) lists what each package owns and the root commands.
   Open work lives on the [board](.devnotes/board.md). [Vite+](https://viteplus.dev) runs the
   tooling as a dev dependency:

   | Tool                | Does                                            | Configured in                                 |
   | ------------------- | ----------------------------------------------- | --------------------------------------------- |
   | `vp pack`           | builds `dist` for each package                  | `pack.config.ts`, `packages/*/vite.config.ts` |
   | `vp run`            | builds all packages                             | `build` in `package.json`                     |
   | `vp check`          | format, lint, and types                         | `vite.config.ts`, `tsconfig.base.json`        |
   | `vp test`           | Vitest                                          | `vite.config.ts`, `packages/*/vite.config.ts` |
   | `yarn test:browser` | runs [examples](examples/README.md) in Chromium | `examples/test/vite.config.ts`                |
   | `vp staged`         | formats and lints staged files                  | `vite.config.ts`                              |
   | `vp hooks`          | Git hooks                                       | `.vite-hooks/`                                |

3. **Commit with conventional commits.** Hooks block commits to `main`, format and lint staged
   files, type-check the repo, and validate the message with `vibes-publish check-commit`:

   ```bash
   git commit -m "feat(core): add new feature"
   ```

   Use `<type>(<scope>): <subject>`. The type is one of the
   [conventional commit types](https://www.conventionalcommits.org/), mostly `feat`, `fix`,
   `refactor`, `docs`, `test` or `chore`. The scope is the name of the changed package, for example
   `core`.

4. **Preview pending versions (optional).** Versioning is computed automatically from conventional
   commits on merge to `main` via `@heygrady/publish` (`vibes.json` `publish.ciMode: "auto"`). Run
   `yarn publish:status` to see what the next merge will bump. Hand-written `.changeset/*.md` files
   are optional overrides for `1.0.0` promotions or custom release notes.

## Pull request

Push your branch and open a pull request against `main`:

```bash
git push -u origin my-feature-branch
```

Run the checks before you push:

```bash
yarn check:repo && yarn test && yarn test:browser
```

GitHub Actions runs them again, together with the CartPole acceptance test
(`yarn workspace @neat-evolution/demo cartpole:acceptance`).

## Release

Merging a pull request to `main` runs `.github/workflows/release.yml` (`yarn vibes-publish ci`,
`publish.ciMode: "auto"` in `vibes.json`; [decision 0015](docs/decisions/0015-vibes-publish-auto.md)).
When conventional commits (or optional `.changeset/*.md` overrides) bump any package, CI commits
the version bumps and `CHANGELOG.md` updates in one `[skip ci]` commit, builds, verifies packed
artifacts (`vibes-publish verify`), publishes in topological order to `https://npm.pkg.github.com`,
pushes the commit and `<folder>@<version>` tags, and creates GitHub Releases.

To rerun publishing by hand (already-published versions are skipped):

```bash
gh workflow run release.yml
```
