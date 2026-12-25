---
title: Release the packages
status: closed
track: repo
created: 2026-12-25
updated: 2026-12-25
---

All 21 public packages have change files waiting in `change/`. Seven of them have never been
published. The release contains breaking changes, so apps have to move to it.

## Steps

1. Merge the pull requests of `feat/simple-session` and then `build/esm-only`. CI has to pass on both.
2. On an up-to-date `main`, check that nothing else waits: `gh pr list` and `git log origin/main -5`.
3. Start it, and wait. It takes a few minutes.

   ```sh
   gh workflow run release.yml
   gh run watch "$(gh run list --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
   ```

4. Check that the registry has the new versions. This prints 0.2.0:

   ```sh
   gh api /orgs/neat-evolution/packages/npm/evolution-session/versions --jq '.[0].name'
   ```

5. `git pull`. There is one new commit, `chore: publish [skip ci]`, with a tag for each package, and
   `change/` is empty.
6. Install `@neat-evolution/evolution-session` and `@neat-evolution/neat` in a new project outside this
   repo, and run the quick start of the [README](../../../README.md).

If step 3 stops halfway, [development.md](../../../development.md#release-process) says how to go on.

GitHub keeps new packages private, as the old ones are. An app needs a token that can read them, and
the main app has one for its CI.

## What it publishes

| Version | Packages |
| --- | --- |
| 0.2.0, for the first time | `evaluation-runtime`, `evaluation-schedule`, `evolution-session`, `logger`, `ml-core`, `telemetry`, `worker-runtime` |
| 0.4.0 | `executor` |
| 0.6.0 | `core`, `dataset-environment`, `environment`, `evaluator` |
| 0.7.0 | `cppn`, `des-hyperneat`, `es-hyperneat`, `hyperneat`, `neat`, `utils` |
| 0.8.0 | `evolution` |
| 0.10.0 | `worker-evaluator`, `worker-reproducer` |

`demo` is private: it is not bumped and not published. `evaluation-strategy`, `worker-actions`,
`worker-pool` and `worker-threads` stay in the registry at their old versions, because this repo no
longer has them.

## Done when

- [x] The `Release` workflow has run from `main` and the new versions are in the registry.
- [x] A new project can install `evolution-session` from the registry and run it.

## Log

- 2026-12-25: filed as parked. A practice release against a local registry passed on 2026-12-24, with
  a minor bump for each of the 21 packages.
- 2026-12-25: reopened, because the simple session is done.
- 2026-12-25: practised the release again after the move to ES modules, in a scratch copy that packed
  the files instead of publishing them. The versions are in the table. A project outside the repo
  installed those files, its types were right with `bundler` and `NodeNext`, and 82 seeded runs gave
  the same networks as before. The real registry and its tokens were not part of the practice.
- 2026-12-25: completed. The release workflow ran from `main`. Its commit and the tags of all 21
  packages are there, and `change/` is empty. The session that updated the main user of this library reports that it
  runs on these versions.
