import { describe, expect, test } from 'vite-plus/test'
import {
  combineWorkerEvaluationPerformance,
  compactWorkerEvaluationPerformance,
  summarizeWorkerEvaluationPerformance,
} from '../src/WorkerEvaluationPerformance.js'

describe('summarizeWorkerEvaluationPerformance', () => {
  test('summarizes page latency, residency, utilization, and memory', () => {
    const summary = summarizeWorkerEvaluationPerformance(
      [
        {
          itemCount: 2,
          maximumLiveExecutors: 1,
          executorCreationMs: 2,
          evaluationMs: 8,
          finalizationMs: 1,
          elapsedMs: 12,
          roundTripMs: 14,
          rssStartBytes: 100,
          rssEndBytes: 120,
          maxObservedRssBytes: 130,
          heapUsedStartBytes: 40,
          heapUsedEndBytes: 50,
          maxObservedHeapUsedBytes: 60,
        },
        {
          itemCount: 1,
          maximumLiveExecutors: 1,
          executorCreationMs: 1,
          evaluationMs: 4,
          finalizationMs: 1,
          elapsedMs: 6,
          roundTripMs: 8,
          rssStartBytes: 120,
          rssEndBytes: 125,
          maxObservedRssBytes: 140,
          heapUsedStartBytes: 50,
          heapUsedEndBytes: 55,
          maxObservedHeapUsedBytes: 70,
        },
      ],
      12,
      2
    )

    expect(summary.pages).toBe(2)
    expect(summary.threadCount).toBe(2)
    expect(summary.organisms).toBe(3)
    expect(summary.workerTimeMs).toBe(18)
    expect(summary.approximateUtilization).toBe(0.75)
    expect(summary.maximumLiveExecutorsPerWorker).toBe(1)
    expect(summary.pageLatencyP50Ms).toBe(8)
    expect(summary.pageLatencyP95Ms).toBe(14)
    expect(summary.peakObservedRssBytes).toBe(140)
    expect(summary.peakObservedHeapUsedBytes).toBe(70)

    const compact = compactWorkerEvaluationPerformance(summary)
    expect(compact).not.toHaveProperty('pageDetails')
    expect(
      combineWorkerEvaluationPerformance([compact, compact])
    ).toMatchObject({
      pages: 4,
      organisms: 6,
      maximumLiveExecutorsPerWorker: 1,
      executorCreationMs: 6,
    })
  })
})
