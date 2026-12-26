# Board

Open work, one row per ticket, in rough order within each track. Finished work leaves this page.
[README.md](README.md) says how tickets and tracks work.

**Now:** [261225-algorithms-own-defaults](tickets/open/261225-algorithms-own-defaults.md), the best
defaults for each algorithm by itself.

**Waiting on the owner:** [261225-repo-leftover-settings](tickets/open/261225-repo-leftover-settings.md),
one command, and whether to fold five small packages
([01-package-organization](projects/01-package-organization/README.md#open-fold-the-five-thin-packages)).

**Projects:** [01-package-organization](projects/01-package-organization/README.md), what to remove and
merge so that the code is easier to work with. Its page has the order of the tickets.

## [session](tracks/session.md)

| Ticket | What |
| --- | --- |
| [261225-session-checkpoint-copy](tickets/open/261225-session-checkpoint-copy.md) | Copy less for the checkpoint |
| [261225-session-schedule-page-size](tickets/open/261225-session-schedule-page-size.md) | Free `evaluation-schedule` from `worker-runtime` |
| [261225-session-task-interface](tickets/open/261225-session-task-interface.md) | One set of `Environment` methods, which may be async |
| [261225-session-one-way-to-run](tickets/open/261225-session-one-way-to-run.md) | Remove the plain loop, so that there is one way to run an evolution |
| [261225-session-build-once](tickets/open/261225-session-build-once.md) | Build a network once for a whole tournament |
| [261225-session-workers-inside](tickets/open/261225-session-workers-inside.md) | Move `worker-evaluator` and `worker-reproducer` inside `evolution-session` |

## [algorithms](tracks/algorithms.md)

| Ticket | What |
| --- | --- |
| [261225-algorithms-own-defaults](tickets/open/261225-algorithms-own-defaults.md) | Find the best defaults for each algorithm |
| [261225-algorithms-hyperneat-painting](tickets/open/261225-algorithms-hyperneat-painting.md) | HyperNEAT spends most of its time painting weights |
| [261225-algorithms-full-run-test](tickets/open/261225-algorithms-full-run-test.md) | Add a full-run regression test |
| [261225-algorithms-genome-version](tickets/open/261225-algorithms-genome-version.md) | Mark the version of saved genomes |
| [261225-algorithms-des-settings](tickets/open/261225-algorithms-des-settings.md) | Remove settings of DES-HyperNEAT that make no difference |
| [261225-algorithms-huge-weights](tickets/open/261225-algorithms-huge-weights.md) | Substrate weights can grow without a limit |
| [261225-algorithms-iris-data](tickets/open/261225-algorithms-iris-data.md) | The Iris demos fail on a fresh clone |
| [261225-algorithms-geometry-task](tickets/open/261225-algorithms-geometry-task.md) | Show what the indirect algorithms are for |
| [261225-algorithms-core-benchmarks](tickets/open/261225-algorithms-core-benchmarks.md) | `core` benchmarks import a package that `core` does not declare |
| [261225-algorithms-unawaited-mutate](tickets/open/261225-algorithms-unawaited-mutate.md) | A mutation test checks before the mutation is done |
| [261225-algorithms-innovation-state](tickets/open/261225-algorithms-innovation-state.md) | Replace the empty innovation-state machinery with two plain functions |
| [261225-algorithms-cppn-without-neat](tickets/open/261225-algorithms-cppn-without-neat.md) | Make `core` defaults usable so `cppn` does not depend on `neat` |
| [261225-algorithms-one-create-population](tickets/open/261225-algorithms-one-create-population.md) | Replace the five `createPopulation` copies with one helper in `evolution` |
| [261225-algorithms-node-link-slots](tickets/open/261225-algorithms-node-link-slots.md) | Remove per-node and per-link settings and state slots used only by DES-HyperNEAT |
| [261225-algorithms-demo-profiling](tickets/open/261225-algorithms-demo-profiling.md) | Remove duplicate profiling tooling from `demo` |

## [repo](tracks/repo.md)

| Ticket | What |
| --- | --- |
| [261225-repo-breaking-change-type](tickets/open/261225-repo-breaking-change-type.md) | The change file script marks breaking changes as major |
| [261225-repo-large-files](tickets/open/261225-repo-large-files.md) | Split the largest source files |
| [261225-repo-small-cleanups](tickets/open/261225-repo-small-cleanups.md) | Small cleanups from the package review |
| [261225-repo-fold-packages](tickets/open/261225-repo-fold-packages.md) | Fold `evaluation-runtime`, `logger` and `ml-core` into their neighbours |
| [261225-repo-leftover-settings](tickets/open/261225-repo-leftover-settings.md) | Remove a secret that nothing uses |

## Parked

| Ticket | Waits for |
| --- | --- |
| [261225-repo-jsdom-31](tickets/parked/261225-repo-jsdom-31.md): Upgrade jsdom to 31 | Node 24.15 |
