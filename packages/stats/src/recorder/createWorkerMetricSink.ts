import {
  type MetricRecord,
  type MetricSink,
  type MetricSinkConfig,
  normalizeMetricBufferCapacity,
} from './MetricSink.js'

/** Worker-side metric sink with bounded batched delivery to its parent. */
export const createWorkerMetricSink = (
  config: MetricSinkConfig,
  send: (records: readonly MetricRecord[]) => void
): MetricSink => {
  const wantsSet = new Set(config.wantedMetrics)
  const bufferCapacity = normalizeMetricBufferCapacity(config.bufferCapacity)
  let buffer: MetricRecord[] = []

  const flush = (): void => {
    if (buffer.length === 0) return
    const records = buffer
    buffer = []
    send(records)
  }

  return {
    wants(metric: string): boolean {
      return wantsSet.has(metric)
    },

    record(metric: string, value: unknown): void {
      if (!wantsSet.has(metric)) return
      buffer.push({ metric, value })
      if (buffer.length >= bufferCapacity) flush()
    },

    flush,

    toJSON() {
      return { wantedMetrics: [...wantsSet], bufferCapacity }
    },
  }
}
