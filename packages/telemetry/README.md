# @neat-evolution/telemetry

Delivers typed, named metrics from an evaluation or evolution run to the application.

Install it when you want numbers out of your task while it runs (for example, with
`createMemoryMetricSink`, or by implementing `MetricSink` yourself). This package only transports
values; it computes no statistics. It has no dependencies and works in Node and browsers.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the packages
used in the example:

```sh
npm install @neat-evolution/environment @neat-evolution/evolution-session @neat-evolution/neat @neat-evolution/telemetry
```

## Example

Record a metric with `context.telemetry` inside your environment, then pass a sink to
[`EvolutionSession`](../evolution-session/README.md). The sink names the metrics it wants, and only
those are sent from the workers:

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
console.log(telemetry.get('output').length) // 200, one per genome across two generations
```

## Metric sinks

`MetricSink<TMetrics>` has four members (three required):

- `wants(name)`: lets producers skip building values that nobody asked for.
- `record(name, value)`: sends a typed value for that metric name.
- `toJSON()`: returns subscription config so worker-side sinks mirror your main-thread sink.
- `flush?()`: optional; flushes buffered delivery at a lifecycle boundary.

Built-in sinks:

| Factory | What it does |
| --- | --- |
| `createMemoryMetricSink(subscriptions)` | Stores wanted values in memory (`get(name)`, `clear()`). Grows until you call `clear()`. |
| `createCallbackMetricSink(handlers)` | Calls a `(name, value)` handler for each wanted metric. |
| `createFanoutMetricSink(children)` | Forwards each value to every child sink that wants it. |
| `createWorkerMetricSink(config, send)` | Batches records before sending them across a worker boundary. |

## Where metrics arrive

- `context.telemetry.record(name, value)` is for watching a run. A session sends these values in
  batches while it scores, and at the latest when an evaluation ends. Values from a generation that
  fails may arrive or be lost.
- `context.recordTelemetry(executor, name, value)` is for values that belong to a score. They stay
  with the network, and are kept only when the whole generation completes.
- The `evolve()` loop in `@neat-evolution/evolution` also records `'generation'` and
  `'run-summary'`. In a session, use `onGeneration` for per-generation progress.

## License

MIT. See [LICENSE](../../LICENSE).
