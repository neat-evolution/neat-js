# @neat-evolution/evaluation-runtime

Transport-neutral contracts for one organism evaluation.

The package owns:

- `EvaluationContext` and `PartialEvaluationContext`, including deterministic
  RNG, metrics, finalizers, telemetry, and Lamarckian writeback scheduling;
- `EnvironmentRuntimeOptions`, which injects an optional `createAgent` factory
  and its `agentOptions` into an evaluation task;
- `EvaluationAgentFactory`, `TrainerFactory`, and supervised training data
  contracts;
- the simple supervised backprop trainer at
  `@neat-evolution/evaluation-runtime/backprop`.

It deliberately contains no worker transport. Worker hydration is an evaluator
backend concern, while tasks and learners see the same context locally and in a
worker.

```ts
import type {
  EnvironmentRuntimeOptions,
  PartialEvaluationContext,
} from '@neat-evolution/evaluation-runtime'

function evaluate(
  executor: StaticExecutor,
  runtime: EnvironmentRuntimeOptions,
  context: PartialEvaluationContext
) {
  const agent = runtime.createAgent?.(
    executor,
    runtime.agentOptions ?? {},
    context
  )
  // Run the task with the injected agent.
}
```
