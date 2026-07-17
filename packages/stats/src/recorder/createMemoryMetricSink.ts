import type { MetricName, MetricSink } from './MetricSink.js'

export interface MemoryMetricSink<
  TMetrics extends object = Record<string, unknown>,
> extends MetricSink<TMetrics> {
  get<K extends MetricName<TMetrics>>(metric: K): TMetrics[K][]
  clear(): void
}

export const createMemoryMetricSink = <
  TMetrics extends object = Record<string, unknown>,
>(
  subscriptions: Array<MetricName<NoInfer<TMetrics>>>
): MemoryMetricSink<TMetrics> => {
  const subscriptionSet = new Set<string>(subscriptions)
  const data = new Map<string, unknown[]>()

  return {
    wants(metric: string): boolean {
      return subscriptionSet.has(metric)
    },

    record(metric: string, value: unknown): void {
      if (!subscriptionSet.has(metric)) return
      let entries = data.get(metric)
      if (entries == null) {
        entries = []
        data.set(metric, entries)
      }
      entries.push(value)
    },

    get<K extends MetricName<TMetrics>>(metric: K): TMetrics[K][] {
      return (data.get(metric) as TMetrics[K][]) ?? []
    },

    clear(): void {
      data.clear()
    },

    toJSON() {
      return { wantedMetrics: [...subscriptionSet] }
    },
  }
}
