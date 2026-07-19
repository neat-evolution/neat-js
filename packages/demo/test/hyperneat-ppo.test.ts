import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  ownedParameterKey,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultBackpropHyperNEATGenomeOptions,
  HyperNEATAlgorithm,
} from '@neat-evolution/hyperneat'
import {
  computePPOSample,
  createPPOStepAgent,
  type PPOStepAgentConfig,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

function createActorCriticGenome() {
  const targetX = toNodeKey(NodeType.Input, 2)
  const weightOutput = toNodeKey(NodeType.Output, 0)
  const biasOutput = toNodeKey(NodeType.Output, 1)

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultBackpropHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 3 },
      inputConfig: [[0, -1]],
      outputConfig: [
        [-1, 1],
        [0, 1],
        [1, 1],
      ],
      hiddenLayerSizes: [],
      hiddenLayers: [],
      hiddenActivation: Activation.Linear,
      outputActivation: [
        [2, Activation.Softmax],
        [1, Activation.Linear],
      ],
      weightThreshold: 0,
      cppnLearningRate: 1,
    },
    { inputs: 4, outputs: 2 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.02, Activation.Linear],
        [1, 0, Activation.Linear],
      ],
      links: [
        [targetX, weightOutput, 0.05, toLinkKey(targetX, weightOutput)],
        [targetX, biasOutput, 0.01, toLinkKey(targetX, biasOutput)],
      ],
    }
  )
}

function createPPOConfig(): PPOStepAgentConfig {
  return {
    optimizer: { kind: 'adam', learningRate: 0.02 },
    policy: { kind: 'categorical', categories: 2 },
    discountFactor: 0,
    gaeLambda: 0,
    clipRange: 0.2,
    entropyCoefficient: 0,
    valueLossCoefficient: 0.5,
    normalizeAdvantages: false,
    minibatchSize: 4,
    epochs: 2,
    trajectoryConfig: {
      rolloutLength: 'episode',
      batchTransitions: 4,
    },
  }
}

function expectAlignedValues(
  left: ArrayLike<number>,
  right: ArrayLike<number>
): void {
  expect(left.length).toBe(right.length)
  for (let index = 0; index < left.length; index++) {
    expect(left[index]).toBeCloseTo(right[index] as number, 12)
  }
}

describe('fixed-substrate HyperNEAT PPO', () => {
  test('matches the complete actor-critic loss gradient at root CPPN parameters', () => {
    const genome = createActorCriticGenome()
    const observation = new Float64Array([1])
    const executor = createTrainableExecutor(createPhenotype(genome))
    const initialOutput = executor.forward(observation)
    const action = new Float64Array([1, 0])
    const oldLogProbability = Math.log(initialOutput[0] as number)
    const oldValue = initialOutput[2] as number
    const errors = new Float64Array(2)
    const sample = computePPOSample({
      action,
      currentProbabilities: initialOutput.subarray(0, 2),
      oldActionLogProbability: oldLogProbability,
      advantage: 0.75,
      currentValueEstimate: oldValue,
      oldValueEstimate: oldValue,
      returnTarget: 1,
      clipRange: 0.2,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      factorSizes: [2],
      errors,
    })
    executor.accumulateBackward(
      new Float64Array([
        sample.errors[0] as number,
        sample.errors[1] as number,
        sample.valueError,
      ])
    )
    const analytic = new Map(
      executor
        .getOwnedGradients()
        .map(({ ownerId, parameterId, value }) => [
          ownedParameterKey(ownerId, parameterId),
          value,
        ])
    )
    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')
    const epsilon = 1e-6

    const lossAt = (parameterIndex: number, delta: number): number => {
      const candidate = genome.clone()
      HyperNEATAlgorithm.applyGenomeUpdate(candidate, {
        ...update,
        parameters: update.parameters.map((parameter, index) =>
          index === parameterIndex
            ? { ...parameter, value: parameter.value + delta }
            : parameter
        ),
      })
      const output = createTrainableExecutor(
        createPhenotype(candidate)
      ).forward(observation)
      return computePPOSample({
        action,
        currentProbabilities: output.subarray(0, 2),
        oldActionLogProbability: oldLogProbability,
        advantage: 0.75,
        currentValueEstimate: output[2] as number,
        oldValueEstimate: oldValue,
        returnTarget: 1,
        clipRange: 0.2,
        entropyCoefficient: 0.01,
        valueLossCoefficient: 0.5,
        factorSizes: [2],
        errors: new Float64Array(2),
      }).loss.total
    }

    for (let index = 0; index < update.parameters.length; index++) {
      const parameter = update.parameters[index]
      if (parameter == null) throw new Error('Expected a CPPN parameter')
      const numerical =
        (lossAt(index, epsilon) - lossAt(index, -epsilon)) / (2 * epsilon)
      const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
      expect(analytic.get(key) ?? 0, key).toBeCloseTo(numerical, 5)
    }
  })

  test.each([
    'project-28:controlled:0',
    'project-28:controlled:1',
    'project-28:controlled:2',
  ])('%s learns a generated actor and critic with one refresh per Adam update', (seed) => {
    const genome = createActorCriticGenome()
    const initialPhenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(initialPhenotype)
    const observation = new Float64Array([1])
    const before = Float64Array.from(executor.forward(observation))
    const updates: number[] = []
    const config = createPPOConfig()
    const agent = createPPOStepAgent(executor, config, createRNG(seed).gen, {
      onUpdate(metrics) {
        updates.push(metrics.optimizer.updateStep)
      },
    })

    for (let episode = 0; episode < 64; episode++) {
      agent.startEpisode({ episodeIndex: episode })
      const action = agent.act(observation)
      const reward = action[0] === 1 ? 1 : 0
      agent.completeStep({
        reward,
        nextState: observation,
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

    const after = Float64Array.from(executor.forward(observation))
    expect(after[0]).toBeGreaterThan(before[0] as number)
    expect(Math.abs((after[2] as number) - 1)).toBeLessThan(
      Math.abs((before[2] as number) - 1)
    )
    expect(updates).toEqual(
      Array.from({ length: updates.length }, (_, index) => index + 1)
    )

    const state = agent.toJSON()
    const development = executor.getDevelopmentMetrics()
    expect(state.optimizer.updateStep).toBe(updates.length)
    expect(development).toMatchObject({
      numericRefreshCount: updates.length,
      generatorVersion: updates.length,
      materializedVersion: updates.length,
      initialMaterializationCount: 1,
      fullRedevelopmentCount: 0,
      fixedOwnerCount: 1,
      activeOwnerCount: 1,
    })
    expect(executor.getOwnedParameters()).not.toHaveLength(0)
    expect(
      executor
        .getOwnedParameters()
        .every(({ ownerId }) => ownerId.kind === 'root-cppn')
    ).toBe(true)

    const candidate = executor.createRedevelopedCandidate()
    expectAlignedValues(candidate.executor.forward(observation), after)
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      fullRedevelopmentCount: 1,
      expressionFlipCount: 0,
      redevelopedTopologyHash: development.fixedTopologyHash,
      redevelopedQueryMapHash: development.fixedQueryMapHash,
    })

    const committed = genome.clone()
    HyperNEATAlgorithm.applyGenomeUpdate(committed, candidate.update)
    const rebuilt = createTrainableExecutor(createPhenotype(committed))
    expectAlignedValues(rebuilt.forward(observation), after)

    const freshAgent = createPPOStepAgent(
      rebuilt,
      config,
      createRNG(`${seed}:fresh`).gen
    )
    expect(freshAgent.toJSON().optimizer.updateStep).toBe(0)
  })
})
