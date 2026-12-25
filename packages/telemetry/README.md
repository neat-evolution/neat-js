# @neat-evolution/telemetry

Typed metric-sink and record-transport boundaries used by evolution,
evaluation, and workers. This package transports values; it does not compute
metrics or descriptive statistics.

## Metric sinks

`MetricSink<TMetrics>` exposes three operations:

- `wants(name)` lets producers skip unrequested work;
- `record(name, value)` preserves the value type associated with that name;
- optional `flush()` completes buffered delivery at a lifecycle boundary.

`toJSON()` returns the structured-cloneable subscription and buffer
configuration used to hydrate worker-side sinks.

An environment records metrics with `context.telemetry`, also in a worker. A session passes its sink
on, and only the metrics that the sink wants cross to the main thread:

```ts
// main.ts
import type { Environment } from '@neat-evolution/environment'
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createMemoryMetricSink } from '@neat-evolution/telemetry'

const environment: Environment<null> = {
  description: { inputs: 1, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor, context) => {
    const output = executor.forward([1])[0] ?? 0
    context?.telemetry?.record('output', output)
    return output
  },
}

const telemetry = createMemoryMetricSink(['output'])
const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  telemetry,
})
await session.evolve({ generations: 2 })
console.log(telemetry.get('output').length) // 200, one for each genome of two generations
```

The loop `evolve()` of `@neat-evolution/evolution` records `generation` and `run-summary` itself. A
session has `onGeneration` for that.

Available sinks:

- `createMemoryMetricSink(subscriptions)` stores wanted values in memory;
- `createCallbackMetricSink(handlers)` dispatches wanted values to callbacks;
- `createFanoutMetricSink(children)` sends each value to every interested sink;
- `createWorkerMetricSink(config, send)` buffers records up to a bounded
  capacity and sends one structured-cloneable batch.

Worker metric buffers are also flushed at the end of each evaluation.
