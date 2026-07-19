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

function runTwoStepEpisode(agent: StepAgent, episodeIndex: number): void {
  agent.startEpisode({ episodeIndex })
  for (let step = 0; step < 2; step++) {
    const observation = new Float64Array([episodeIndex + step + 1])
    agent.act(observation)
    agent.completeStep({
      reward: episodeIndex + step,
      nextState: new Float64Array([episodeIndex + step + 2]),
      terminated: step === 1,
      truncated: false,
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
