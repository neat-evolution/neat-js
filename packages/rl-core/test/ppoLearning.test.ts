import {
  Activation,
  directPhenotypeParameterOwnership,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import { createPPOStepAgent } from '../src/features/actor-critic/createPPOStepAgent.js'

function createPolicyPhenotype(factorSizes: readonly number[]): Phenotype {
  const policyOutputCount = factorSizes.reduce((sum, size) => sum + size, 0)
  const outputCount = policyOutputCount + 1
  const actions: Phenotype['actions'] = []

  for (let outputIndex = 0; outputIndex < outputCount; outputIndex++) {
    const node = outputIndex + 1
    actions.push([PhenotypeActionType.Link, 0, node, 0])
    actions.push([
      PhenotypeActionType.Activation,
      node,
      0,
      outputIndex < policyOutputCount ? Activation.Softmax : Activation.Linear,
    ])
  }

  const outputActivationGroups: OutputActivationGroup[] = factorSizes.map(
    (size) => [size, Activation.Softmax]
  )
  outputActivationGroups.push([1, Activation.Linear])

  return {
    length: outputCount + 1,
    inputs: [0],
    outputs: Array.from({ length: outputCount }, (_, index) => index + 1),
    actions,
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups,
    trainableBiases: false,
  }
}

function trainRewardedFirstAction(
  factorSizes: readonly number[],
  multiDiscrete: boolean
): { before: Float64Array; after: Float64Array } {
  const executor = createTrainableExecutor(createPolicyPhenotype(factorSizes))
  const observation = new Float64Array([1])
  const before = Float64Array.from(executor.forward(observation))
  const agent = createPPOStepAgent(
    executor,
    {
      optimizer: { kind: 'sgd', learningRate: 0.1 },
      actionCount: multiDiscrete
        ? factorSizes.length
        : (factorSizes[0] as number),
      ...(multiDiscrete
        ? { multiDiscrete: true, actionFactorSizes: factorSizes }
        : {}),
      discountFactor: 0,
      clipEpsilon: 0.2,
      entropyCoefficient: 0,
      valueLossCoefficient: 1,
      normalizeAdvantages: false,
      minibatchSize: 1,
      epochs: 1,
      trajectoryConfig: {
        rolloutLength: 'episode',
        batchTransitions: 1,
      },
    },
    () => 0
  )

  agent.startEpisode({ episodeIndex: 0 })
  agent.act(observation)
  agent.completeStep({
    reward: 1,
    nextState: observation,
    terminated: true,
    truncated: false,
  })
  agent.endEpisode({
    fitness: 1,
    episodeReturn: 1,
    totalSteps: 1,
    terminated: true,
  })
  agent.finalize()

  return {
    before,
    after: Float64Array.from(executor.forward(observation)),
  }
}

describe('PPO learning with a real trainable executor', () => {
  test('increases a rewarded categorical action and its value estimate', () => {
    const { before, after } = trainRewardedFirstAction([2], false)

    expect(after[0]).toBeGreaterThan(before[0] as number)
    expect(after[1]).toBeLessThan(before[1] as number)
    expect(after[2]).toBeGreaterThan(before[2] as number)
    expect((after[0] as number) + (after[1] as number)).toBeCloseTo(1, 12)
  })

  test('learns every rewarded factor in the Hexagonoids 2/2/3 layout', () => {
    const factorSizes = [2, 2, 3] as const
    const { before, after } = trainRewardedFirstAction(factorSizes, true)

    for (const selectedIndex of [0, 2, 4]) {
      expect(after[selectedIndex]).toBeGreaterThan(
        before[selectedIndex] as number
      )
    }
    expect((after[0] as number) + (after[1] as number)).toBeCloseTo(1, 12)
    expect((after[2] as number) + (after[3] as number)).toBeCloseTo(1, 12)
    expect(
      (after[4] as number) + (after[5] as number) + (after[6] as number)
    ).toBeCloseTo(1, 12)
    expect(after[7]).toBeGreaterThan(before[7] as number)
  })
})
