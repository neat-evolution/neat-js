import { describe, expect, it, vi } from 'vite-plus/test'

import { createWorkerMetricSink } from '../../src/recorder/createWorkerMetricSink.js'
import {
  DEFAULT_METRIC_BUFFER_CAPACITY,
  normalizeMetricBufferCapacity,
} from '../../src/recorder/MetricSink.js'

describe('createWorkerMetricSink', () => {
  it('wants() returns true for listed metrics', () => {
    const recorder = createWorkerMetricSink(
      { wantedMetrics: ['foo', 'bar'] },
      () => {}
    )
    expect(recorder.wants('foo')).toBe(true)
    expect(recorder.wants('bar')).toBe(true)
    expect(recorder.wants('baz')).toBe(false)
  })

  it('buffers wanted metrics to the configured capacity', () => {
    const send = vi.fn()
    const recorder = createWorkerMetricSink(
      { wantedMetrics: ['foo'], bufferCapacity: 2 },
      send
    )

    recorder.record('foo', { value: 42 })
    expect(send).not.toHaveBeenCalled()
    recorder.record('foo', { value: 43 })
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith([
      { metric: 'foo', value: { value: 42 } },
      { metric: 'foo', value: { value: 43 } },
    ])
  })

  it('flushes a partial batch exactly once', () => {
    const send = vi.fn()
    const recorder = createWorkerMetricSink(
      { wantedMetrics: ['foo'], bufferCapacity: 4 },
      send
    )
    recorder.record('foo', 1)
    recorder.record('foo', 2)

    recorder.flush?.()
    recorder.flush?.()

    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith([
      { metric: 'foo', value: 1 },
      { metric: 'foo', value: 2 },
    ])
  })

  it('sends the measured minimum number of bounded batches', () => {
    const send = vi.fn()
    const recorder = createWorkerMetricSink(
      { wantedMetrics: ['update'], bufferCapacity: 32 },
      send
    )
    for (let index = 0; index < 100; index++) {
      recorder.record('update', index)
    }
    recorder.flush?.()

    expect(send).toHaveBeenCalledTimes(4)
    expect(send.mock.calls.map(([records]) => records.length)).toEqual([
      32, 32, 32, 4,
    ])
  })

  it('record() does not send unwanted metrics', () => {
    const send = vi.fn()
    const recorder = createWorkerMetricSink({ wantedMetrics: ['foo'] }, send)

    recorder.record('bar', { value: 42 })
    expect(send).not.toHaveBeenCalled()
  })

  it('works with empty wantedMetrics', () => {
    const send = vi.fn()
    const recorder = createWorkerMetricSink({ wantedMetrics: [] }, send)

    expect(recorder.wants('anything')).toBe(false)
    recorder.record('anything', 1)
    expect(send).not.toHaveBeenCalled()
  })

  it('toJSON() round-trips the config', () => {
    const recorder = createWorkerMetricSink(
      { wantedMetrics: ['foo', 'bar'], bufferCapacity: 7 },
      () => {}
    )
    const json = recorder.toJSON()
    expect(json.wantedMetrics).toEqual(expect.arrayContaining(['foo', 'bar']))
    expect(json.wantedMetrics).toHaveLength(2)
    expect(json.bufferCapacity).toBe(7)
  })

  it('normalizes the default capacity and rejects invalid capacities', () => {
    expect(normalizeMetricBufferCapacity(undefined)).toBe(
      DEFAULT_METRIC_BUFFER_CAPACITY
    )
    for (const capacity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => normalizeMetricBufferCapacity(capacity)).toThrow(
        'Metric buffer capacity must be a positive integer'
      )
    }
  })
})
