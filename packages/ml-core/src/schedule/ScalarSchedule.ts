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

export interface ScalarScheduleWarmup {
  initialValue: number
  steps: number
}

export interface CosineDecayScalarSchedule {
  kind: 'cosine-decay'
  initialValue: number
  finalValue: number
  /** Number of decay steps after any optional warmup. */
  totalSteps: number
  warmup?: ScalarScheduleWarmup
}

export type ScalarSchedule =
  | ConstantScalarSchedule
  | LinearScalarSchedule
  | CosineDecayScalarSchedule

export type ScalarScheduleConfig = number | ScalarSchedule

/** Normalize structure and generic scalar domains; consumers own range policy. */
export function normalizeScalarSchedule(
  config: ScalarScheduleConfig,
  label = 'Scalar schedule'
): ScalarSchedule {
  if (typeof config === 'number') {
    assertFinite(config, label)
    return { kind: 'constant', value: config }
  }
  if (config == null || typeof config !== 'object') {
    throw new TypeError(`${label} must be a number or scalar schedule`)
  }
  assertScalarSchedule(config, label)
  if (config.kind === 'cosine-decay' && config.warmup != null) {
    return { ...config, warmup: { ...config.warmup } }
  }
  return { ...config }
}

export function scalarScheduleValueAt(
  schedule: ScalarSchedule,
  step: number
): number {
  assertScalarSchedule(schedule, 'Scalar schedule')
  if (!Number.isSafeInteger(step) || step < 0) {
    throw new RangeError('Scalar schedule step must be a non-negative integer')
  }
  switch (schedule.kind) {
    case 'constant':
      return schedule.value
    case 'linear': {
      if (step >= schedule.totalSteps) return schedule.finalValue
      const progress = step / schedule.totalSteps
      return lerp(schedule.initialValue, schedule.finalValue, progress)
    }
    case 'cosine-decay': {
      const warmupSteps = schedule.warmup?.steps ?? 0
      if (schedule.warmup != null && step <= warmupSteps) {
        if (step === warmupSteps) return schedule.initialValue
        return lerp(
          schedule.warmup.initialValue,
          schedule.initialValue,
          step / warmupSteps
        )
      }
      const decayStep = Math.min(
        Math.max(0, step - warmupSteps),
        schedule.totalSteps
      )
      if (decayStep === 0) return schedule.initialValue
      if (decayStep >= schedule.totalSteps) return schedule.finalValue
      const cosine =
        0.5 * (1 + Math.cos(Math.PI * (decayStep / schedule.totalSteps)))
      return (
        schedule.finalValue +
        (schedule.initialValue - schedule.finalValue) * cosine
      )
    }
  }
}

function assertScalarSchedule(schedule: ScalarSchedule, label: string): void {
  if (schedule == null || typeof schedule !== 'object') {
    throw new TypeError(`${label} must be a scalar schedule`)
  }
  switch (schedule.kind) {
    case 'constant':
      assertFinite(schedule.value, `${label} value`)
      return
    case 'linear':
      assertFinite(schedule.initialValue, `${label} initial value`)
      assertFinite(schedule.finalValue, `${label} final value`)
      assertPositiveSteps(schedule.totalSteps, `${label} total steps`)
      return
    case 'cosine-decay':
      assertFinite(schedule.initialValue, `${label} initial value`)
      assertFinite(schedule.finalValue, `${label} final value`)
      assertPositiveSteps(schedule.totalSteps, `${label} total steps`)
      if (schedule.warmup != null) {
        assertFinite(
          schedule.warmup.initialValue,
          `${label} warmup initial value`
        )
        assertPositiveSteps(schedule.warmup.steps, `${label} warmup steps`)
      }
      return
    default:
      throw new TypeError(`${label} has an unsupported schedule kind`)
  }
}

function lerp(
  initialValue: number,
  finalValue: number,
  progress: number
): number {
  return initialValue + (finalValue - initialValue) * progress
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`)
}

function assertPositiveSteps(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive integer`)
  }
}
