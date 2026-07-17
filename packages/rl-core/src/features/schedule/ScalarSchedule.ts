export interface ConstantScalarSchedule {
  kind: 'constant'
  value: number
}

export interface LinearScalarSchedule {
  kind: 'linear'
  initialValue: number
  finalValue: number
  totalSteps: number
}

export type ScalarSchedule = ConstantScalarSchedule | LinearScalarSchedule
export type ScalarScheduleConfig = number | ScalarSchedule

export function normalizeScalarSchedule(
  config: ScalarScheduleConfig,
  label: string
): ScalarSchedule {
  if (typeof config === 'number') {
    assertNonnegativeFinite(config, label)
    return { kind: 'constant', value: config }
  }
  if (config == null || typeof config !== 'object') {
    throw new Error(`${label} must be a number or scalar schedule`)
  }
  if (config.kind === 'constant') {
    assertNonnegativeFinite(config.value, label)
    return { kind: 'constant', value: config.value }
  }
  if (config.kind === 'linear') {
    assertNonnegativeFinite(config.initialValue, `${label} initial value`)
    assertNonnegativeFinite(config.finalValue, `${label} final value`)
    if (!Number.isSafeInteger(config.totalSteps) || config.totalSteps <= 0) {
      throw new Error(`${label} total steps must be a positive integer`)
    }
    return {
      kind: 'linear',
      initialValue: config.initialValue,
      finalValue: config.finalValue,
      totalSteps: config.totalSteps,
    }
  }
  throw new Error(`${label} has an unsupported schedule kind`)
}

export function scalarScheduleValueAt(
  schedule: ScalarSchedule,
  step: number
): number {
  if (!Number.isSafeInteger(step) || step < 0) {
    throw new Error('Scalar schedule step must be a non-negative integer')
  }
  if (schedule.kind === 'constant') return schedule.value
  const progress = Math.min(step, schedule.totalSteps) / schedule.totalSteps
  return (
    schedule.initialValue +
    (schedule.finalValue - schedule.initialValue) * progress
  )
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`)
  }
}
