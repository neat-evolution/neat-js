import {
  Activation,
  directPhenotypeParameterOwnership,
  isPhenotypeLinkAction,
  type OutputActivationGroup,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import { computeActionLogProbability } from '../src/features/policy-gradient/actionLogProbabilities.js'
import { computePPOSample } from '../src/features/policy-gradient/computePPOSample.js'

function makePhenotype(
  factorSizes: readonly number[],
  weights: readonly number[]
): Phenotype {
  const policyOutputCount = factorSizes.reduce((sum, size) => sum + size, 0)
  const outputCount = policyOutputCount + 1
  if (weights.length !== outputCount * 2) {
    throw new Error('PPO differential fixture weight count mismatch')
  }
  const actions: PhenotypeAction[] = []
  let weightIndex = 0
  for (let outputIndex = 0; outputIndex < outputCount; outputIndex++) {
    const outputNode = outputIndex + 2
    actions.push([
      PhenotypeActionType.Link,
      0,
      outputNode,
      weights[weightIndex] as number,
    ])
    weightIndex++
    actions.push([
      PhenotypeActionType.Link,
      1,
      outputNode,
      weights[weightIndex] as number,
    ])
    weightIndex++
    actions.push([
      PhenotypeActionType.Activation,
      outputNode,
      0,
      outputIndex < policyOutputCount ? Activation.Softmax : Activation.Linear,
    ])
  }
  const outputActivationGroups: OutputActivationGroup[] = factorSizes.map(
    (size) => [size, Activation.Softmax]
  )
  outputActivationGroups.push([1, Activation.Linear])
  return {
    length: outputCount + 2,
    inputs: [0, 1],
    outputs: Array.from({ length: outputCount }, (_, index) => index + 2),
    actions,
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups,
    trainableBiases: false,
  }
}

function combinedLossAndErrors(
  phenotype: Phenotype,
  factorSizes: readonly number[]
): { loss: number; errors: Float64Array } {
  const executor = createTrainableExecutor(phenotype)
  const input = new Float64Array([0.7, -0.4])
  const output = executor.forward(input)
  const policyOutputCount = output.length - 1
  const probabilities = output.slice(0, policyOutputCount)
  const action = new Float64Array(policyOutputCount)
  let offset = 0
  for (const size of factorSizes) {
    action[offset] = 1
    offset += size
  }
  const oldProbabilities = new Float64Array(policyOutputCount)
  offset = 0
  for (const size of factorSizes) {
    for (let index = 0; index < size; index++) {
      oldProbabilities[offset + index] = 1 / size
    }
    offset += size
  }
  const sample = computePPOSample({
    action,
    currentProbabilities: probabilities,
    oldActionLogProbability: computeActionLogProbability(
      action,
      oldProbabilities
    ),
    advantage: 0.65,
    currentValueEstimate: output[policyOutputCount] as number,
    oldValueEstimate: -0.1,
    returnTarget: 0.8,
    clipRange: 10,
    entropyCoefficient: 0.025,
    valueLossCoefficient: 0.5,
    factorSizes,
  })
  const errors = new Float64Array(output.length)
  errors.set(sample.errors)
  errors[policyOutputCount] = sample.valueError
  return { loss: sample.loss.total, errors }
}

describe('combined PPO loss through a real executor', () => {
  test.each([
    { name: 'categorical', factorSizes: [3] },
    { name: 'factored 2/2/3', factorSizes: [2, 2, 3] },
  ])('$name matches parameter finite differences', ({ factorSizes }) => {
    const outputCount = factorSizes.reduce((sum, size) => sum + size, 0) + 1
    const weights = Array.from(
      { length: outputCount * 2 },
      (_, index) => ((index % 7) - 3) * 0.07
    )
    const phenotype = makePhenotype(factorSizes, weights)
    const executor = createTrainableExecutor(phenotype)
    const { errors } = combinedLossAndErrors(phenotype, factorSizes)
    executor.forward(new Float64Array([0.7, -0.4]))
    executor.backward(errors, 1)
    const updated = executor.getParameterActions()
    const epsilon = 1e-6
    let linkIndex = 0

    for (
      let actionIndex = 0;
      actionIndex < phenotype.actions.length;
      actionIndex++
    ) {
      const originalAction = phenotype.actions[actionIndex]
      const updatedAction = updated[actionIndex]
      if (
        originalAction == null ||
        updatedAction == null ||
        !isPhenotypeLinkAction(originalAction) ||
        !isPhenotypeLinkAction(updatedAction)
      ) {
        continue
      }
      const analytic = originalAction[3] - updatedAction[3]
      const plusWeights = [...weights]
      const minusWeights = [...weights]
      plusWeights[linkIndex] = (plusWeights[linkIndex] as number) + epsilon
      minusWeights[linkIndex] = (minusWeights[linkIndex] as number) - epsilon
      const numerical =
        (combinedLossAndErrors(
          makePhenotype(factorSizes, plusWeights),
          factorSizes
        ).loss -
          combinedLossAndErrors(
            makePhenotype(factorSizes, minusWeights),
            factorSizes
          ).loss) /
        (2 * epsilon)
      expect(analytic, `link ${linkIndex}`).toBeCloseTo(numerical, 5)
      linkIndex++
    }
  })
})
