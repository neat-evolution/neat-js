import {
  normalizeScalarSchedule,
  scalarScheduleValueAt,
} from '@neat-evolution/ml-core/schedule'
import type { LearningRateConfig, LearningRateSchedule } from './types.js'

export function normalizeLearningRate(
  config: LearningRateConfig
): LearningRateSchedule {
  const schedule = normalizeScalarSchedule(config, 'Learning rate')
  assertNonnegativeSchedule(schedule, 'learning rate')
  return schedule
}

export function learningRateAt(
  schedule: LearningRateSchedule,
  updateStep: number
): number {
  return scalarScheduleValueAt(schedule, updateStep)
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`)
  }
}

function assertNonnegativeSchedule(
  config: LearningRateSchedule,
  label: string
): void {
  switch (config.kind) {
    case 'constant':
      assertNonnegativeFinite(config.value, label)
      return
    case 'linear':
      assertNonnegativeFinite(config.initialValue, `${label} initial value`)
      assertNonnegativeFinite(config.finalValue, `${label} final value`)
      return
    case 'cosine-decay':
      assertNonnegativeFinite(config.initialValue, `${label} initial value`)
      assertNonnegativeFinite(config.finalValue, `${label} final value`)
      if (config.warmup != null) {
        assertNonnegativeFinite(
          config.warmup.initialValue,
          `${label} warmup initial value`
        )
      }
  }
}
