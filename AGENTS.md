# neat-js

A neuroevolution library in TypeScript: NEAT and its variants CPPN, HyperNEAT, ES-HyperNEAT and
DES-HyperNEAT, with evaluation and reproduction in worker threads. A Yarn 4 monorepo with
Vite+ (`vp`). Every package is `packages/<name>` and is called `@neat-evolution/<name>`. The
packages publish to GitHub Packages; [development.md](development.md) has setup and releases.

## How work moves

- **Tracks and tickets.** [.devnotes/board.md](.devnotes/board.md) lists the open work. Each track
  (`.devnotes/tracks/<track>.md`) is an area of work and says what is next. A ticket is one file in
  `.devnotes/tickets/open/`, or `parked/` while it waits for something. Add a line to the day's log
  (`.devnotes/log/<YYYY-MM-DD>.md`) when you start or finish something.
  [.devnotes/README.md](.devnotes/README.md) has the formats.
- **Decisions** that later work has to live with are in [docs/decisions/](docs/decisions/README.md).
  Read the ones for your area before you change its design.
- Work on a branch. `main` takes changes only by pull request, and a hook blocks commits to it.
- Commits are conventional ([development.md](development.md) has the format). The scope is a
  package folder name; leave it out for the repo itself.
- A changed package is versioned and published automatically on merge to `main` from conventional
  commits via `@heygrady/publish` (`vibes.json` `publish.ciMode: "auto"`,
  [0015](docs/decisions/0015-vibes-publish-auto.md)). Hand-written `.changeset/*.md` files are
  optional overrides for `1.0.0` promotions or custom release notes.

## Toolchain

- Node is pinned in `.node-version`, Yarn in `packageManager`, Vite+ in the `catalog` of
  `.yarnrc.yml`. New dependency versions wait a week before they install.
- Vite+ is the one tool: oxfmt, oxlint, TypeScript 7, Vitest, tsdown (`vp pack`), the task runner
  and the Git hooks. [development.md](development.md) says which file sets up each part.
- `@heygrady/publish` handles versioning, packed-artifact verification, commit-message linting,
  and releases; `manypkg` checks the workspaces.

## Commands

Run from the repo root. Do not `cd` into a package: the working folder carries over to later calls.

| Command                      | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| `yarn`                       | install, and set up the Git hooks                                 |
| `yarn build`                 | build what a release publishes, in `packages/*/dist`              |
| `yarn fmt` (`yarn format`)   | fix formatting and lint; `yarn fmt:check` only checks the format  |
| `yarn lint`                  | the linter alone                                                  |
| `yarn check`                 | the gate: format, lint, types, ML vocabulary, workspaces          |
| `yarn check:repo`            | `check` plus package exports and change files                     |
| `yarn test`                  | every test in `packages/`                                         |
| `yarn test:browser`          | the examples in Chromium ([examples](examples/README.md))         |
| `yarn coverage`, `yarn demo` | tests with coverage; the Iris demo (its README has a first step)  |

Nothing needs a build first. Packages import each other's TypeScript source, which Node 24 can run.
While editing, run the test you are working on:

```sh
yarn test packages/neat/test/crossover.test.ts -t "name"   # one file, one test
yarn test packages/neat                                    # one package
yarn test --changed                                        # what your edits reach
yarn test full-runs                                        # do seeded runs still give the same networks?
```

One package (`check`, `format`, `lint`, `test`, `build`, and `benchmark` where there are benchmarks):

```sh
yarn workspace @neat-evolution/neat test
yarn workspace @neat-evolution/neat add some-lib
```

## Packages

One package owns each domain. A package may import only the packages in its row, and what those
bring with them. Add a row with every new package. [docs/package-map.md](docs/package-map.md) shows
what each one imports today, and the path of one generation through them.

