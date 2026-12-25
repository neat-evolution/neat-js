import { describe, expect, it } from 'vite-plus/test'

import { createMemoryMetricSink } from '../../src/recorder/createMemoryMetricSink.ts'

describe('createMemoryMetricSink', () => {
  it('preserves a declared metric map through record and read', () => {
    interface TestMetrics {
      fitness: number
      label: string
    }
    const sink = createMemoryMetricSink<TestMetrics>(['fitness'])
    sink.record('fitness', 0.75)
    const values: number[] = sink.get('fitness')

    expect(values).toEqual([0.75])
  })

  it('records values for subscribed metrics', () => {
    const recorder = createMemoryMetricSink(['fitness', 'loss'])

    recorder.record('fitness', 0.5)
    recorder.record('fitness', 0.8)
    recorder.record('loss', 0.3)

    expect(recorder.get('fitness')).toEqual([0.5, 0.8])
    expect(recorder.get('loss')).toEqual([0.3])
  })

  it('ignores unsubscribed metrics', () => {
    const recorder = createMemoryMetricSink(['fitness'])

    recorder.record('loss', 0.3)

    expect(recorder.get('loss')).toEqual([])
  })

  it('wants returns true only for subscribed metrics', () => {
    const recorder = createMemoryMetricSink(['fitness'])

    expect(recorder.wants('fitness')).toBe(true)
    expect(recorder.wants('loss')).toBe(false)
  })

  it('clear removes all data', () => {
    const recorder = createMemoryMetricSink(['fitness'])

    recorder.record('fitness', 1)
    recorder.clear()

    expect(recorder.get('fitness')).toEqual([])
  })
})
