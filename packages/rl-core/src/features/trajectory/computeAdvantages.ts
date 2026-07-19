import { mean, standardDeviation } from '@neat-evolution/ml-core/statistics'
import type { BaseStepTransition } from '../step-agent/core/StepTypes.js'
import { bootstrapMask } from '../td/computeDiscountedReturns.js'

export interface ValueTransition extends BaseStepTransition {
  valueEstimate: number
  nextValueEstimate: number
}

export interface GeneralizedAdvantageConfig<
  TTransition extends ValueTransition = ValueTransition,
> {
  discountFactor: number
  lambda: number
  getValueEstimate?: (transition: TTransition) => number
  getNextValueEstimate?: (transition: TTransition) => number
}

export function computeAdvantages<
  TTransition extends ValueTransition = ValueTransition,
>(
  returns: Float64Array,
  transitions: readonly TTransition[],
  getValueEstimate: (transition: TTransition) => number = (transition) =>
    transition.valueEstimate
): Float64Array {
  const advantages = new Float64Array(returns.length)
  for (let i = 0; i < returns.length; i++) {
    const transition = transitions[i]
    if (transition === undefined) {
      throw new Error(`Missing transition at index ${i}`)
    }
    advantages[i] = (returns[i] as number) - getValueEstimate(transition)
  }
  return advantages
}

export function computeGeneralizedAdvantages<
  TTransition extends ValueTransition = ValueTransition,
>(
  transitions: readonly TTransition[],
  config: GeneralizedAdvantageConfig<TTransition>
): Float64Array {
  const advantages = new Float64Array(transitions.length)
  let gae = 0

  for (let i = transitions.length - 1; i >= 0; i--) {
    const transition = transitions[i]
    if (transition === undefined) {
      throw new Error(`Missing transition at index ${i}`)
    }
    const valueEstimate =
      config.getValueEstimate?.(transition) ?? transition.valueEstimate
    const nextValueEstimate =
      config.getNextValueEstimate?.(transition) ?? transition.nextValueEstimate
    const delta =
      transition.reward +
      config.discountFactor * bootstrapMask(transition) * nextValueEstimate -
      valueEstimate
    // A time-limit truncation may bootstrap from its final next state, but it
    // is still an episode boundary: later-episode advantages must not leak
    // backward through this transition.
    const continuationMask =
      transition.terminated || transition.truncated ? 0 : 1
    gae = delta + config.discountFactor * config.lambda * continuationMask * gae
    advantages[i] = gae
  }

  return advantages
}

/** Concatenate GAE computed independently for each environment stream. */
export function computeStreamGeneralizedAdvantages<
  TTransition extends ValueTransition = ValueTransition,
>(
  trajectories: readonly (readonly TTransition[])[],
  config: GeneralizedAdvantageConfig<TTransition>
): Float64Array {
  const totalLength = trajectories.reduce(
    (sum, trajectory) => sum + trajectory.length,
    0
  )
  const advantages = new Float64Array(totalLength)
  let offset = 0
  for (const trajectory of trajectories) {
    advantages.set(computeGeneralizedAdvantages(trajectory, config), offset)
    offset += trajectory.length
  }
  return advantages
}

export function normalizeValues(values: Float64Array): Float64Array {
  if (values.length <= 1) {
    return Float64Array.from(values)
  }

  const average = mean(values)
  const std = standardDeviation(values)
  if (std === 0) {
    return Float64Array.from(values)
  }

  const normalized = new Float64Array(values.length)
  for (let i = 0; i < values.length; i++) {
    normalized[i] = ((values[i] as number) - average) / std
  }
  return normalized
}
