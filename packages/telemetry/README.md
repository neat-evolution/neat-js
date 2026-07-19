# @neat-evolution/telemetry

Typed metric-sink and record-transport boundaries used by evolution,
evaluation, workers, and lifetime learners. This package transports values; it
does not compute machine-learning metrics or descriptive statistics.

## Metric sinks

`MetricSink<TMetrics>` exposes three operations:

- `wants(name)` lets producers skip unrequested work;
- `record(name, value)` preserves the value type associated with that name;
- optional `flush()` completes buffered delivery at a lifecycle boundary.

`toJSON()` returns the structured-cloneable subscription and buffer
configuration used to hydrate worker-side sinks.

```ts
import { createMemoryMetricSink } from '@neat-evolution/telemetry'

const metrics = createMemoryMetricSink([
  'generation',
  'run-summary',
  'learner-update',
])

// Pass through EvolutionSession evaluation options.
const updates = metrics.get('learner-update')
```

Available sinks:

- `createMemoryMetricSink(subscriptions)` stores wanted values in memory;
- `createCallbackMetricSink(handlers)` dispatches wanted values to callbacks;
- `createFanoutMetricSink(children)` sends each value to every interested sink;
- `createWorkerMetricSink(config, send)` buffers records up to a bounded
  capacity and sends one structured-cloneable batch.

Worker metric buffers are also flushed after evaluation finalizers, before
fitness/writeback capture completes. This ensures an eligible partial learner
batch is observable without changing evaluation transaction ordering.

## Migration from `@neat-evolution/stats`

The former package mixed metric transport with numerical utilities and has
been removed:

- import metric sinks and record types from `@neat-evolution/telemetry`;
- rename evaluation and evolution options carrying a sink from `stats` to
  `telemetry`;
- import descriptive aggregation from
  `@neat-evolution/ml-core/statistics`; and
- import numerical losses such as `meanSquaredError` and
  `binaryCrossEntropy` from `@neat-evolution/ml-core/loss`.

There is intentionally no compatibility re-export under the old package name.
