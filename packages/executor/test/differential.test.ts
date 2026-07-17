import {
  Activation,
  directPhenotypeParameterOwnership,
  isPhenotypeActivationAction,
  isPhenotypeLinkAction,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'

import { createExecutor, createTrainableExecutor } from '../src/index.js'

const baseSeed = 0x5eedc0de
const caseCount = 12
const epsilon = 1e-5

const activations = [
  Activation.Linear,
  Activation.ELU,
  Activation.Sigmoid,
  Activation.Swish,
  Activation.Tanh,
  Activation.Gaussian,
  Activation.OffsetGaussian,
  Activation.GELU,
  Activation.Sine,
  Activation.Cos,
  Activation.Softsign,
  Activation.Mish,
] as const

const createRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const randomRange = (random: () => number, min: number, max: number): number =>
  min + (max - min) * random()

interface DifferentialCase {
  seed: number
  phenotype: Phenotype
  input: number[]
  target: number[]
}

const createDifferentialCase = (seed: number): DifferentialCase => {
  const random = createRandom(seed)
  const hiddenActivation = activations[
    Math.floor(random() * activations.length)
  ] as Activation
  const outputActivation = activations[
    Math.floor(random() * activations.length)
  ] as Activation
  const actions: PhenotypeAction[] = []

  for (let input = 0; input < 2; input++) {
    for (let hidden = 2; hidden < 4; hidden++) {
      actions.push([
        PhenotypeActionType.Link,
        input,
        hidden,
        randomRange(random, -0.4, 0.4),
      ])
    }
  }
  for (let hidden = 2; hidden < 4; hidden++) {
    actions.push([
      PhenotypeActionType.Activation,
      hidden,
      randomRange(random, -0.25, 0.25),
      hiddenActivation,
    ])
  }
  for (let hidden = 2; hidden < 4; hidden++) {
    for (let output = 4; output < 6; output++) {
      actions.push([
        PhenotypeActionType.Link,
        hidden,
        output,
        randomRange(random, -0.4, 0.4),
      ])
    }
  }
  for (let output = 4; output < 6; output++) {
    actions.push([
      PhenotypeActionType.Activation,
      output,
      randomRange(random, -0.25, 0.25),
      outputActivation,
    ])
  }

  return {
    seed,
    phenotype: {
      length: 6,
      inputs: [0, 1],
      outputs: [4, 5],
      actions,
      parameterOwnership: directPhenotypeParameterOwnership,
      trainableBiases: true,
    },
    input: [randomRange(random, -0.75, 0.75), randomRange(random, -0.75, 0.75)],
    target: [randomRange(random, -0.5, 0.5), randomRange(random, -0.5, 0.5)],
  }
}

const cloneActions = (actions: PhenotypeAction[]): PhenotypeAction[] =>
  actions.map((action) =>
    isPhenotypeLinkAction(action)
      ? [action[0], action[1], action[2], action[3]]
      : [action[0], action[1], action[2], action[3]]
  )

const loss = (
  testCase: DifferentialCase,
  actions: PhenotypeAction[]
): number => {
  const output = createExecutor({
    ...testCase.phenotype,
    actions,
  }).forward(testCase.input)
  let result = 0
  for (let i = 0; i < output.length; i++) {
    const difference = (output[i] as number) - (testCase.target[i] as number)
    result += 0.5 * difference * difference
  }
  return result
}

const perturb = (
  actions: PhenotypeAction[],
  actionIndex: number,
  delta: number
): PhenotypeAction[] => {
  const result = cloneActions(actions)
  const action = result[actionIndex]
  if (action == null) throw new Error(`Missing action ${actionIndex}`)
  if (isPhenotypeLinkAction(action)) {
    action[3] += delta
  } else if (isPhenotypeActivationAction(action)) {
    action[2] += delta
  }
  return result
}

describe('seeded executor differentials', () => {
  test.each(
    Array.from({ length: caseCount }, (_, index) =>
      createDifferentialCase(baseSeed + index)
    )
  )('seed $seed matches static forward and finite differences', (testCase) => {
    const staticOutput = createExecutor(testCase.phenotype).forward(
      testCase.input
    )
    const trainable = createTrainableExecutor(testCase.phenotype)
    const trainableOutput = trainable.forward(testCase.input)
    const message = `seed=${testCase.seed}`

    expect(trainableOutput, message).toHaveLength(staticOutput.length)
    for (let i = 0; i < staticOutput.length; i++) {
      expect(trainableOutput[i], message).toBeCloseTo(
        staticOutput[i] as number,
        14
      )
    }

    const errors = Float64Array.from(trainableOutput, (value, index) => {
      return value - (testCase.target[index] as number)
    })
    trainable.backward(errors, 1)
    const updated = trainable.getUpdatedActions().actions

    for (let i = 0; i < testCase.phenotype.actions.length; i++) {
      const originalAction = testCase.phenotype.actions[i]
      const updatedAction = updated[i]
      if (originalAction == null || updatedAction == null) {
        throw new Error(`${message} missing action ${i}`)
      }
      const originalParameter = isPhenotypeLinkAction(originalAction)
        ? originalAction[3]
        : originalAction[2]
      const updatedParameter = isPhenotypeLinkAction(updatedAction)
        ? updatedAction[3]
        : updatedAction[2]
      const analytic = originalParameter - updatedParameter
      const numerical =
        (loss(testCase, perturb(testCase.phenotype.actions, i, epsilon)) -
          loss(testCase, perturb(testCase.phenotype.actions, i, -epsilon))) /
        (2 * epsilon)

      expect(analytic, `${message} action=${i}`).toBeCloseTo(numerical, 4)
    }
  })
})
