import type { StaticExecutor } from '@neat-evolution/executor'
import type { StepAgent } from '../step-agent/core/StepAgent.js'

export type DiscretePolicySpec =
  | { kind: 'categorical'; categories: number }
  | { kind: 'multi-categorical'; factors: readonly number[] }

export interface ResolvedDiscretePolicy {
  factorSizes: number[]
  policyOutputCount: number
  totalOutputCount: number
}

export function resolveDiscretePolicy(
  policy: DiscretePolicySpec
): ResolvedDiscretePolicy {
  const factorSizes =
    policy.kind === 'categorical' ? [policy.categories] : [...policy.factors]
  if (factorSizes.length === 0) {
    throw new Error('PPO policy must contain at least one categorical factor')
  }
  for (let index = 0; index < factorSizes.length; index++) {
    const size = factorSizes[index]
    if (!Number.isInteger(size) || (size as number) < 2) {
      throw new Error(
        `PPO policy factor ${index} must contain at least two categories`
      )
    }
  }
  const policyOutputCount = factorSizes.reduce((sum, size) => sum + size, 0)
  return {
    factorSizes,
    policyOutputCount,
    totalOutputCount: policyOutputCount + 1,
  }
}

export function validateDiscretePolicyOutput(
  output: Float64Array,
  policy: DiscretePolicySpec,
  label = 'PPO policy'
): void {
  const resolved = resolveDiscretePolicy(policy)
  if (output.length !== resolved.totalOutputCount) {
    throw new Error(
      `${label} expected exactly ${resolved.totalOutputCount} outputs, received ${output.length}`
    )
  }
  let offset = 0
  for (
    let factorIndex = 0;
    factorIndex < resolved.factorSizes.length;
    factorIndex++
  ) {
    const size = resolved.factorSizes[factorIndex] as number
    let sum = 0
    for (let index = 0; index < size; index++) {
      const probability = output[offset + index] as number
      if (!Number.isFinite(probability)) {
        throw new Error(
          `${label} factor ${factorIndex} probabilities must be finite`
        )
      }
      if (probability < 0 || probability > 1) {
        throw new Error(
          `${label} factor ${factorIndex} probabilities must be between 0 and 1`
        )
      }
      sum += probability
    }
    if (Math.abs(sum - 1) > 1e-8) {
      throw new Error(
        `${label} factor ${factorIndex} probabilities must sum to 1; received ${sum}`
      )
    }
    offset += size
  }
  if (!Number.isFinite(output[resolved.policyOutputCount])) {
    throw new Error(`${label} value output must be finite`)
  }
}

export function selectDeterministicPolicyAction(
  output: Float64Array,
  policy: DiscretePolicySpec
): Float64Array {
  validateDiscretePolicyOutput(output, policy)
  const { factorSizes, policyOutputCount } = resolveDiscretePolicy(policy)
  const action = new Float64Array(policyOutputCount)
  let offset = 0
  for (const size of factorSizes) {
    let selected = 0
    let selectedProbability = output[offset] as number
    for (let index = 1; index < size; index++) {
      const probability = output[offset + index] as number
      if (probability > selectedProbability) {
        selected = index
        selectedProbability = probability
      }
    }
    action[offset + selected] = 1
    offset += size
  }
  return action
}

/** Inference-only PPO-head adapter with deterministic action selection. */
export function createPPOEvaluationAgent(
  executor: StaticExecutor,
  policy: DiscretePolicySpec
): StepAgent {
  resolveDiscretePolicy(policy)
  return {
    act(observation) {
      const output = executor.forward(observation)
      return selectDeterministicPolicyAction(
        output instanceof Float64Array ? output : Float64Array.from(output),
        policy
      )
    },
    completeStep() {},
    startEpisode() {},
    endEpisode() {},
    finalize() {},
  }
}
