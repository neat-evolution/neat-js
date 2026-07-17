# @neat-evolution/environment

Problem-domain contracts for evaluating developed neural-network executors.
Algorithms describe a network; environments define the interaction and return
fitness.

## Environment contracts

`EnvironmentConfig` contains only `description` and `toFactoryOptions()`. It is
sufficient on a main thread when workers reconstruct the full environment.

`Environment` adds local evaluation methods:

```typescript
interface Environment<EFO> extends EnvironmentConfig<EFO> {
  isAsync: boolean
  evaluate(executor, context?): number
  evaluateAsync(executor, context?): Promise<number>
  evaluateBatch?(executors, contexts?): number[]
  evaluateBatchAsync?(executors, contexts?): Promise<number[]>
  evaluateGroup?(executors, context?): number[]
  evaluateGroupAsync?(executors, context?): Promise<number[]>
}
```

The two multi-executor forms have different semantics:

- `evaluateBatch` is a vectorized optimization of independent evaluations. Its
  optional `contexts` array is position-correlated and contains one isolated
  lifecycle context per executor.
- `evaluateGroup` is one semantic interaction among all participants. It
  receives one shared context whose lifecycle registrations remain keyed by
  executor.

Do not use `evaluateBatch` for matches or tournaments. Doing so conflates a
performance optimization with domain semantics and can misroute lifecycle
state.

## Lifecycle context

An environment can use its context to schedule Lamarckian writeback, register
an asynchronous end-of-evaluation finalizer, observe final fitness, and record
structured-cloneable telemetry. Each operation identifies its owning executor:

```typescript
context.scheduleWriteback(executor)
context.scheduleEvaluationFinalizer(executor, async () => finishEpisode())
context.onFitness(executor, (fitness) => observeFitness(fitness))
context.recordTelemetry(executor, 'episode.length', steps)
```

Finalizers run before writeback capture. Fitness callbacks run after capture.
The returned enrichment remains staged until the parent generation transaction
commits.

## Example group environment

```typescript
const environment = {
  description: { inputs: 9, outputs: 9 },
  isAsync: false,
  evaluate(executor) {
    return evaluatePuzzle(executor)
  },
  async evaluateAsync(executor) {
    return evaluatePuzzle(executor)
  },
  evaluateGroup([first, second], context) {
    return playMatch(first, second, context)
  },
  toFactoryOptions() {
    return { boardSize: 3 }
  },
}
```

## License

MIT. See [LICENSE](../../LICENSE).
