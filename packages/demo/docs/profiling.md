# Profiling `@neat-evolution/demo`

How to measure where the demo spends its time and memory, mostly in ES-HyperNEAT workers.

**Only `profile:des` works at the moment.** `profile`, `profile:baseline:*`, `profile:compare:*` and
`profile:experiment:worker-pipeline` stop with an error, because they still pass options in a form
that `evolution-session` no longer accepts. The repair is on the
[board](../../../.devnotes/board.md). The sections after `profile:des` describe how those commands work
once they are repaired.

## The profiler that works: `profile:des`

```bash
yarn build
node packages/demo/scripts/iris.js   # makes the dataset, needed once
yarn workspace @neat-evolution/demo profile:des --method DES-HyperNEAT --iterations 50 --analyze
```

It runs one method on Iris, then prints times and memory use and writes a `.cpuprofile` file that
Chrome DevTools can open.

- `--method <name>`: `HyperNEAT`, `ES-HyperNEAT` or `DES-HyperNEAT` (the default).
- `--iterations <n>` and `--seconds <n>`: when to stop. The default is 50 iterations and no time limit.
- `--seed <text>`: repeat the same run.
- `--local`: evaluate in the main thread, without workers.
- `--analyze`: print the slowest functions. `--n <count>` sets how many.
- `--heap`: also record what allocates memory.
- `--output <folder>`: where the files go. The default is `packages/.artifacts/cpuprofiles/`, which Git
  ignores.

## Goals

1. Find high-impact worker bottlenecks quickly (distinct functions, not noisy duplicate call paths).
2. Track CPU and memory behavior across repeated runs.
3. Compare against a valid baseline with matching run configuration.

## Main Command

Run `yarn build` first. The script builds only when there is no build at all, so without it you measure
the old code.

```bash
yarn workspace @neat-evolution/demo profile -- \
  --iterations 200 \
  --secondsLimit 30 \
  --memorySampleMs 500 \
  --runs 5
```

## Stable Baseline Workflow

Use these package scripts for repeatable method-specific loops:

```bash
# 1) Establish or refresh locked baseline (10 runs, fixed config)
yarn workspace @neat-evolution/demo profile:baseline:es-hyperneat

# 2) Compare current code to that exact baseline (same config, 10 runs)
yarn workspace @neat-evolution/demo profile:compare:es-hyperneat

# 3) HyperNEAT baseline + compare
yarn workspace @neat-evolution/demo profile:baseline:hyperneat
yarn workspace @neat-evolution/demo profile:compare:hyperneat

# 4) DES-HyperNEAT baseline + compare
yarn workspace @neat-evolution/demo profile:baseline:des-hyperneat
yarn workspace @neat-evolution/demo profile:compare:des-hyperneat
```

Baseline folder used by these scripts:
- `baseline-es-hyperneat-r10-i200-s30-t1-k100-ms500`
- `baseline-hyperneat-r10-i200-s30-t1-k100-ms500`
- `baseline-des-hyperneat-r10-i200-s60-t4-k100-ms500`

The compare script always pins `--baseline` to that folder and keeps `runCount`/config aligned, so deltas remain meaningful.
All of them run with `--quiet-training` to suppress noisy training logs.

To compare this checkout with another one, such as a worktree of `main`:

```bash
yarn workspace @neat-evolution/demo profile:compare:worktree --baseline-repo <absolute folder> --method NEAT
```

It builds both, runs them in turn with the same seeds, and writes a report to
`packages/demo/.artifacts/performance-comparison/current-vs-main/`. Each checkout uses its own copy of
the script. Without `--baseline-repo` it looks in `.worktrees/main`.

## What `profile` does

`packages/demo/scripts/profile.js` runs in phases for each run:

1. Collect CPU profile (`--cpu-prof`) plus memory summary from the profile target script.
2. Analyze profile into a JSON summary.
3. Aggregate all runs into one multi-run summary.
4. Print a compact console report focused on actionable hotspots.

Console phase logs are explicit:
- `collecting profile (...)`
- `analyzing profile (...)`

Per-phase timeouts are enforced so runs fail loudly instead of appearing frozen.

## Artifact layout

Each profiling invocation writes one folder under:
- `packages/demo/.artifacts/cpuprofiles/<run-name>/`

For multi-run (`--runs > 1`):
- `run-001/profile.cpuprofile`
- `run-001/memory.json`
- `run-001/summary.json`
- `run-001/workers/*`
- ...
- top-level aggregate: `summary.json`

For single-run (`--runs 1`):
- artifacts are written directly in the run folder.

## Important CLI options

- `--runs <n>`: number of profiling runs to average (default: `5`).
- `--name <folder-name>`: explicit artifact folder name.
- `--output-dir <dir>`: artifact root (default: `.artifacts/cpuprofiles`).
- `--baseline <folder-name>`: compare against this specific prior artifact folder.
- `--quiet-training`: silence training logs from the demo run (default when using `profile.js`).
- `--verbose-training`: show training logs (overrides quiet mode).
- `--target-timeout-ms <ms>`: timeout for profile collection phase.
- `--analyze-timeout-ms <ms>`: timeout for profile analysis phase.

All other args are passed through to the demo/profile target (for example `--method`, `--iterations`, `--secondsLimit`, `--threadCount`, `--taskCount`, `--pageSize`, `--initialMutations`, `--memorySampleMs`).

## Baseline comparison rules

Default behavior (no `--baseline`):
- picks the earlier summary with a matching config whose folder name sorts last. For runs without a
  `--name` that is the newest one of that method.

Pinned behavior (`--baseline <folder>`):
- uses exactly that folder if valid.

A baseline is only valid when:
1. It is a multi-run aggregate summary.
2. `runCount` matches.
3. Config keys match exactly:
   - `method`
   - `iterations`
   - `initialMutations`
   - `secondsLimit`
   - `threadCount`
   - `taskCount`
   - `pageSize`
   - `memorySampleMs`

If invalid, the script prints a clear reason (for example config mismatch or missing baseline).

## Report semantics

### Metrics table
- Main CPU ms
- Worker CPU ms
- Memory delta RSS MB
- Memory delta HeapUsed MB

Includes mean/median/trimmed-mean/stddev/CV/min/max and stability indicators.

### Bottlenecks table

Printed as **Top bottleneck functions** (function-first aggregation):
- each function appears once
- contexts are merged
- top context preview is shown as `... and N others`

This intentionally de-emphasizes stack containers and highlights distinct functions to fix.

## Memory sampling note

`--memorySampleMs` controls sampling cadence (for example `500` means every 500ms).
This is good for trend detection and run-to-run comparison, but does not attribute memory pressure to specific functions by itself.

## Related microbenchmarks

For targeted function-level perf checks (outside full demo variance), use Vitest benchmarks in package tests, for example:

```bash
yarn workspace @neat-evolution/core benchmark test/crossover.bench.ts
```

## Iteration Loop

1. Run compare command and identify the top actionable hotspot function.
2. Investigate path with profile summary plus focused microbench (if available).
3. Implement change, and run `yarn build`.
4. Re-run compare command.
5. Keep change only if direction is favorable in hotspot + aggregate metrics.
