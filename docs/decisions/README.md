# Decisions

One file per decision that shaped the code, in the order they were made. The date is the day the
change landed in the code.

| Decision | In one line |
| --- | --- |
| [0001: Seeded randomness](0001-seeded-randomness.md) | Every random draw comes from a generator that is passed in. |
| [0002: Gaussian formula](0002-gaussian-formula.md) | The curve is narrower than before, so older saved genomes behave differently. |
| [0003: One worker runtime](0003-worker-runtime.md) | One package owns workers, where there used to be three. |
| [0004: Evaluation schedules](0004-evaluation-schedules.md) | A schedule decides who is evaluated together, and results are applied only when complete. |
| [0005: Telemetry](0005-telemetry.md) | Metrics are sent to a sink. The library does not compute statistics. |
| [0006: Lifetime learning removed](0006-lifetime-learning.md) | Networks used to train while they were being scored. It was tested and taken out. |
| [0007: Manual releases](0007-manual-releases.md) | Merging to `main` publishes nothing (superseded by 0015). |
| [0008: Sessions take objects](0008-sessions-take-objects.md) | An app passes objects and starts its own worker file. Nothing is loaded by name or path. |
| [0009: ES modules, Node 24](0009-es-modules-node-24.md) | No CommonJS build and no support for an older Node. |
| [0010: Tested defaults](0010-tested-defaults.md) | A default setting is one that did well in our own runs. |
| [0011: Shared workers](0011-shared-workers.md) | Several populations use one set of workers, and live in a worker themselves. |
| [0012: Versions of saved genomes](0012-versions-of-saved-genomes.md) | A release refuses a saved genome that it would play differently. |
| [0013: One way to run](0013-one-way-to-run.md) | `EvolutionSession` runs every evolution. The plain loop is gone. |
| [0014: Balanced multi-species defaults](0014-balanced-multi-species-defaults.md) | Restores multi-species speciation and light structural pruning as defaults, plus named workload presets. |
| [0015: Automatic publishing via `@heygrady/publish`](0015-vibes-publish-auto.md) | Retires Beachball and publishes automatically on merge to `main` (`ciMode: "auto"`). |

## Adding one

- Write a record only for a choice that later work has to live with. Smaller choices go in the
  ticket where they were made.
- Take the next free number and name the file `NNNN-<slug>.md`. Start it with its status and date,
  then add a row above. Numbers are never reused.
- Say what was chosen, why, and what it costs.
- Give numbers with their sample size and what they do not show.
- To reverse a decision, write a new record. In the old one, change the status to
  `superseded by NNNN` and link to the new file.
