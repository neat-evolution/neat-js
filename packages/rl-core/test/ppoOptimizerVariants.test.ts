import {
  Activation,
  directPhenotypeParameterOwnership,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { createPPOStepAgent } from '../src/features/step-agent/ppo/createPPOStepAgent.js'

function createPhenotype(): Phenotype {
  const actions: Phenotype['actions'] = [
    [PhenotypeActionType.Link, 0, 1, 0.2],
    [PhenotypeActionType.Activation, 1, 0, Activation.Softmax],
    [PhenotypeActionType.Link, 0, 2, -0.2],
    [PhenotypeActionType.Activation, 2, 0, Activation.Softmax],
    [PhenotypeActionType.Link, 0, 3, 0.1],
    [PhenotypeActionType.Activation, 3, 0, Activation.Linear],
  ]
  const outputActivationGroups: OutputActivationGroup[] = [
    [2, Activation.Softmax],
    [1, Activation.Linear],
  ]
  return {
    length: 4,
    inputs: [0],
    outputs: [1, 2, 3],
    actions,
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups,
    trainableBiases: false,
  }
}

function run(config: OptimizerConfig): {
  parameters: number[]
  optimizer: ReturnType<
    ReturnType<typeof createPPOStepAgent>['toJSON']
  >['optimizer']
  reportedKinds: string[]
} {
  const executor = createTrainableExecutor(createPhenotype())
  const reportedKinds: string[] = []
  const agent = createPPOStepAgent(
    executor,
    {
      optimizer: config,
      policy: { kind: 'categorical', categories: 2 },
      discountFactor: 0.5,
      clipRange: 0.2,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      normalizeAdvantages: false,
      minibatchSize: 2,
      epochs: 2,
      trajectoryConfig: {
        rolloutLength: 'episode',
        batchTransitions: 2,
      },
    },
    createRNG('ppo-optimizer-variants').gen,
    {
      onUpdate: ({ optimizer }) => reportedKinds.push(optimizer.optimizer),
    }
  )
  for (let episode = 0; episode < 4; episode++) {
    const observation = episode % 2 === 0 ? 1 : -1
    const reward = episode % 2 === 0 ? 1 : 0.25
    agent.startEpisode({ episodeIndex: episode })
    agent.act(new Float64Array([observation]))
    agent.completeStep({
      reward,
      nextState: new Float64Array([observation]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: reward,
      episodeReturn: reward,
      totalSteps: 1,
      terminated: true,
    })
  }
  agent.finalize()
  return {
    parameters: executor.getOwnedParameters().map(({ value }) => value),
    optimizer: agent.toJSON().optimizer,
    reportedKinds,
  }
}

describe('PPO optimizer variants', () => {
  const variants: Array<{ name: string; config: OptimizerConfig }> = [
    { name: 'Adam', config: { kind: 'adam', learningRate: 0.01 } },
    {
      name: 'AdamW',
      config: {
        kind: 'adamw',
        learningRate: 0.01,
        weightDecay: 0.01,
      },
    },
    {
      name: 'RMSprop',
      config: { kind: 'rmsprop', learningRate: 0.005 },
    },
  ]

  test.each(variants)('$name is deterministic through the PPO lifecycle', ({
    config,
  }) => {
    const first = run(config)
    const second = run(config)

    expect(first).toEqual(second)
    expect(first.optimizer.updateStep).toBeGreaterThan(0)
    expect(first.parameters.every(Number.isFinite)).toBe(true)
    expect(new Set(first.reportedKinds)).toEqual(new Set([config.kind]))
  })

  test('the fixed PPO fixture distinguishes all three update rules', () => {
    const parameterSnapshots = variants.map(({ config }) =>
      JSON.stringify(run(config).parameters)
    )
    expect(new Set(parameterSnapshots).size).toBe(variants.length)
  })
})
