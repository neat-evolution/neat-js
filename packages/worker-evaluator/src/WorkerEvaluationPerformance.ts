import type { WorkerEvaluationPagePerformance } from './actions.js'

export interface WorkerEvaluationPageSummary
  extends WorkerEvaluationPagePerformance {
  roundTripMs: number
}

export interface WorkerEvaluationPerformanceSummary {
  threadCount: number
  pages: number
  organisms: number
  elapsedMs: number
  workerTimeMs: number
  approximateUtilization: number
  maximumLiveExecutorsPerWorker: number
  pageLatencyP50Ms: number
  pageLatencyP95Ms: number
  pageLatencyP99Ms: number
  peakObservedRssBytes: number
  peakObservedHeapUsedBytes: number
  executorCreationMs: number
  evaluationMs: number
  finalizationMs: number
  pageDetails: readonly WorkerEvaluationPageSummary[]
}

export function summarizeWorkerEvaluationPerformance(
  pages: readonly WorkerEvaluationPageSummary[],
  elapsedMs: number,
  threadCount: number
): WorkerEvaluationPerformanceSummary {
  const pageDetails = Object.freeze(pages.map((page) => ({ ...page })))
  const workerTimeMs = sum(pageDetails, ({ elapsedMs: value }) => value)
  const capacityMs = elapsedMs * threadCount
  return {
    threadCount,
    pages: pageDetails.length,
    organisms: sum(pageDetails, ({ itemCount }) => itemCount),
    elapsedMs,
    workerTimeMs,
    approximateUtilization:
      capacityMs <= 0 ? 0 : Math.min(1, workerTimeMs / capacityMs),
    maximumLiveExecutorsPerWorker: maximum(
      pageDetails,
      ({ itemCount }) => itemCount
    ),
    pageLatencyP50Ms: percentile(
      pageDetails.map(({ roundTripMs }) => roundTripMs),
      0.5
    ),
    pageLatencyP95Ms: percentile(
      pageDetails.map(({ roundTripMs }) => roundTripMs),
      0.95
    ),
    pageLatencyP99Ms: percentile(
      pageDetails.map(({ roundTripMs }) => roundTripMs),
      0.99
    ),
    peakObservedRssBytes: maximum(
      pageDetails,
      ({ maxObservedRssBytes }) => maxObservedRssBytes
    ),
    peakObservedHeapUsedBytes: maximum(
      pageDetails,
      ({ maxObservedHeapUsedBytes }) => maxObservedHeapUsedBytes
    ),
    executorCreationMs: sum(
      pageDetails,
      ({ executorCreationMs }) => executorCreationMs
    ),
    evaluationMs: sum(pageDetails, ({ evaluationMs }) => evaluationMs),
    finalizationMs: sum(pageDetails, ({ finalizationMs }) => finalizationMs),
    pageDetails,
  }
}

function sum<T>(values: readonly T[], select: (value: T) => number): number {
  return values.reduce((total, value) => total + select(value), 0)
}

function maximum<T>(
  values: readonly T[],
  select: (value: T) => number
): number {
  return values.reduce((result, value) => Math.max(result, select(value)), 0)
}

function percentile(values: readonly number[], quantile: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(quantile * sorted.length) - 1)
  )
  return sorted[index] ?? 0
}
