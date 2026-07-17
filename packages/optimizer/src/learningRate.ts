import type { LearningRateConfig, LearningRateSchedule } from './types.js'

export function normalizeLearningRate(
  config: LearningRateConfig
): LearningRateSchedule {
  if (typeof config === 'number') {
    assertNonnegativeFinite(config, 'learning rate')
    return { kind: 'constant', value: config }
  }
  if (config == null || typeof config !== 'object') {
    throw new TypeError('Learning rate must be a number or schedule')
  }
  if (config.kind === 'constant') {
    assertNonnegativeFinite(config.value, 'constant learning rate')
    return { kind: 'constant', value: config.value }
  }
  if (config.kind === 'linear') {
    assertNonnegativeFinite(config.initialValue, 'linear initial learning rate')
    assertNonnegativeFinite(config.finalValue, 'linear final learning rate')
    if (!Number.isSafeInteger(config.totalSteps) || config.totalSteps <= 0) {
      throw new RangeError('Linear learning-rate totalSteps must be positive')
    }
    return {
      kind: 'linear',
      initialValue: config.initialValue,
      finalValue: config.finalValue,
      totalSteps: config.totalSteps,
    }
  }
  throw new TypeError('Unsupported learning-rate schedule')
}

export function learningRateAt(
  schedule: LearningRateSchedule,
  updateStep: number
): number {
  if (!Number.isSafeInteger(updateStep) || updateStep < 0) {
    throw new RangeError('Optimizer update step must be nonnegative')
  }
  if (schedule.kind === 'constant') return schedule.value
  if (updateStep >= schedule.totalSteps) return schedule.finalValue
  const progress =
    Math.min(updateStep, schedule.totalSteps) / schedule.totalSteps
  return (
    schedule.initialValue +
    (schedule.finalValue - schedule.initialValue) * progress
  )
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`)
  }
}
