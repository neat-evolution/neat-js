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

Make your code changes in the appropriate packages. These commands build, test and check your changes:

*   `yarn build`: Build the packages that changed.
*   `yarn test`: Run all tests. `yarn test packages/neat` runs one package.
*   `yarn fmt`: Fix formatting and lint.
*   `yarn check`: Check formatting, lint, types and workspaces.

[AGENTS.md](AGENTS.md) lists the rest, and what each package owns.

[Vite+](https://viteplus.dev) runs all of them. It is a dev dependency, so `yarn` is all you need:

| Part            | Does                               | Set up in                                      |
| --------------- | ---------------------------------- | ---------------------------------------------- |
| `vp pack`       | builds `dist/esm` and `dist/cjs`   | `pack.config.ts`, `packages/*/vite.config.ts`  |
| `vp run`        | runs builds in order, and caches   | the `pack` task in `pack.config.ts`            |
| `vp check`      | format, lint and types             | `vite.config.ts`, `tsconfig.base.json`         |
| `vp test`       | Vitest                             | `vite.config.ts`, `packages/*/vite.config.ts`  |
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

The pull request starts a GitHub Actions workflow that builds, checks and tests your changes, and checks that you included change files. `yarn check:repo && yarn test` runs the same checks locally.

## Release Process

Merging to `main` does not publish anything. To release, run the `Release` workflow (`release.yml`) by hand from `main`: use **Run workflow** on the Actions page, or `gh workflow run release.yml`. It uses `beachball` to:

1.  Bump the versions of the packages based on the change files.
2.  Publish the updated packages to the package registry.
3.  Create a new git tag for the release.
