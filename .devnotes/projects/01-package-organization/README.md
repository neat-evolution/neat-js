# Package organization

**Question:** Is this repository well organized, or is there work to burn down to put things in the
right place and make it easier to work with and maintain?

**Answer:** The package boundaries are mostly right: clear names, no import cycles, no undeclared
imports, and one written ownership table ([docs/package-map.md](../../../docs/package-map.md)). What
makes the code harder than it needs to be sits inside the packages. Three layers were built for a
more general library than the one that exists, and five small packages exist mainly to serve one
neighbour. Removing the three layers and folding the five packages leaves 17 packages instead of 22
and well over 2,000 fewer lines, with the same features for an app that uses `evolution-session`.

This page is for whoever picks up one of the tickets: what was decided, what stays as it is, and in
which order to work. Its facts were read from commit `f9ef41f3` on 2026-12-25. Who imports what, the
XOR comparison and the profilers were checked by running or searching the code. The line counts are
estimates.

The main app has finished its move to `evolution-session` and runs on the released packages. A new
schedule is being written there against `evaluation-schedule`: additions to `evaluation-schedule`
are welcome, while changes to what is already there need a heads-up first.

## Decisions

The owner answered three of the four questions on 2026-12-25. One is open.

### Open: fold the five thin packages?

The owner leans towards yes and wants to look further first. **Recommendation:** fold all five. Each
line below can be decided on its own.

| Package | Who uses it today | If it goes | What speaks for keeping it |
| --- | --- | --- | --- |
| `logger` (130 lines) | `evolution`, for the lines that `evolve()` prints | Nothing to move: its last user goes with the plain loop | Nothing found |
| `evaluation-runtime` (78 lines) | Everyone who writes a task, for one type; `demo`, for the step agent | The type moves to `environment`, where a task author already is. The main app changes two imports | Nothing found |
| `worker-reproducer` (293 lines) | `evolution-session` | A folder in `evolution-session` | Someone who wants breeding in workers with a loop of their own. With one way to run, nobody is left who would |
| `worker-evaluator` (591 lines) | `evolution-session`, and `demo` through a session | A folder in `evolution-session` | The same |
| `ml-core` (334 lines) | `executor` for activations, `dataset-environment` for loss and accuracy | Each half moves to its one user | It would be the start of a training package. Training is parked with no date ([0006](../../../docs/decisions/0006-lifetime-learning.md)), and the functions are easy to take out again |

All five are published already. They stay in the registry at their last version, like
`worker-threads`, `worker-pool`, `worker-actions` and `evaluation-strategy`.

**Waits for it:** [261225-repo-fold-packages](../../tickets/open/261225-repo-fold-packages.md) and
[261225-session-workers-inside](../../tickets/open/261225-session-workers-inside.md).

### Decided: one way to run an evolution

`evolution-session` is the one way. The plain loop goes: `evolve()`, `createReproducer`,
`LocalEvaluator` and the five run helpers. A session without `createWorker` is the local run.

It costs a little speed on trivial tasks: 60 generations of 150 networks on XOR took 348 ms in a
session without workers and 120 ms in the plain loop, about 4 ms per generation. The gap stops
mattering once a task takes a few milliseconds. Work:
[261225-session-one-way-to-run](../../tickets/open/261225-session-one-way-to-run.md).

### Decided: tasks may be async

No task is async today, and the owner wants to keep the possibility. It has real uses: a game or
simulation that runs in another worker or on a server, scores that come back from the GPU, and data
that has to be loaded first.

`Environment` keeps the feature and loses the second set of methods: `evaluate`, `evaluateGroup` and
`evaluateBatch` may each return a value or a promise. The factory that makes an environment in a
worker may return a promise too, which it cannot today. Work:
[261225-session-task-interface](../../tickets/open/261225-session-task-interface.md).

### Decided: `demo` keeps `profile`

The owner left the choice to the review. Both profilers ran the same ES-HyperNEAT job with four
workers. `profile` reads the workers' profiles and named the substrate search as the cost.
`profile:des` reads the main thread only and named message passing. `profile` also runs all five
algorithms and compares with an earlier run. Work:
[261225-algorithms-demo-profiling](../../tickets/open/261225-algorithms-demo-profiling.md).

## What stays

- **One package per algorithm** (`neat`, `cppn`, `hyperneat`, `es-hyperneat`, `des-hyperneat`): an
  app downloads only the ones it imports
  ([0008](../../../docs/decisions/0008-sessions-take-objects.md)).
- **`evolution`** imports no algorithm, and `worker-reproducer` reuses its breeding instead of
  copying it.
- **`core` as one package**, with **`executor` separate**: an app running a saved champion needs
  only `executor`.
- **`worker-runtime` on its own**, with no imports from this repo: the main app uses it for its own
  worker jobs too.
- **`evaluation-schedule`**: apps write custom schedules against it without pulling in an
  evaluator.
- **`telemetry` and `utils`**: small, but `telemetry` has six importers and `utils` owns the one
  seeded random generator ([0001](../../../docs/decisions/0001-seeded-randomness.md)).
