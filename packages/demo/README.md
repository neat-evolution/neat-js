# @neat-evolution/demo

This private workspace contains the maintained examples, integration checks,
benchmarks, and profiling tools for the `neat-js` monorepo. It is not a public
library package. NEAT on CartPole-v1 is the primary end-to-end demo.

Everything runs from source, so there is no build. The last command makes the Iris dataset file, which
every demo except CartPole reads:

```sh
yarn install --immutable
node packages/demo/scripts/iris.js
```

## CartPole

```sh
# Six-seed acceptance gate. Add --json for a machine-readable report.
yarn workspace @neat-evolution/demo cartpole:acceptance

# Quick wiring check across all five algorithms
yarn workspace @neat-evolution/demo cartpole --algorithm all --preset smoke

# Full benchmark for one algorithm
yarn workspace @neat-evolution/demo cartpole --algorithm NEAT --preset benchmark
```

The benchmark is intentionally harder than ordinary v1. It combines wide initial
states with a dense stability fitness and reports the unmodified v1 return
separately. Stability fitness gives at most one point per surviving step and
subtracts normalized costs for pole angle (60%), cart position (20%), angular
velocity (10%), and cart velocity (10%).

Every genome in a generation is scored on the same generated starts, and the
starts change on the next generation. A fixed, separate test set is evaluated
once after evolution and never influences selection or stopping.

The acceptance gate requires at least five of six robust test solves, a mean
test stability of at least `0.900`, and a lead of at least `0.200` over every
matched random-action control.

Useful options: `--generations`, `--population`,
`--episodes`, `--test-episodes`, `--steps`, `--fitness`, `--starts`, `--seed`, and `--threads`.

## Iris

```sh
yarn workspace @neat-evolution/demo iris --algorithm all --generations 50
```

Evolves classifiers on the Iris dataset. `--runs N` repeats each algorithm with
matched seeds, and `--report PATH` writes a JSON report.

## Does a setting help?

```sh
yarn workspace @neat-evolution/demo compare-settings sectors dodge \
  '{"population":{"populationSize":200}}' '{"config":{"neat":{"addNodeProbability":0.2}}}'
```

This trains with the defaults and with each of your settings, on the same 12 seeds and with the same
number of evaluations. It then scores the last champion of each run on examples that it did not learn
from. There are four small tasks, and one run takes a few seconds:

| Task | Inputs, outputs | What it is |
| --- | --- | --- |
| `xor` | 2, 1 | needs a hidden node and a bias |
| `iris` | 4, 3 | flowers, with 60 of the 150 held back |
| `sectors` | 48, 8 | which eighth of a ring of sensors sees the most; chance is 0.125 |
| `dodge` | 42, 3 | a small game with falling rocks, new ones in every generation |

A setting is an [`EvolutionSession` option](../evolution-session/README.md) as JSON: `config`,
`genomeOptions` or `population`, and `algorithm` by its name. `--seeds`, `--evaluations` and
`--threads` change the rest. [Settings](../../docs/settings.md) explains each setting.

## Comparisons

```sh
# All five algorithms, scored on a held-out split
yarn workspace @neat-evolution/demo compare --iterations 100 --seconds 30

# HyperNEAT, ES-HyperNEAT, and DES-HyperNEAT with and without substrate biases
yarn workspace @neat-evolution/demo compare-hyperneat --iterations 100
```

## How it starts its workers

`src/dataset.worker.ts` and `src/cartpole.worker.ts` are the two worker files, one per environment.
`src/workers.ts` starts them. [The session](../evolution-session/README.md) explains the pattern.

## Profiling

See [docs/profiling.md](./docs/profiling.md).

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
