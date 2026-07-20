import {
  Activation,
  directPhenotypeParameterOwnership,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import type { StepAgent } from '../src/features/step-agent/core/StepAgent.js'
import { createPPOStepAgent } from '../src/features/step-agent/ppo/createPPOStepAgent.js'
import {
  createPPOVectorStepAgent,
  type PPOVectorStepAgentConfig,
} from '../src/features/step-agent/ppo/createPPOVectorStepAgent.js'

const vectorConfig: PPOVectorStepAgentConfig = {
  streams: 2,
  ppo: {
    optimizer: { kind: 'adam', learningRate: 0.01 },
    policy: { kind: 'categorical', categories: 2 },
    discountFactor: 0.9,
    gaeLambda: 0.95,
    clipRange: 0.2,
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    normalizeAdvantages: true,
    minibatchSize: 4,
    epochs: 1,
    trajectoryConfig: { rolloutLength: 2, batchTransitions: 4 },
  },
}

describe('PPO vector step agent', () => {
  test('restores stratified schedules, weights, and optimizer state exactly', () => {
    const stratifiedConfig: PPOVectorStepAgentConfig = {
      ...vectorConfig,
      ppo: {
        ...vectorConfig.ppo,
        importanceSampling: {
          kind: 'stratified-with-replacement',
          strata: [
            { key: 'quiet', targetMass: 0.25 },
            { key: 'salient', targetMass: 0.75 },
          ],
          fallbackStratum: 'salient',
        },
      },
    }
    const callbacks = {
      sampleStratum(info: unknown) {
        return info === 'quiet' ? 'quiet' : 'salient'
      },
    }
    const firstExecutor = createTrainableExecutor(createPhenotype())
    const first = createPPOVectorStepAgent(
      firstExecutor,
      stratifiedConfig,
      createRNG('ppo-vector-stratified-restore').gen,
      callbacks
    )
    runTwoStepEpisode(requireAgent(first.streamAgents, 0), 0, 'quiet')
    runTwoStepEpisode(requireAgent(first.streamAgents, 1), 1, 'salient')
    const learnerState = first.toJSON()
    const parameterSnapshot = firstExecutor.createParameterSnapshot?.()
    if (parameterSnapshot == null) {
      throw new Error('Test executor cannot snapshot parameters')
    }
    const resumedExecutor = createTrainableExecutor(createPhenotype())
    resumedExecutor.restoreParameterSnapshot?.(parameterSnapshot)
    const resumed = createPPOVectorStepAgent(
      resumedExecutor,
      stratifiedConfig,
      createRNG('ppo-vector-stratified-restore').gen,
      callbacks,
      structuredClone(learnerState)
    )

    runTwoStepEpisode(requireAgent(first.streamAgents, 0), 2, 'quiet')
    runTwoStepEpisode(requireAgent(first.streamAgents, 1), 3, 'salient')
    runTwoStepEpisode(requireAgent(resumed.streamAgents, 0), 2, 'quiet')
    runTwoStepEpisode(requireAgent(resumed.streamAgents, 1), 3, 'salient')

    expect(resumedExecutor.getParameterActions()).toEqual(
      firstExecutor.getParameterActions()
    )
    expect(resumed.toJSON()).toEqual(first.toJSON())
  })

  test('reports every immutable transition after GAE without requiring updates', () => {
    const executor = createTrainableExecutor(createPhenotype())
    const before = executor.getParameterActions()
    const analyses: Array<{
      samples: readonly { trajectoryIndex: number; rawAdvantage: number }[]
    }> = []
    const vector = createPPOVectorStepAgent(
      executor,
      {
        ...vectorConfig,
        ppo: { ...vectorConfig.ppo, updatesEnabled: false },
      },
      createRNG('ppo-vector-analysis').gen,
      { onRolloutAnalysis: (analysis) => analyses.push(analysis) }
    )

    runTwoStepEpisode(requireAgent(vector.streamAgents, 0), 0)
    runTwoStepEpisode(requireAgent(vector.streamAgents, 1), 1)

    expect(analyses).toHaveLength(1)
    expect(analyses[0]?.samples).toHaveLength(4)
    expect(
      analyses[0]?.samples.map(({ trajectoryIndex }) => trajectoryIndex)
    ).toEqual([0, 0, 1, 1])
    expect(
      analyses[0]?.samples.every(({ rawAdvantage }) =>
        Number.isFinite(rawAdvantage)
      )
    ).toBe(true)
    expect(executor.getParameterActions()).toEqual(before)
  })

  test('matches single-stream PPO on equivalent deterministic trajectories', () => {
    const singleExecutor = createTrainableExecutor(createPhenotype())
    const vectorExecutor = createTrainableExecutor(createPhenotype())
    const singleRollouts: number[] = []
    const vectorRollouts: number[] = []
    const single = createPPOStepAgent(
      singleExecutor,
      vectorConfig.ppo,
      createRNG('ppo-vector-equivalence').gen,
      { onRollout: ({ transitions }) => singleRollouts.push(transitions) }
    )
    const vector = createPPOVectorStepAgent(
      vectorExecutor,
      vectorConfig,
      createRNG('ppo-vector-equivalence').gen,
      {
        onRollout(metrics) {
          vectorRollouts.push(metrics.transitions)
          expect(metrics.streamCount).toBe(2)
          expect(metrics.trajectoryLengths).toEqual([2, 2])
        },
      }
    )

    for (let episode = 0; episode < 2; episode++) {
      runTwoStepEpisode(single, episode)
      runTwoStepEpisode(requireAgent(vector.streamAgents, episode), episode)
    }
    single.finalize()
    vector.finalize()

    expect(singleRollouts).toEqual([4])
    expect(vectorRollouts).toEqual([4])
    expect(vectorExecutor.getParameterActions()).toEqual(
      singleExecutor.getParameterActions()
    )
  })

  test('restores partial stream collection and RNG exactly', () => {
    const firstExecutor = createTrainableExecutor(createPhenotype())
    const first = createPPOVectorStepAgent(
      firstExecutor,
      vectorConfig,
      createRNG('ppo-vector-restore').gen
    )
    runTwoStepEpisode(requireAgent(first.streamAgents, 0), 0)
    const checkpoint = first.toJSON()
    const resumedExecutor = createTrainableExecutor(createPhenotype())
    const resumed = createPPOVectorStepAgent(
      resumedExecutor,
      vectorConfig,
      createRNG('ppo-vector-restore').gen,
      {},
      structuredClone(checkpoint)
    )

    runTwoStepEpisode(requireAgent(first.streamAgents, 1), 1)
    runTwoStepEpisode(requireAgent(resumed.streamAgents, 1), 1)

    expect(resumedExecutor.getParameterActions()).toEqual(
      firstExecutor.getParameterActions()
    )
    expect(resumed.toJSON()).toEqual(first.toJSON())
  })
})

function runTwoStepEpisode(
  agent: StepAgent,
  episodeIndex: number,
  info?: unknown
): void {
  agent.startEpisode({ episodeIndex })
  for (let step = 0; step < 2; step++) {
    const observation = new Float64Array([episodeIndex + step + 1])
    agent.act(observation)
    agent.completeStep({
      reward: episodeIndex + step,
      nextState: new Float64Array([episodeIndex + step + 2]),
      terminated: step === 1,
      truncated: false,
      info,
    })
  }
  agent.endEpisode({
    fitness: 0,
    episodeReturn: 0,
    totalSteps: 2,
    terminated: true,
  })
}

function requireAgent(agents: readonly StepAgent[], index: number): StepAgent {
  const agent = agents[index]
  if (agent == null) throw new Error(`Missing test stream agent ${index}`)
  return agent
}

function createPhenotype(): Phenotype {
  return {
    length: 4,
    inputs: [0],
    outputs: [1, 2, 3],
    actions: [
      [PhenotypeActionType.Link, 0, 1, 0.2],
      [PhenotypeActionType.Activation, 1, 0, Activation.Softmax],
      [PhenotypeActionType.Link, 0, 2, -0.2],
      [PhenotypeActionType.Activation, 2, 0, Activation.Softmax],
      [PhenotypeActionType.Link, 0, 3, 0.1],
      [PhenotypeActionType.Activation, 3, 0, Activation.Linear],
    ],
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups: [
      [2, Activation.Softmax],
      [1, Activation.Linear],
    ],
    trainableBiases: false,
  }
}