- **`evolution-session`** as the front door, with a main entry that imports no algorithm.
- **No new `substrate` or `Connections` package**: only about 100 lines would move, and nothing
  would get easier.

## What goes and why

The five small packages are under [Decisions](#open-fold-the-five-thin-packages). The rest:

### Three layers built for more than there is

- **A second way to run an evolution.** Outside tests, nobody uses `evolve()`, `createReproducer`,
  `LocalEvaluator`, or the five run helpers (`neat()` through `deshyperneat()`). Keeping them
  around costs roughly 550–830 lines and already causes drift: with the same seed on XOR, the
  plain loop and the session produce different networks, and the indirect run helpers return the
  last generation's best while `neat()` and `cppn()` return the best of the run. Only the plain
  loop emits `generation` and `run-summary` metrics.
- **An innovation-state protocol that carries nothing.** Innovation numbers are computed purely
  from the two node keys; the state class has no fields and nothing overrides it. Removing the
  state classes, factories, context slots, empty DES map, `enableCustomState`, and worker-to-main
  redirect message leaves two plain functions in `core`.
- **Per-node and per-link settings and state for one algorithm.** Four algorithms fill those slots
  with `null`, and DES-HyperNEAT passes the same object for both node and link. The type machinery
  behind it—22 context slots, 21 `*Of` helpers, and six type parameters repeated across nine
  declarations—exists only for that one case.

### Copies and leftovers

- **Five copies of `createPopulation`.** Most of each file (73–96%) is copied from HyperNEAT's, and
  they are the only reason why algorithm packages import `evolution` and `evaluator`. A bug in the
  copies, which changed the exported defaults, had to be fixed for each algorithm.
- **`cppn` depending on `neat` for empty defaults.** `cppn` imports `neat` only because `core`'s
  base classes throw instead of providing usable defaults. Fixing `core` lets `cppn`, `hyperneat`,
  and `es-hyperneat` drop `neat`.
- **Unused `Environment` surface.** Nobody in this repo or the main app writes an async
  environment or calls `evaluateIndependent`, yet the interface asks every author to face six
  evaluate methods and an `isAsync` flag.
- **Two profiling scripts in `demo` that share 129 lines,** `profile-target.js` and
  `perf-compare-target.js`. The second profiler is already gone.

## Order of work

Steps that change what the main app imports should each land in one release with a heads-up first.

| Step | Ticket | Size | Notes & coordination |
| --- | --- | --- | --- |
| 0 | [261225-algorithms-full-run-test](../../tickets/open/261225-algorithms-full-run-test.md) *(existing)* | — | Seeded full-run safety net for all five algorithms. Every later step matches it or explains why not. |
| 1 | [261225-repo-small-cleanups](../../tickets/open/261225-repo-small-cleanups.md) | small | Independent faults and dead code. Links [261225-session-schedule-page-size](../../tickets/open/261225-session-schedule-page-size.md) (announce any breaking change to `evaluation-schedule`), [261225-repo-large-files](../../tickets/open/261225-repo-large-files.md), and [261225-algorithms-core-benchmarks](../../tickets/open/261225-algorithms-core-benchmarks.md) rather than repeating them. |
| 2 | [261225-repo-fold-packages](../../tickets/open/261225-repo-fold-packages.md) | small | Fold `evaluation-runtime` and `ml-core`. Waits for the open decision. Main app updates two `evaluation-runtime` imports; `ml-core` is internal. `logger` goes with step 5. |
| 2 | [261225-session-task-interface](../../tickets/open/261225-session-task-interface.md) | medium | One set of methods that may be async. Main app drops `isAsync` from its environments. Check first that its new schedule does not use `evaluateIndependent`. |
| 3 | [261225-algorithms-innovation-state](../../tickets/open/261225-algorithms-innovation-state.md) | large | Internal, except the checkpoint version bump (coordinate with [261225-algorithms-genome-version](../../tickets/open/261225-algorithms-genome-version.md)). |
| 3 | [261225-algorithms-cppn-without-neat](../../tickets/open/261225-algorithms-cppn-without-neat.md) | medium | After innovation state; internal. |
| 4 | [261225-algorithms-one-create-population](../../tickets/open/261225-algorithms-one-create-population.md) | medium | One `createPopulation` in `evolution`; internal. |
| 5 | [261225-session-one-way-to-run](../../tickets/open/261225-session-one-way-to-run.md) | large | Decided. Main app does not import `evaluator` or `evolution`. |
| 5 | [261225-session-workers-inside](../../tickets/open/261225-session-workers-inside.md) | medium | After one way to run, and the open decision. Main app does not import either worker package. |
| 6 | [261225-algorithms-node-link-slots](../../tickets/open/261225-algorithms-node-link-slots.md) | large | Start with a prototype on DES-HyperNEAT; internal. Coordinate with [261225-repo-large-files](../../tickets/open/261225-repo-large-files.md) around `CoreGenome.ts`. |
| 7 | [261225-algorithms-demo-profiling](../../tickets/open/261225-algorithms-demo-profiling.md) | medium | Whenever convenient; internal. |
