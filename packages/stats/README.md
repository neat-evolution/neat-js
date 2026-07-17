# @neat-evolution/stats

Numeric statistics, loss helpers, and the typed metric-sink boundary used by
evolution, evaluation, and lifetime learners.

## Metric sinks

`MetricSink<TMetrics>` exposes three operations:

- `wants(name)` lets producers skip unrequested work;
- `record(name, value)` preserves the value type associated with that name;
- optional `flush()` completes buffered delivery at a lifecycle boundary.

`toJSON()` returns the structured-cloneable subscription and buffer
configuration used to hydrate worker-side sinks.

```ts
import { createMemoryMetricSink } from '@neat-evolution/stats'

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

## Numeric utilities

The package also exports `mean`, `median`, `variance`, grouped summaries, MSE,
and cross-entropy helpers. These are independent from metric transport.
