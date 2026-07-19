import type { Inputs, StaticExecutor } from '@neat-evolution/executor'

import {
  type DiscretePolicySpec,
  resolveDiscretePolicy,
  validateDiscretePolicyOutput,
} from './DiscretePolicy.js'

export interface PolicyKLDivergenceSummary {
  samples: number
  mean: number
  maximum: number
}

/**
 * Measure `KL(reference || candidate)` over a fixed observation probe set.
 * Multi-categorical factors contribute additively for each observation.
 */
export function computePolicyKLDivergence(
  reference: StaticExecutor,
  candidate: StaticExecutor,
  observations: readonly Inputs[],
  policy: DiscretePolicySpec,
  epsilon = 1e-12
): PolicyKLDivergenceSummary {
  if (observations.length === 0) {
    throw new Error('Policy KL requires at least one observation')
  }
  if (!Number.isFinite(epsilon) || epsilon <= 0 || epsilon >= 1) {
    throw new RangeError('Policy KL epsilon must be finite and between 0 and 1')
  }
  const { factorSizes } = resolveDiscretePolicy(policy)
  let total = 0
  let maximum = 0

  for (let sampleIndex = 0; sampleIndex < observations.length; sampleIndex++) {
    const observation = observations[sampleIndex]
    if (observation == null) throw new Error('Policy KL observation is missing')
    const referenceOutput = Float64Array.from(reference.forward(observation))
    const candidateOutput = Float64Array.from(candidate.forward(observation))
    validateDiscretePolicyOutput(
      referenceOutput,
      policy,
      `Policy KL reference sample ${sampleIndex}`
    )
    validateDiscretePolicyOutput(
      candidateOutput,
      policy,
      `Policy KL candidate sample ${sampleIndex}`
    )

    let sample = 0
    let offset = 0
    for (const size of factorSizes) {
      for (let index = 0; index < size; index++) {
        const probability = referenceOutput[offset + index] as number
        if (probability === 0) continue
        const candidateProbability = Math.max(
          candidateOutput[offset + index] as number,
          epsilon
        )
        sample += probability * Math.log(probability / candidateProbability)
      }
      offset += size
    }
    total += sample
    maximum = Math.max(maximum, sample)
  }

  return {
    samples: observations.length,
    mean: total / observations.length,
    maximum,
  }
}
