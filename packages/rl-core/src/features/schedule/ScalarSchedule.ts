import type {
  ConstantScalarSchedule,
  CosineDecayScalarSchedule,
  LinearScalarSchedule,
  ScalarSchedule,
  ScalarScheduleConfig,
  ScalarScheduleWarmup,
} from '@neat-evolution/ml-core/schedule'
import {
  normalizeScalarSchedule as normalizeSharedScalarSchedule,
  scalarScheduleValueAt,
} from '@neat-evolution/ml-core/schedule'

export type {
  ConstantScalarSchedule,
  CosineDecayScalarSchedule,
  LinearScalarSchedule,
  ScalarSchedule,
  ScalarScheduleConfig,
  ScalarScheduleWarmup,
}
export { scalarScheduleValueAt }

export function normalizeScalarSchedule(
  config: ScalarScheduleConfig,
  label: string
): ScalarSchedule {
  const schedule = normalizeSharedScalarSchedule(config, label)
  assertNonnegativeSchedule(schedule, label)
  return schedule
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`)
  }
}

function assertNonnegativeSchedule(
  config: ScalarSchedule,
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
