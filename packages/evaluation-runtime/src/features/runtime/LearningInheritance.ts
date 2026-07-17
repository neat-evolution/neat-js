export type LearningInheritance = 'baldwinian' | 'lamarckian'

/** Runtime metadata derived from the evolution-session learner contract. */
export interface LearningRuntimeOptions {
  inheritance?: LearningInheritance
}

/**
 * Resolve writeback behavior for factories that can also be invoked directly.
 * Direct factory use retains the historical Lamarckian default; configured
 * evolution sessions always provide an explicit inheritance value.
 */
export function resolveLearningInheritance(
  value: unknown
): LearningInheritance {
  if (value == null) return 'lamarckian'
  if (value !== 'baldwinian' && value !== 'lamarckian') {
    throw new TypeError('inheritance must be "baldwinian" or "lamarckian"')
  }
  return value
}
