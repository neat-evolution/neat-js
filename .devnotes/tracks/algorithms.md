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
- **Speed comes from doing less work for the same network.** Settings that make smaller networks are a
  choice for each experiment, and no reason to change a default.
- **This library evolves networks. It does not train them.** Gradient learning and reinforcement
  learning are not planned. [0006](../../docs/decisions/0006-lifetime-learning.md) says when to look
  again.

## Now

- Find the best defaults for each algorithm by itself
  ([261225-algorithms-own-defaults](../tickets/open/261225-algorithms-own-defaults.md)). The three
  HyperNEATs are done. CPPN still uses what was tuned on NEAT.

## Backlog

- Protect behaviour first: a full-run test
  ([261225-algorithms-full-run-test](../tickets/open/261225-algorithms-full-run-test.md)) and a
  version in saved genomes
  ([261225-algorithms-genome-version](../tickets/open/261225-algorithms-genome-version.md)).
- Treat an output that overflows the same way for every output function
  ([261225-algorithms-huge-weights](../tickets/open/261225-algorithms-huge-weights.md)).
- Remove settings of DES-HyperNEAT that make no difference
  ([261225-algorithms-des-settings](../tickets/open/261225-algorithms-des-settings.md)).
- Paint the weights of HyperNEAT with less work
  ([261225-algorithms-hyperneat-painting](../tickets/open/261225-algorithms-hyperneat-painting.md)).
- Make the demos run on a fresh clone
  ([261225-algorithms-iris-data](../tickets/open/261225-algorithms-iris-data.md)).
- Show what the indirect algorithms are for
  ([261225-algorithms-geometry-task](../tickets/open/261225-algorithms-geometry-task.md)).
- Small ones: benchmarks in `core`
  ([261225-algorithms-core-benchmarks](../tickets/open/261225-algorithms-core-benchmarks.md)) and a
  test that does not wait
  ([261225-algorithms-unawaited-mutate](../tickets/open/261225-algorithms-unawaited-mutate.md)).
- Make the code smaller ([01-package-organization](../projects/01-package-organization/README.md)
  has the reasons and the order): innovation state
  ([261225-algorithms-innovation-state](../tickets/open/261225-algorithms-innovation-state.md)),
  `cppn` without `neat`
  ([261225-algorithms-cppn-without-neat](../tickets/open/261225-algorithms-cppn-without-neat.md)),
  one `createPopulation`
  ([261225-algorithms-one-create-population](../tickets/open/261225-algorithms-one-create-population.md)),
  settings per node and link
  ([261225-algorithms-node-link-slots](../tickets/open/261225-algorithms-node-link-slots.md)) and
  the rest of the profiling scripts
  ([261225-algorithms-demo-profiling](../tickets/open/261225-algorithms-demo-profiling.md)).
