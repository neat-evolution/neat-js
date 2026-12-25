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

2. **Install dependencies.** Everything comes from npmjs.com, so no token is needed. The install
   also sets up the Git hooks:

   ```bash
   yarn install
   ```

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
   files, type-check the repo, and validate the message with `commitlint`:

   ```bash
   git commit -m "feat(core): add new feature"
   ```

   Use `<type>(<scope>): <subject>`. The type is one of the
   [conventional commit types](https://www.conventionalcommits.org/), mostly `feat`, `fix`,
   `refactor`, `docs`, `test` or `chore`. The scope is the name of the changed package, for example
   `core`.

4. **Add change files.** Versioning uses `beachball`. Commit your code first, then generate a
   change file for every changed package that is published:

   ```bash
   yarn change
   ```

   Select the changed packages and describe the change. `yarn change` writes files under `change/`
   and commits them as `chore: add change files`.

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

Merging to `main` does not publish anything
([decision 0007](docs/decisions/0007-manual-releases.md)). For the scripts an agent runs during
release, see `.claude/skills/neat-publish/`.

To cut a release by hand, start the `Release` workflow (`release.yml`) from `main` via **Run
workflow** in GitHub Actions or:

```bash
gh workflow run release.yml
```

The workflow runs `yarn build` and `yarn beachball publish --message "chore: publish [skip ci]"`,
publishing public packages to `https://npm.pkg.github.com` (`beachball.config.cjs`), dependencies
first (`demo` is private and skipped), and pushing a tag per package to `main`.

To preview the next versions and changelogs without publishing, run this in a clean checkout (the
last line restores everything):

```bash
yarn beachball bump
git diff packages
git restore change packages && git clean -f packages
```

If the workflow stops halfway, some packages are published and `main` does not reflect them. Fix
the cause, run `yarn beachball sync --token "$(gh auth token)"` on a branch, merge that branch, and
run `release.yml` again.
