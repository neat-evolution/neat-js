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

export type WorkerEvaluationPerformanceAggregate = Omit<
  WorkerEvaluationPerformanceSummary,
  'pageDetails'
>

export function compactWorkerEvaluationPerformance(
  summary: WorkerEvaluationPerformanceSummary
): WorkerEvaluationPerformanceAggregate {
  const { pageDetails, ...aggregate } = summary
  void pageDetails
  return aggregate
}

export function combineWorkerEvaluationPerformance(
  summaries: readonly WorkerEvaluationPerformanceAggregate[]
): WorkerEvaluationPerformanceAggregate {
  const first = summaries[0]
  if (first == null) {
    throw new Error('Worker performance aggregation requires one summary')
  }
  const elapsedMs = sum(summaries, ({ elapsedMs: value }) => value)
  const workerTimeMs = sum(summaries, ({ workerTimeMs: value }) => value)
  const threadCount = first.threadCount
  return {
    threadCount,
    pages: sum(summaries, ({ pages }) => pages),
    organisms: sum(summaries, ({ organisms }) => organisms),
    elapsedMs,
    workerTimeMs,
    approximateUtilization:
      elapsedMs <= 0 ? 0 : Math.min(1, workerTimeMs / elapsedMs / threadCount),
    maximumLiveExecutorsPerWorker: maximum(
      summaries,
      ({ maximumLiveExecutorsPerWorker }) => maximumLiveExecutorsPerWorker
    ),
    pageLatencyP50Ms: weightedMean(
      summaries,
      ({ pageLatencyP50Ms }) => pageLatencyP50Ms
    ),
    pageLatencyP95Ms: weightedMean(
      summaries,
      ({ pageLatencyP95Ms }) => pageLatencyP95Ms
    ),
    pageLatencyP99Ms: weightedMean(
      summaries,
      ({ pageLatencyP99Ms }) => pageLatencyP99Ms
    ),
    peakObservedRssBytes: maximum(
      summaries,
      ({ peakObservedRssBytes }) => peakObservedRssBytes
    ),
    peakObservedHeapUsedBytes: maximum(
      summaries,
      ({ peakObservedHeapUsedBytes }) => peakObservedHeapUsedBytes
    ),
    executorCreationMs: sum(
      summaries,
      ({ executorCreationMs }) => executorCreationMs
    ),
    evaluationMs: sum(summaries, ({ evaluationMs }) => evaluationMs),
    finalizationMs: sum(summaries, ({ finalizationMs }) => finalizationMs),
  }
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
      ({ maximumLiveExecutors }) => maximumLiveExecutors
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

function weightedMean<T>(
  values: readonly T[],
  select: (value: T) => number
): number {
  let total = 0
  let weight = 0
  for (const value of values) {
    const pages =
      typeof value === 'object' && value != null && 'pages' in value
        ? Number(value.pages)
        : 1
    if (!Number.isFinite(pages) || pages <= 0) continue
    total += select(value) * pages
    weight += pages
  }
  return weight === 0 ? 0 : total / weight
}
