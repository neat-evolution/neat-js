# @neat-evolution/demo

Private runners for Iris, CartPole, algorithm comparisons, and profiling in this repo.

Use this package when working inside this repository to run, compare, or profile algorithms. It is
private and not published. To copy a browser app, use [`examples/`](../../examples/README.md).

## Setup

Everything runs from source on Node.js 24+ (no build step). Generate the Iris dataset once before
running Iris, comparisons, or profiling:

```sh
yarn install --immutable
node packages/demo/scripts/iris.js
```

## CartPole

```sh
# Six-seed acceptance gate (add --json for a machine-readable report)
yarn workspace @neat-evolution/demo cartpole:acceptance

# Quick smoke check across all five algorithms (default when --preset/--full is omitted)
yarn workspace @neat-evolution/demo cartpole --algorithm all --preset smoke

# Full benchmark for one algorithm
yarn workspace @neat-evolution/demo cartpole --algorithm NEAT --preset benchmark
```

Every genome in a generation is scored on the same generated starts, and starts change each
generation. A fixed unseen test set runs once after evolution and never influences selection or
stopping. In the acceptance gate, a network that reaches the target must also pass on 1,000 separate
validation starts before evolution stops. Gates compare against matched random-action controls, not
just a fixed score.

The acceptance gate requires at least five of six robust test solves, in generation 10 or earlier on
average, a mean test stability of at least `0.900`, and a lead of at least `0.200` over every
matched random-action control. The limit on the generation is there because a broken setting shows
in how long a run takes: CartPole is so easy that it gets there anyway.

`cartpole` takes `--generations`, `--population`, `--episodes`, `--test-episodes`, `--steps`,
`--fitness`, `--starts`, `--seed`, and `--threads`.

## Iris

```sh
yarn workspace @neat-evolution/demo iris --algorithm all --generations 50
```

Evolves classifiers on the Iris dataset. Use `--runs N` for matched-seed repeats and `--report PATH`
to write a JSON report.

## Does a setting help?

```sh
yarn workspace @neat-evolution/demo compare-settings sectors dodge \
  '{"population":{"populationSize":200}}' '{"config":{"neat":{"addNodeProbability":0.2}}}'
```

Trains defaults alongside each JSON setting override on the same 12 seeds with the same evaluation
budget, then scores each run's final champion on examples that it did not learn from (XOR has only
four examples, so there it is the same four):

| Task | Inputs, outputs | What it is |
| --- | --- | --- |
| `xor` | 2, 1 | needs a hidden node and a bias |
| `stripes` | 2, 1 | a picture of stripes in the shape of a V, asked for points that were not shown; chance is 0.5 |
| `iris` | 4, 3 | flowers, with 60 of the 150 held back |
| `sectors` | 48, 8 | which eighth of a ring of sensors sees the most; chance is 0.125 |
| `sectors192` | 192, 8 | the same with more sensors |
| `dodge` | 42, 3 | a small game with falling rocks, new ones each generation |

The ring and the game tell HyperNEAT, ES-HyperNEAT and DES-HyperNEAT where each input and output is. This
compares all three with NEAT, whose defaults always run first:

```sh
yarn workspace @neat-evolution/demo compare-settings sectors dodge \
  '{"algorithm":"HyperNEAT"}' '{"algorithm":"ES-HyperNEAT"}' '{"algorithm":"DES-HyperNEAT"}'
```

All three win on the ring and lose in the game.
[Decision 0010](../../docs/decisions/0010-tested-defaults.md#hyperneat) says why, with 24 runs for each.

Settings are [`EvolutionSession` options](../evolution-session/README.md) as JSON (`config`,
`genomeOptions`, or `population`, plus `algorithm` by name). Override defaults with `--seeds`,
`--evaluations`, and `--threads`. See [Settings](../../docs/settings.md) for what each setting does.

## Compare the algorithms

```sh
# All five algorithms scored on a held-out split
yarn workspace @neat-evolution/demo compare --iterations 100 --seconds 30

# HyperNEAT, ES-HyperNEAT, and DES-HyperNEAT
yarn workspace @neat-evolution/demo compare-hyperneat --iterations 100
```

## Workers and profiling

`src/dataset.worker.ts` and `src/cartpole.worker.ts` are the worker files of the two environments.
`src/workers.ts` starts them, with a limit that
[saves memory](../evolution-session/README.md#less-memory-in-node). See the
[evolution-session README](../evolution-session/README.md) for the worker pattern.

For profiling scripts, see [docs/profiling.md](./docs/profiling.md).

## License

MIT. See [LICENSE](../../LICENSE).
