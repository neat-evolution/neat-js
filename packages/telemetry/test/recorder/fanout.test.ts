import { describe, expect, it, vi } from 'vite-plus/test'

import { createCallbackMetricSink } from '../../src/recorder/createCallbackMetricSink.ts'
import { createMemoryMetricSink } from '../../src/recorder/createMemoryMetricSink.ts'
import { createFanoutMetricSink } from '../../src/recorder/fanout.ts'

describe('createFanoutMetricSink', () => {
  it('delegates record to all children that want the metric', () => {
    const memory = createMemoryMetricSink(['fitness'])
    const handler = vi.fn()
    const callback = createCallbackMetricSink({ fitness: handler })
    const fanout = createFanoutMetricSink([memory, callback])

    fanout.record('fitness', 0.9)

    expect(memory.get('fitness')).toEqual([0.9])
    expect(handler).toHaveBeenCalledWith('fitness', 0.9)
  })

  it('wants is union of children', () => {
    const a = createMemoryMetricSink(['fitness'])
    const b = createMemoryMetricSink(['loss'])
    const fanout = createFanoutMetricSink([a, b])

    expect(fanout.wants('fitness')).toBe(true)
    expect(fanout.wants('loss')).toBe(true)
    expect(fanout.wants('other')).toBe(false)
  })

  it('awaits each child flush', async () => {
    const events: string[] = []
    const fanout = createFanoutMetricSink([
      {
        wants: () => false,
        record: () => {},
        async flush() {
          await Promise.resolve()
          events.push('async')
        },
        toJSON: () => ({ wantedMetrics: [] }),
      },
      {
        wants: () => false,
        record: () => {},
        flush() {
          events.push('sync')
        },
        toJSON: () => ({ wantedMetrics: [] }),
      },
    ])

    await fanout.flush?.()

    expect(events).toEqual(['sync', 'async'])
  })
})
