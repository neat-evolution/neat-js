# @neat-evolution/evaluation-runtime

Contracts for one organism evaluation. The package contains no worker transport:
tasks see the same context locally and in a worker.

## Evaluation context

`EvaluationContext` carries the deterministic `rng` for the evaluation, an
optional metric sink, and `recordTelemetry(executor, name, value)`. Environments
receive it as `PartialEvaluationContext`, where everything except `rng` is
optional.

```ts
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

function evaluate(
  executor: StaticExecutor,
  context: PartialEvaluationContext
): number {
  const score = play(executor, context.rng)
  context.recordTelemetry?.(executor, 'episode.score', score)
  return score
}
```

## Step agent

`createVanillaStepAgent(executor)` wraps an executor for episode-based tasks. It
is stateless: each observation goes through one forward pass, and the raw
outputs are the action. `StepAgent`, `StepOutcome`, `StepEpisodeInfo`, and
`StepEpisodeResult` describe the contract for tasks that supply their own agent.

## License

MIT. See [LICENSE](../../LICENSE).
