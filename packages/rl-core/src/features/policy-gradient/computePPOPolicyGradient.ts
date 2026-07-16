import { chosenGroupedCategoricalIndices } from '../action-space/groupedCategorical.js'
import { computeActionLogProbability } from './actionLogProbabilities.js'

export interface PPOPolicyGradientOptions {
  action: Float64Array
  currentProbabilities: Float64Array
  oldActionLogProbability: number
  advantage: number
  clipEpsilon: number
  factorSizes?: readonly number[]
  errors?: Float64Array
}

export interface PPOPolicyGradient {
  errors: Float64Array
  ratio: number
  clipped: boolean
}

/**
 * Compute the output-space derivative of PPO's clipped policy loss.
 *
 * For a factored action, PPO clips one joint likelihood ratio. Every chosen
 * factor therefore receives the same joint ratio multiplier.
 */
export function computePPOPolicyGradient(
  options: PPOPolicyGradientOptions
): PPOPolicyGradient {
  const {
    action,
    currentProbabilities,
    oldActionLogProbability,
    advantage,
    clipEpsilon,
    factorSizes,
    errors: suppliedErrors,
  } = options

  if (!Number.isFinite(clipEpsilon) || clipEpsilon < 0) {
    throw new Error('PPO clip epsilon must be a finite non-negative number')
  }
  if (action.length !== currentProbabilities.length) {
    throw new Error(
      'PPO action and current probabilities must have the same length'
    )
  }

  const currentLogProbability = computeActionLogProbability(
    action,
    currentProbabilities
  )
  const ratio = Math.exp(currentLogProbability - oldActionLogProbability)
  const clippedRatio = Math.min(
    Math.max(ratio, 1 - clipEpsilon),
    1 + clipEpsilon
  )
  const clipped =
    (advantage >= 0 && ratio > clippedRatio) ||
    (advantage < 0 && ratio < clippedRatio)
  const errors = suppliedErrors ?? new Float64Array(currentProbabilities.length)
  if (errors.length !== currentProbabilities.length) {
    throw new Error(
      'PPO policy error buffer must match the probability output length'
    )
  }
  errors.fill(0)

  if (clipped) {
    return { errors, ratio, clipped }
  }

  const chosenIndices =
    factorSizes === undefined
      ? chosenSingleCategoricalIndex(action)
      : chosenGroupedCategoricalIndices(action, factorSizes, 'PPO policy')

  for (const chosenIndex of chosenIndices) {
    const currentProbability = Math.max(
      currentProbabilities[chosenIndex] as number,
      1e-10
    )
    errors[chosenIndex] = (-advantage * ratio) / currentProbability
  }

  return { errors, ratio, clipped }
}

function chosenSingleCategoricalIndex(action: Float64Array): number[] {
  let chosenIndex = -1
  for (let i = 0; i < action.length; i++) {
    if (action[i] !== 1) {
      continue
    }
    if (chosenIndex !== -1) {
      throw new Error('PPO categorical action must choose exactly one index')
    }
    chosenIndex = i
  }
  if (chosenIndex === -1) {
    throw new Error('PPO categorical action must choose exactly one index')
  }
  return [chosenIndex]
}
