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
  evaluateAsync?(executor, context?): Promise<number>
  evaluateBatch?(executors, contexts?): number[]
  evaluateBatchAsync?(executors, contexts?): Promise<number[]>
  evaluateGroup?(executors, context?): number[]
  evaluateGroupAsync?(executors, context?): Promise<number[]>
}
```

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
structured-cloneable telemetry for an executor:

```typescript
context.recordTelemetry?.(executor, 'episode.length', steps)
```

Recorded values remain staged until the parent generation transaction commits.

## Example group environment

```typescript
const environment = {
  description: { inputs: 9, outputs: 9 },
  isAsync: false,
  evaluate(executor) {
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
