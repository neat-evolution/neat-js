import { describe, expect, test } from 'vitest'
import {
  normalizeScalarSchedule,
  scalarScheduleValueAt,
} from '../src/schedule/index.js'

describe('scalar schedules', () => {
  test('pins constant and linear boundaries and clamping', () => {
    const constant = normalizeScalarSchedule(-2)
    const linear = normalizeScalarSchedule({
      kind: 'linear',
      initialValue: -1,
      finalValue: 3,
      totalSteps: 4,
    })

    expect(scalarScheduleValueAt(constant, 1_000)).toBe(-2)
    expect(
      [0, 1, 2, 4, 10].map((step) => scalarScheduleValueAt(linear, step))
    ).toEqual([-1, 0, 1, 3, 3])
  })

  test('pins cosine start, decay midpoint, and end', () => {
    const schedule = normalizeScalarSchedule({
      kind: 'cosine-decay',
      initialValue: 1,
      finalValue: 0.2,
      totalSteps: 4,
    })

    expect(scalarScheduleValueAt(schedule, 0)).toBe(1)
    expect(scalarScheduleValueAt(schedule, 2)).toBeCloseTo(0.6, 14)
    expect(scalarScheduleValueAt(schedule, 4)).toBeCloseTo(0.2, 14)
    expect(scalarScheduleValueAt(schedule, 40)).toBeCloseTo(0.2, 14)
  })

  test('warms up before beginning the full cosine decay', () => {
    const schedule = normalizeScalarSchedule({
      kind: 'cosine-decay',
      initialValue: 1,
      finalValue: 0,
      totalSteps: 4,
      warmup: { initialValue: 0.1, steps: 2 },
    })

    expect(scalarScheduleValueAt(schedule, 0)).toBeCloseTo(0.1, 14)
    expect(scalarScheduleValueAt(schedule, 1)).toBeCloseTo(0.55, 14)
    expect(scalarScheduleValueAt(schedule, 2)).toBe(1)
    expect(scalarScheduleValueAt(schedule, 4)).toBeCloseTo(0.5, 14)
    expect(scalarScheduleValueAt(schedule, 6)).toBeCloseTo(0, 14)
  })

  test('validates generic finite values and integral steps', () => {
    expect(() => normalizeScalarSchedule(Number.NaN)).toThrow(/finite/)
    expect(() =>
      normalizeScalarSchedule({
        kind: 'linear',
        initialValue: 1,
        finalValue: 0,
        totalSteps: 0,
      })
    ).toThrow(/positive integer/)
    expect(() =>
      scalarScheduleValueAt({ kind: 'constant', value: 1 }, -1)
    ).toThrow(/non-negative integer/)
    expect(() =>
      scalarScheduleValueAt({ kind: 'constant', value: Number.NaN }, 0)
    ).toThrow(/finite/)
    expect(() =>
      scalarScheduleValueAt(
        { kind: 'linear', initialValue: 1, finalValue: 0, totalSteps: 0 },
        0
      )
    ).toThrow(/positive integer/)
  })
})
