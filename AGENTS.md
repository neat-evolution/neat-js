# neat-js

A neuroevolution library in TypeScript: NEAT and its variants CPPN, HyperNEAT, ES-HyperNEAT and
DES-HyperNEAT, with evaluation and reproduction in worker threads. A Yarn 4 monorepo with
Vite+ (`vp`). Every package is `packages/<name>` and is called `@neat-evolution/<name>`. The
packages publish to GitHub Packages; [development.md](development.md) has setup and releases.

## How work moves

- Work on a branch. `main` takes changes only by pull request, and a hook blocks commits to it.
- Commits are conventional: `<type>(<scope>): <subject>`. The scope is a package folder name;
  leave it out for the repo itself.
- A changed package needs a change file (`yarn change`). Merging does not publish.
- **Skill:** `neat-publish` (`.claude/skills/neat-publish/`) covers commits, pull requests, change
  files and releases.

## Toolchain

- Node is pinned in `.node-version`, Yarn in `packageManager`, Vite+ in the `catalog` of
  `.yarnrc.yml`. New dependency versions wait a week before they install.
- Vite+ is the one tool: oxfmt, oxlint, TypeScript 7, Vitest, tsdown (`vp pack`), the task runner
  and the Git hooks. The root `vite.config.ts` holds the format, lint and staged-file rules.
- Beachball does releases, commitlint checks commit messages and manypkg checks the workspaces.
- TypeScript LSP is available and the plugin is enabled.

## Commands

Run from the repo root. Do not `cd` into a package: the working folder carries over to later calls.

| Command                      | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| `yarn`                       | install, and set up the Git hooks                                 |
| `yarn build`                 | build every package that changed, dependencies first              |
| `yarn fmt` (`yarn format`)   | fix formatting and lint; `yarn fmt:check` only checks the format  |
| `yarn lint`                  | the linter alone                                                  |
| `yarn check`                 | the gate: format, lint, types, ML vocabulary, workspaces          |
| `yarn check:repo`            | `check` plus package exports and change files                     |
| `yarn test`                  | every test                                                        |
| `yarn coverage`, `yarn demo` | tests with coverage; the demo runner                              |

`check`, `lint` and `test` build first, because packages import each other's `dist/`. While
editing, run the test you are working on:

```sh
yarn test packages/neat/test/crossover.test.ts -t "name"   # one file, one test
yarn test packages/neat                                    # one package
yarn test --changed                                        # what your edits reach
```

One package, with the dependencies it needs (`build`, `check`, `format`, `lint`, `test`, and
`benchmark` where there are benchmarks):

```sh
yarn workspace @neat-evolution/neat test
yarn workspace @neat-evolution/neat add some-lib
```

For a set of packages, call the task runner. Its build task is named `pack`:

```sh
yarn vp run --filter '@neat-evolution/neat...' pack   # neat and what it depends on
yarn vp run --filter '...@neat-evolution/core' pack   # core and what depends on it
yarn vp run --last-details                            # why each task was cached or not
```

Builds are cached and tests never are. The build's inputs are listed in `pack.config.ts`; a build
that starts to read another file must list it there.

## Packages

One package owns each domain. A package may import only the packages in its row, and what those
bring with them. Add a row with every new package.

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
| `worker-reproducer`   | Reproduction in workers                                         | core, evolution, utils, worker-runtime                             |
| `neat`                | The NEAT algorithm                                              | core, evaluator, evolution                                         |
| `cppn`                | The CPPN algorithm                                              | neat, and what it uses                                             |
| `hyperneat`           | The HyperNEAT algorithm                                         | cppn, executor, and what those use                                 |
| `es-hyperneat`        | The ES-HyperNEAT algorithm                                      | hyperneat, and what it uses                                        |
| `des-hyperneat`       | The DES-HyperNEAT algorithm                                     | es-hyperneat, and what it uses                                     |
| `evolution-session`   | One configured run: population, workers, seed, saving, shutdown | every package above except dataset-environment, logger and ml-core |
| `demo` (private)      | Iris and CartPole runners, profiling                            | any package                                                        |

## Rules

- **No `!`** (non-null assertion). Narrow with a check and an early return, `continue` or throw.
- **No `any`.** Use `unknown` and narrow it. The linter warns; do not add new warnings.
- **Imports:** relative imports end in `.js`. Tests import from `vite-plus/test`.
- **Exports point at `dist/`** in ES modules (`dist/esm`) and CommonJS (`dist/cjs`), each with its
  own types. `yarn check:package-exports` checks them.
- **Worker scripts are loaded by URL.** Keep `./workerEvaluatorScript` and
  `./workerReproducerScript` as exports, next to the file that starts them. Browser apps import
  them with Vite's `?worker&url`, so code that runs in a worker must not need Node.
- **Runs repeat from a seed.** Take the RNG as an argument; do not call `Math.random()`.

## Hexagonoids

The main user of this library is `heygrady/hexagonoids`, a separate repo checked out as a worktree
at `.worktrees/hexagonoids-lamarkian/` on `feat/lamarkian`. Files there belong to that repo, and
commits go to its branch. It has its own Yarn setup and commands: `cd` into it first.
`.worktrees/CLAUDE.md` says more about worktrees.

- `hexagonoids-demo`: the training runner, the main place where the two repos meet
- `hexagonoids-environment`: the game simulation and its evaluation
- `tournament-strategy`: `GlickoStrategy`, the clean reference for evaluation strategies
- `tictactoe-demo`, `tictactoe-environment`: tournament evaluation
