import {
  Activation,
  directPhenotypeParameterOwnership,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'
import { createTrainableExecutor } from '../../../src/features/backprop/createTrainableExecutor.js'

describe('softmax training context', () => {
  test('retains finite log probabilities and accepts logit-space errors', () => {
    const phenotype: Phenotype = {
      length: 4,
      inputs: [0],
      outputs: [1, 2, 3],
      actions: [
        [PhenotypeActionType.Link, 0, 1, 1_000],
        [PhenotypeActionType.Activation, 1, 0, Activation.Softmax],
        [PhenotypeActionType.Link, 0, 2, -1_000],
        [PhenotypeActionType.Activation, 2, 0, Activation.Softmax],
        [PhenotypeActionType.Link, 0, 3, 2],
        [PhenotypeActionType.Activation, 3, 0, Activation.Linear],
      ],
      parameterOwnership: directPhenotypeParameterOwnership,
      outputActivationGroups: [
        [2, Activation.Softmax],
        [1, Activation.Linear],
      ],
    }
    const executor = createTrainableExecutor(phenotype)
    const context = executor.forwardWithSoftmaxContext?.(new Float64Array([1]))
    if (context == null) throw new Error('Missing softmax training context')

    expect(Array.from(context.output)).toEqual([1, 0, 2])
    expect(context.logProbabilities[0]).toBeCloseTo(0, 12)
    expect(context.logProbabilities[1]).toBeCloseTo(-2_000, 12)
    expect(Number.isNaN(context.logProbabilities[2])).toBe(true)

    executor.accumulateBackwardFromSoftmaxLogits?.(
      new Float64Array([1, -1, 0.5])
    )
    expect(
      Array.from(executor.getWeightGradients()).every(Number.isFinite)
    ).toBe(true)
  })

  test('matches the compatibility Jacobian on moderate probabilities', () => {
    const phenotype = createTwoCategoryPhenotype(0.75, -0.25)
    const direct = createTrainableExecutor(phenotype)
    const compatibility = createTrainableExecutor(phenotype)
    const input = new Float64Array([1])
    const context = direct.forwardWithSoftmaxContext?.(input)
    if (context == null) throw new Error('Missing softmax training context')

    direct.accumulateBackwardFromSoftmaxLogits?.(new Float64Array([0.3, -0.3]))
    const probabilities = compatibility.forward(input)
    compatibility.accumulateBackward(
      new Float64Array([
        0.3 / (probabilities[0] as number),
        -0.3 / (probabilities[1] as number),
      ])
    )

    const directGradients = direct.getWeightGradients()
    const compatibilityGradients = compatibility.getWeightGradients()
    expect(directGradients).toHaveLength(compatibilityGradients.length)
    for (let index = 0; index < directGradients.length; index++) {
      expect(directGradients[index]).toBeCloseTo(
        compatibilityGradients[index] as number,
        12
      )
    }
  })
})

function createTwoCategoryPhenotype(
  firstWeight: number,
  secondWeight: number
): Phenotype {
  return {
    length: 3,
    inputs: [0],
    outputs: [1, 2],
    actions: [
      [PhenotypeActionType.Link, 0, 1, firstWeight],
      [PhenotypeActionType.Activation, 1, 0, Activation.Softmax],
      [PhenotypeActionType.Link, 0, 2, secondWeight],
      [PhenotypeActionType.Activation, 2, 0, Activation.Softmax],
    ],
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups: [[2, Activation.Softmax]],
  }
}
