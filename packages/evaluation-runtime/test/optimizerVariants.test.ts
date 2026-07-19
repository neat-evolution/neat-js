import {
  Activation,
  directPhenotypeParameterOwnership,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { describe, expect, test } from 'vitest'

import { createAgent } from '../src/features/backprop/index.js'

const inputs = [[-1], [0], [1], [2]]
const targets = [[-3], [-1], [1], [3]]

function createLinearPhenotype(): Phenotype {
  return {
    length: 2,
    inputs: [0],
    outputs: [1],
    actions: [
      [PhenotypeActionType.Link, 0, 1, 0.5],
      [PhenotypeActionType.Activation, 1, 0.25, Activation.Linear],
    ],
    parameterOwnership: directPhenotypeParameterOwnership,
  }
}

function train(config: OptimizerConfig): {
  initialLoss: number
  finalLoss: number
  parameters: number[]
} {
  const executor = createTrainableExecutor(createLinearPhenotype())
  const initialLoss = datasetLoss(executor)
  const trainer = createAgent(executor, {
    optimizer: config,
    epochs: 5,
  })
  trainer.train({
    inputs,
    targets,
    count: inputs.length,
    loss: { kind: 'mean-squared-error' },
  })
  return {
    initialLoss,
    finalLoss: datasetLoss(executor),
    parameters: executor.getOwnedParameters().map(({ value }) => value),
  }
}

function datasetLoss(
  executor: ReturnType<typeof createTrainableExecutor>
): number {
  let sum = 0
  for (let index = 0; index < inputs.length; index++) {
    const output = executor.forward(inputs[index] ?? [])
    const target = targets[index]?.[0] ?? 0
    sum += ((output[0] ?? 0) - target) ** 2
  }
  return sum / inputs.length
}

describe('supervised optimizer variants', () => {
  test.each<{
    name: string
    config: OptimizerConfig
  }>([
    {
      name: 'Adam',
      config: { kind: 'adam', learningRate: 0.05 },
    },
    {
      name: 'AdamW',
      config: {
        kind: 'adamw',
        learningRate: 0.05,
        weightDecay: 0.01,
      },
    },
    {
      name: 'RMSprop',
      config: { kind: 'rmsprop', learningRate: 0.02 },
    },
  ])('$name is deterministic and lowers the fixed regression loss', ({
    config,
  }) => {
    const first = train(config)
    const second = train(config)

    expect(first).toEqual(second)
    expect(first.finalLoss).toBeLessThan(first.initialLoss)
    expect(first.parameters.every(Number.isFinite)).toBe(true)
  })
})
