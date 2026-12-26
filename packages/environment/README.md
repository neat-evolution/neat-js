# @neat-evolution/environment

Defines the task interface that describes inputs, outputs, and how to score a neural network.

Install it when you write your own task for
[`@neat-evolution/evolution-session`](../evolution-session/README.md). It is types only, with no
runtime code, and works in Node and browsers.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the package:

```sh
npm install @neat-evolution/environment
```

## A plain task

Most tasks need only four members: `description`, `isAsync`, `toFactoryOptions`, and `evaluate`.
`evaluate` receives an executor (the runnable network) and returns a finite fitness number.

```ts
import type { Environment } from '@neat-evolution/environment'

const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: (executor) => {
      let error = 0
      for (const { input, expected } of cases) {
        error += ((executor.forward(input)[0] ?? 0) - expected) ** 2
      }
      return 1 - error / cases.length
    },
  }
}
```

Pass the environment to an [evolution session](../evolution-session/README.md) to evolve networks
for it. Networks start connected with a bias, so XOR needs two inputs.

Higher fitness is better, and every score must be finite. A score that rises in small steps gives
evolution something to follow—here `1 - error / cases.length` rewards getting closer to the right
output instead of only scoring right or wrong.

## Groups and batches

Use `evaluateGroup(executors, context?)` for a match, tournament, or any interaction where networks
share one evaluation. It receives one shared context whose telemetry stays keyed to each executor.

Use `evaluateBatch(executors, contexts?)` only as a speed-up for independent scores. It receives
one isolated context per executor at the same index. If you omit it, the evaluator calls `evaluate`
in a loop.

## Context and telemetry

Every evaluation call may receive an optional `context` (`PartialEvaluationContext` from
`@neat-evolution/evaluation-runtime`). It carries:

- `rng`: a deterministic random number generator from [`@neat-evolution/utils`](../utils/README.md).
  Use it instead of `Math.random()` so seeded runs repeat.
- `recordTelemetry(executor, metric, value)`: records structured-cloneable values for an executor,
  staged until the generation finishes.

See [`@neat-evolution/telemetry`](../telemetry/README.md) for receiving metrics.

## Using workers

When a session runs in workers, each worker rebuilds the environment by calling your app's
`createEnvironment` factory with the value returned by `toFactoryOptions()`. Return plain,
structured-cloneable data (or `null` if the task has no options). Workers never load your
environment by file path (see [ADR 0008](../../docs/decisions/0008-sessions-take-objects.md)).

## Async methods

`Environment` also declares `evaluateAsync`, `evaluateBatchAsync`, and `evaluateGroupAsync` for
`isAsync: true`, though no known task uses them.

## License

MIT. See [LICENSE](../../LICENSE).
