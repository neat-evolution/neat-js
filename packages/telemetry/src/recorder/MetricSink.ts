export const DEFAULT_METRIC_BUFFER_CAPACITY = 32

export interface MetricSinkConfig {
  wantedMetrics: string[]
  bufferCapacity?: number
}

export interface MetricRecord<TValue = unknown> {
  metric: string
  value: TValue
}

export type MetricName<TMetrics extends object> = Extract<
  keyof TMetrics,
  string
>

/** Typed destination for metrics produced by evolution and learners. */
export interface MetricSink<TMetrics extends object = Record<string, unknown>> {
  wants<K extends MetricName<TMetrics>>(metric: K): boolean
  record<K extends MetricName<TMetrics>>(metric: K, value: TMetrics[K]): void
  /** Flush buffered transport. Local sinks may omit this method. */
  flush?(): void | Promise<void>
  toJSON(): MetricSinkConfig
}

export function normalizeMetricBufferCapacity(
  capacity: number | undefined
): number {
  const resolved = capacity ?? DEFAULT_METRIC_BUFFER_CAPACITY
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new RangeError('Metric buffer capacity must be a positive integer')
  }
  return resolved
}
