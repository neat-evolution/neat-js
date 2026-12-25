import type { MetricName, MetricSink } from './MetricSink.ts'

export type MetricHandler = (metric: string, value: unknown) => void
export type MetricHandlers<TMetrics extends object> = Partial<{
  [K in MetricName<TMetrics>]: (metric: K, value: TMetrics[K]) => void
}>

export const createCallbackMetricSink = <
  TMetrics extends object = Record<string, unknown>,
>(
  handlers: MetricHandlers<NoInfer<TMetrics>>
): MetricSink<TMetrics> => {
  const handlerTable = handlers as Record<string, MetricHandler | undefined>
  return {
    wants<K extends MetricName<TMetrics>>(metric: K): boolean {
      return metric in handlers
    },

    record<K extends MetricName<TMetrics>>(
      metric: K,
      value: TMetrics[K]
    ): void {
      const handler = handlerTable[metric]
      handler?.(metric, value)
    },

    toJSON() {
      return { wantedMetrics: Object.keys(handlers) }
    },
  }
}
