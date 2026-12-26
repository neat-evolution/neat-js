# @neat-evolution/evaluation-runtime

Defines the evaluation context passed to tasks and a stateless step agent for episode tasks.

Install this package when you write a task that types its `context` parameter as
`PartialEvaluationContext`. Most apps do not need anything else from it.

## Install

```sh
npm install @neat-evolution/evaluation-runtime
```

Configure the `@neat-evolution` registry first; see [Install](../../README.md#install).

## Evaluation context

An environment receives `PartialEvaluationContext` (built by `createBoundContext` in
[`evaluator`](../evaluator/README.md)):

| Field             | Required | What it holds                                                                    |
| ----------------- | -------- | -------------------------------------------------------------------------------- |
| `rng`             | yes      | Deterministic `RNG` for this evaluation                                          |
| `telemetry`       | no       | Optional `MetricSink` for run-wide metrics                                       |
| `recordTelemetry` | no       | `(executor, metric, value) => void` for per-genome records staged with the score |

`EvaluationContext` is the same shape with `recordTelemetry` required. Writing a second value for
the same `executor` and `metric` replaces the earlier one. Because `telemetry` and
`recordTelemetry` are optional, the same task can run directly outside an evaluator.

```ts
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

export function evaluate(
  executor: StaticExecutor,
  context: PartialEvaluationContext
): number {
  const outputs = executor.forward([1, context.rng.gen()])
  const score = outputs[0] ?? 0
  context.recordTelemetry?.(executor, 'episode.score', score)
  return score
}
```

## Step agent

`createVanillaStepAgent(executor)` wraps a `StaticExecutor` as a `StepAgent` for episode-based
tasks. It is stateless: `act(observation)` runs one forward pass and returns the raw
`Float64Array` outputs, and its other four methods do nothing. `StepAgent`, `StepOutcome`,
`StepEpisodeInfo`, and `StepEpisodeResult` describe the contract for tasks that supply their own
agent.

## License

MIT. See [LICENSE](../../LICENSE).
