import type { MetricName, MetricSink } from './MetricSink.ts'

export const createFanoutMetricSink = <
  TMetrics extends object = Record<string, unknown>,
>(
  children: Array<MetricSink<TMetrics>>
): MetricSink<TMetrics> => {
  return {
    wants<K extends MetricName<TMetrics>>(metric: K): boolean {
      return children.some((child) => child.wants(metric))
    },

    record<K extends MetricName<TMetrics>>(
      metric: K,
      value: TMetrics[K]
    ): void {
      for (const child of children) {
        if (child.wants(metric)) {
          child.record(metric, value)
        }
      }
    },

    async flush(): Promise<void> {
      await Promise.all(children.map((child) => child.flush?.()))
    },

    toJSON() {
      const allMetrics = new Set<string>()
      for (const child of children) {
        for (const metric of child.toJSON().wantedMetrics) {
          allMetrics.add(metric)
        }
      }
      return { wantedMetrics: [...allMetrics] }
    },
  }
}
