# @neat-evolution/environment

Problem-domain contracts for evaluating developed neural-network executors.
Algorithms describe a network; environments define the interaction and return
fitness.

## Environment contracts

```ts
import type { PartialEvaluationContext as Context } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

interface Environment<EFO = unknown> {
  description: { inputs: number; outputs: number }
  toFactoryOptions: () => EFO
  isAsync: boolean
  evaluate: (executor: StaticExecutor, context?: Context) => number
  evaluateAsync?: (executor: StaticExecutor, context?: Context) => Promise<number>
  evaluateBatch?: (executors: StaticExecutor[], contexts?: readonly Context[]) => number[]
  evaluateBatchAsync?: (executors: StaticExecutor[], contexts?: readonly Context[]) => Promise<number[]>
  evaluateGroup?: (executors: StaticExecutor[], context?: Context) => number[]
  evaluateGroupAsync?: (executors: StaticExecutor[], context?: Context) => Promise<number[]>
}
```

A worker makes the environment again: it calls the app's factory with what `toFactoryOptions()`
returned, so that must be plain data.

Most environments need only `evaluate`. Set `isAsync` to use the async methods
instead; `evaluateAsync` is then required.

The two multi-executor forms have different semantics:

- `evaluateBatch` is a vectorized optimization of independent evaluations. Its
  optional `contexts` array is position-correlated and contains one isolated
  context per executor.
- `evaluateGroup` is one semantic interaction among all participants. It
  receives one shared context whose telemetry remains keyed by executor.

Do not use `evaluateBatch` for matches or tournaments. Doing so conflates a
performance optimization with domain semantics.

## Evaluation context

The context carries the deterministic `rng` for the evaluation and can record
structured-cloneable telemetry for an executor. Recorded values remain staged
until the parent generation transaction commits.

## Example

Two networks see the same numbers, and the one that comes closer to the square of a number gets the
point. A [schedule](../evaluation-schedule/README.md) decides who plays whom:

```ts
// squares.ts
import type { Environment } from '@neat-evolution/environment'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'

export function createEnvironment(options: { rounds: number }): Environment<{ rounds: number }> {
  const miss = (executor: StaticExecutor, x: number) =>
    Math.abs((executor.forward([x])[0] ?? 0) - x ** 2)

  return {
    description: { inputs: 1, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => options,
    evaluate: (executor) => 1 - miss(executor, 0.5),
    evaluateGroup: (executors, context) => {
      const rng = context?.rng ?? createRNG('squares')
      const points = executors.map(() => 0)
      for (let round = 0; round < options.rounds; round++) {
        const x = rng.gen()
        const misses = executors.map((executor) => miss(executor, x))
        const winner = misses.indexOf(Math.min(...misses))
        points[winner] = (points[winner] ?? 0) + 1
      }
      executors.forEach((executor, i) => {
        context?.recordTelemetry?.(executor, 'squares.points', points[i])
      })
      return points
    },
  }
}
```

## License

MIT. See [LICENSE](../../LICENSE).
