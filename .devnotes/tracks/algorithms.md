# Track: algorithms

**Purpose:** five algorithms that behave as described, repeat from a seed, and are shown to be worth
using. **Status:** active.

## Scope

`neat`, `cppn`, `hyperneat`, `es-hyperneat` and `des-hyperneat`, and what they are built on: `core`,
`executor`, `ml-core` and `utils`. Also `demo`, where the algorithms are tried and measured.

Not here: running an evolution inside an app. That is [session](session.md).

## Policies

- **The same seed gives the same run**
  ([0001](../../docs/decisions/0001-seeded-randomness.md)).
- **This library evolves networks. It does not train them.** Gradient learning and reinforcement
  learning are not planned. [0006](../../docs/decisions/0006-lifetime-learning.md) says when to look
  again.

## Now

- What the settings do, and better defaults
  ([261225-algorithms-settings](../tickets/open/261225-algorithms-settings.md)).

## Backlog

- Protect behaviour first: a full-run test
  ([261225-algorithms-full-run-test](../tickets/open/261225-algorithms-full-run-test.md)) and a
  version in saved genomes
  ([261225-algorithms-genome-version](../tickets/open/261225-algorithms-genome-version.md)).
- Decide on a range for the weights that a CPPN writes
  ([261225-algorithms-huge-weights](../tickets/open/261225-algorithms-huge-weights.md)).
- Make the demos run on a fresh clone
  ([261225-algorithms-iris-data](../tickets/open/261225-algorithms-iris-data.md)).
- Show what the indirect algorithms are for
  ([261225-algorithms-geometry-task](../tickets/open/261225-algorithms-geometry-task.md)).
- Find out why DES-HyperNEAT is slow
  ([261225-algorithms-des-speed](../tickets/open/261225-algorithms-des-speed.md)).
- Small ones: benchmarks in `core`
  ([261225-algorithms-core-benchmarks](../tickets/open/261225-algorithms-core-benchmarks.md)) and a
  test that does not wait
  ([261225-algorithms-unawaited-mutate](../tickets/open/261225-algorithms-unawaited-mutate.md)).
