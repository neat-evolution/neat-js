# Development Guide

This guide outlines the development workflow for this repository.

## Setup

1.  **Install Node and Yarn:** Node and Yarn versions are pinned by `.node-version` and `packageManager` in `package.json`, and managed by [Vite+](https://vite.plus). Install it with the Node and Yarn managers enabled, then check the pinned versions from the repo root:

    ```bash
    curl -fsSL https://vite.plus | VP_NODE_MANAGER=yes VP_YARN_MANAGER=yes bash
    vp env current
    ```

    Install global tools with `vp install -g <pkg>`.

2.  **Install Dependencies:** This project uses Yarn for package management. To install all dependencies, run:

    ```bash
    yarn install
    ```

    Everything comes from npmjs.com, so no token is needed. The install also sets up the Git hooks.

3.  **Older clones only:** a clone that used Husky still points Git at the old hooks, which are gone. Switch it once. The setting is shared by all worktrees of the clone:

    ```bash
    git config --unset core.hooksPath
    yarn vp hooks enable
    ```

    `yarn vp hooks status` shows whether the hooks are on.

## Development Workflow

### 1. Create a Feature Branch

All development should happen on a feature branch, not on `main`.

```bash
git checkout -b my-feature-branch
```

### 2. Make Changes

Make your code changes in the appropriate packages. [AGENTS.md](AGENTS.md) lists the commands that build, test and check them, and what each package owns. Open work is on the [board](.devnotes/board.md).

[Vite+](https://viteplus.dev) runs all of them. It is a dev dependency, so `yarn` is all you need:

| Part            | Does                               | Set up in                                      |
| --------------- | ---------------------------------- | ---------------------------------------------- |
| `vp pack`       | builds `dist` of each package      | `pack.config.ts`, `packages/*/vite.config.ts`  |
| `vp run`        | builds all packages                | `build` in `package.json`                      |
| `vp check`      | format, lint and types             | `vite.config.ts`, `tsconfig.base.json`         |
| `vp test`       | Vitest                             | `vite.config.ts`, `packages/*/vite.config.ts`  |
| `yarn test:browser` | the [examples](examples/README.md) in Chromium | `examples/test/vite.config.ts`     |
| `vp staged`     | formats and lints staged files     | `vite.config.ts`                               |
| `vp hooks`      | the Git hooks                      | `.vite-hooks/`                                 |

### 3. Commit Your Code Changes

Commit your code changes using the conventional commit format. The hooks run on each commit. They block commits to `main`, format and lint the staged files, type-check the repo, and check the message with `commitlint`.

The commit message should follow this pattern:

```
<type>(<scope>): <subject>
```

*   **type:** `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, etc.
*   **scope:** The name of the package that was changed (e.g., `core`, `neat`, `hyperneat`).
*   **subject:** A concise description of the change.

**Example:**

```bash
git commit -m "feat(core): add new feature"
```

### 4. Generate Change Files

This project uses `beachball` to manage versioning. Every package that changed needs a change file. Commit your code first, then describe what you changed.

Run the following command:

```bash
yarn change
```

This will prompt you to select the packages that have changed and to provide a description of the changes. This will generate files in the `change/` directory. The command will then automatically commit these files with the message "chore: add change files".

### 5. Push and Create a Pull Request

Push your branch to GitHub and create a pull request against the `main` branch.

```bash
git push -u origin my-feature-branch
```

The pull request starts a GitHub Actions workflow that builds, checks and tests your changes, and checks that you included change files. `yarn check:repo && yarn test && yarn test:browser` runs the same checks locally.

## Release Process

Merging to `main` does not publish anything ([0007](docs/decisions/0007-manual-releases.md)). To release, start the `Release` workflow (`release.yml`) by hand from `main`: use **Run workflow** on the Actions page, or `gh workflow run release.yml`. It builds the packages, and then `beachball`:

1.  Bumps the versions and writes the changelogs, from the change files.
2.  Publishes the packages to GitHub Packages, dependencies first. `demo` is private and stays out.
3.  Pushes one commit, `chore: publish [skip ci]`, and a tag for each package to `main`.

To see the versions and changelogs of the next release without publishing, run this in a clean checkout. The last line puts everything back:

```bash
yarn beachball bump
git diff packages
git restore change packages && git clean -f packages
```

If the workflow stops halfway, some packages are published and `main` does not know it. Fix the cause, run `yarn beachball sync --token "$(gh auth token)"` on a branch, which copies the published versions into the manifests, merge that, and start the workflow again.
