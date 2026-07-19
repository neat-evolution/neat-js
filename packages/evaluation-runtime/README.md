# @neat-evolution/evaluation-runtime

Transport-neutral contracts for one organism evaluation.

The package owns:

- `EvaluationContext` and `PartialEvaluationContext`, including deterministic
  RNG, metrics, finalizers, telemetry, and Lamarckian writeback scheduling;
- `EnvironmentRuntimeOptions`, which injects an optional `createAgent` factory
  and its `agentOptions` into an evaluation task;
- `EvaluationAgentFactory`, `TrainerFactory`, and supervised training data
  contracts;
- the shared `LearningInheritance` runtime discriminant used by trainers and
  step agents;
- the simple supervised backprop trainer at
  `@neat-evolution/evaluation-runtime/backprop`.

It deliberately contains no worker transport. Worker hydration is an evaluator
backend concern, while tasks and learners see the same context locally and in a
worker.

The supervised backprop agent requires an explicit optimizer:

```ts
import { createModuleLearnerConfig } from '@neat-evolution/evolution-session'

const learner = createModuleLearnerConfig({
  moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
  inheritance: 'lamarckian',
  options: {
    optimizer: {
      kind: 'adam',
      learningRate: 0.001,
      clipGlobalNorm: 1,
    },
    epochs: 5,
  },
})
```

One optimizer persists through the evaluation lifetime and emits typed
`LearnerUpdateMetrics`. Its moments reset for the next organism; Lamarckian
writeback commits parameters only. `EvolutionSession` derives runtime
inheritance and the default trainable executor from this learner contract;
environment code does not schedule writeback itself.

The default retained telemetry is one bounded `backprop-learner-summary` per
lifetime. Set `telemetry: 'updates'` only when per-update detail is required;
metric sinks may independently stream requested update metrics. The built-in
trainable executor uses a fused, allocation-stable full-batch accumulation path
while preserving scalar sample order and deterministic gradient reduction.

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
