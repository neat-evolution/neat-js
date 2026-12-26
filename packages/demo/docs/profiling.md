# Profiling the algorithms

How to find out why an algorithm is slow, and whether a change made it faster. All commands here run
an algorithm on the Iris dataset and make that dataset themselves when it is missing.

To run the demos, see the [demo README](../README.md). To time one function on its own, use the
benchmarks in its package, for example
`yarn workspace @neat-evolution/core benchmark test/crossover.bench.ts`.

## Find the slowest functions

```sh
yarn workspace @neat-evolution/demo profile \
  --runs 1 --method ES-HyperNEAT --iterations 15 --threadCount 4
```

This takes a few seconds. Read the table **Top bottleneck branches**. `Self ms` is the time that a
function spends itself, without the functions it calls. The table looks at the workers when there
are any, because that is where networks are built and scored. For ES-HyperNEAT the search for hidden
nodes leads the list (`packages/es-hyperneat/src/search/ConnectionSearch.ts`).

The files are in `packages/demo/.artifacts/cpuprofiles/<name>/`, which Git ignores.
`summary.json` has the same ranking as data. `profile.cpuprofile` is the main thread, and `workers/`
has one profile per worker, for Chrome DevTools.

## Check whether a change helped

One run is too noisy to judge a change by. Record ten runs before the change, and compare ten runs
after it:

```sh
# Before the change
yarn workspace @neat-evolution/demo profile:baseline:es-hyperneat

# After the change
yarn workspace @neat-evolution/demo profile:compare:es-hyperneat
```

`hyperneat` and `des-hyperneat` have the same pair. `packages/demo/package.json` has the settings
behind them. For other settings, name the baseline yourself:

```sh
yarn workspace @neat-evolution/demo profile --method NEAT --runs 10 --name before-my-change
yarn workspace @neat-evolution/demo profile --method NEAT --runs 10 --baseline before-my-change
```

Both sides need the same number of runs and the same settings. Otherwise the script says what
differs and leaves the comparison out.

**Reading the result:**

- **Baseline comparison** has the change for each metric, and less is better. `Worker CPU ms` is the
  one that a faster algorithm moves.
- **Stability check** has the spread between runs as `CV %`. Believe a change that is clearly larger
  than that. At more than 15% the script says `Stable: no`: close other programs and record both
  sides again.
- **Top bottleneck functions** is the ranking over all runs, with each function once. It shows
  whether the function you worked on moved down.

Memory is sampled on a timer. It shows a trend from run to run, not which function allocates.

## Compare a branch with `main`

`profile:compare:worktree` runs two checkouts in turn, with the same seeds, so a machine that slows
down in the meantime slows both. Use it before merging, or for several algorithms at once:

```sh
yarn workspace @neat-evolution/demo profile:compare:worktree \
  --baseline-repo <absolute folder of the other checkout> --methods NEAT,ES-HyperNEAT
```

The names are `NEAT`, `CPPN`, `HyperNEAT`, `ES-HyperNEAT` and `DES-HyperNEAT`, and `--all-methods`
takes all five. The other checkout needs its dependencies installed, and no build. Without
`--baseline-repo` it looks for `main` in `.worktrees/main`.

The report is `packages/demo/.artifacts/performance-comparison/current-vs-main/latest.md`, with a
folder for each algorithm beside it. Here a positive change in time or memory is an improvement, the
other way around than in `profile`.

Each checkout runs its own `packages/demo/scripts/perf-compare-target.js`, so both need that script.

## Options

| Option                 | `profile`                     | `profile:compare:worktree` | What it sets                             |
| ---------------------- | ----------------------------- | -------------------------- | ---------------------------------------- |
| `--method <name>`      | `ES-HyperNEAT`                | `ES-HyperNEAT`             | the algorithm                            |
| `--runs <n>`           | 5                             | 5                          | how many runs                            |
| `--iterations <n>`     | 10                            | 200                        | generations per run                      |
| `--secondsLimit <n>`   | 20                            | 30                         | time limit per run                       |
| `--threadCount <n>`    | one less than the cores, up to 4 | 4                       | workers                                  |
| `--initialMutations <n>` | the algorithm's             | the algorithm's            | mutations before the first generation    |
| `--memorySampleMs <n>` | 1000                          | 250                        | time between two memory samples          |
| `--output-dir <folder>` | `.artifacts/cpuprofiles`     | `.artifacts/performance-comparison/current-vs-main` | where the files go |
| `--verbose-training`   | off                           | off                        | print the training log                   |

`profile` also takes `--pageSize <n>`, how many genomes a worker gets at a time.