| Package               | Owns                                                            | May depend on                                                      |
| --------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------ |
| `utils`               | Seeded random numbers, small array helpers                      | —                                                                  |
| `ml-core`             | Activation functions, losses, metrics                           | —                                                                  |
| `logger`              | Logging by channel                                              | —                                                                  |
| `telemetry`           | Metric records and recorders                                    | —                                                                  |
| `worker-runtime`      | Worker transport, pools and messages, in Node and browsers      | —                                                                  |
| `core`                | Genome, node, link, configuration and algorithm contracts       | utils                                                              |
| `executor`            | Runs a phenotype as a network                                   | core, ml-core                                                      |
| `evaluation-runtime`  | The context one evaluation receives                             | executor, telemetry, utils                                         |
| `environment`         | The contract of a task that scores an executor                  | core, evaluation-runtime, executor                                 |
| `dataset-environment` | Supervised tasks from a dataset                                 | environment, ml-core, and what those use                           |
| `evaluation-schedule` | Which genomes are evaluated alone, in pages or in groups        | core, telemetry, utils, worker-runtime                             |
| `evaluator`           | Evaluates a population in this thread, as one transaction       | environment, evaluation-schedule, and what those use               |
| `worker-evaluator`    | The same, in workers                                            | evaluator, worker-runtime, and what those use                      |
| `evolution`           | Population, species, reproduction and the evolution loop        | core, evaluator, logger, telemetry, utils                          |
| `evolution-optimizer` | Zero-dependency continuous optimizers (SNES, ES, PGPE, CMA-ES)  | —                                                                  |
| `worker-reproducer`   | Reproduction in workers                                         | core, evolution, utils, worker-runtime                             |
| `neat`                | The NEAT algorithm                                              | core, evaluator, evolution                                         |
| `cppn`                | The CPPN algorithm                                              | neat, and what it uses                                             |
| `hyperneat`           | The HyperNEAT algorithm                                         | cppn, executor, and what those use                                 |
| `es-hyperneat`        | The ES-HyperNEAT algorithm                                      | hyperneat, and what it uses                                        |
| `des-hyperneat`       | The DES-HyperNEAT algorithm                                     | es-hyperneat, and what it uses                                     |
| `evolution-session`   | Configured runs: population, workers, seed, saving, shutdown    | the algorithms, worker packages, and what those use                |
| `demo` (private)      | Iris and CartPole runners, profiling                            | any package                                                        |

## Rules

- **No `!`** (non-null assertion). Narrow with a check and an early return, `continue` or throw.
- **No `any`.** Use `unknown` and narrow it. The linter warns; do not add new warnings.
- **Imports:** relative imports end in `.ts`, as Node needs. Tests import from `vite-plus/test`.
- **Only types that Node can remove** (`erasableSyntaxOnly`): no `enum`, and no `public` or `private`
  in the parameters of a constructor. Use a constant object, and write the fields out.
- **ES modules only, for Node 24** ([0009](docs/decisions/0009-es-modules-node-24.md)). In a manifest,
  `exports` points at `src/`, and `publishConfig.exports` at the same files in `dist/`. Change both.
  `yarn check:package-exports` packs the packages, then installs and runs them.
- **The library ships no worker files.** An app writes its own and starts it with
  `new Worker(new URL('./x.worker.ts', import.meta.url))`. Bundlers find the file only when that is
  written in the app. A worker receives its code as objects, never as a module path or a name
  ([0008](docs/decisions/0008-sessions-take-objects.md)).
- **Code that runs in a worker or a page must not need Node.**
- **Runs repeat from a seed.** Take the RNG as an argument; do not call `Math.random()`.

## Layout

```text
packages/      the library, one folder per package, and the private demo
examples/      three browser apps and the test that runs them in Chromium; not workspaces
scripts/       checks that `yarn check` and `yarn check:repo` run
change/        change files that wait for the next release
docs/          decisions, settings and the package map; a guide to one package is in that package
.devnotes/     the board, tracks, tickets and daily log
.vite-hooks/   the Git hooks
.operator/     files passed between a person and an agent; Git ignores all but its README
.local/        cache, scratch files and data; ignored by Git
.worktrees/    other checkouts, each with its own branch or repo; ignored by Git
```

## Who uses it

[heygrady/hexagonoids](https://github.com/heygrady/hexagonoids) is the main user of this library. It
evolves players for a game of Asteroids on a sphere and for tic-tac-toe. Look there for real use, and
check it when a public interface changes. It installs published versions, so `main` here can be ahead
of it.
