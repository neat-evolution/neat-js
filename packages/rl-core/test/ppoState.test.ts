import {
  Activation,
  directPhenotypeParameterOwnership,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import type { LearnerUpdateMetrics } from '@neat-evolution/evaluation-runtime'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createPPOStepAgent,
  type PPOLearnerState,
  type PPOStepAgentConfig,
} from '../src/features/step-agent/ppo/createPPOStepAgent.js'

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

const config: PPOStepAgentConfig = {
  optimizer: {
    kind: 'adam',
    learningRate: 0.01,
    accumulationSteps: 2,
    reduction: 'mean',
  },
  policy: { kind: 'categorical', categories: 2 },
  discountFactor: 0,
  clipRange: 0.2,
  entropyCoefficient: 0.01,
  valueLossCoefficient: 0.5,
  normalizeAdvantages: false,
  minibatchSize: 1,
  epochs: 1,
  trajectoryConfig: {
    rolloutLength: 'episode',
    batchTransitions: 1,
  },
}

function runEpisode(
  agent: ReturnType<typeof createPPOStepAgent>,
  episodeIndex: number,
  observation: number,
  reward: number
): Float64Array {
  agent.startEpisode({ episodeIndex })
  const action = agent.act(new Float64Array([observation]))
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
  return action
}

function deterministicMetrics(metrics: LearnerUpdateMetrics) {
  return {
    ...metrics,
    ppo:
      metrics.ppo == null ? undefined : { ...metrics.ppo, samplesPerSecond: 0 },
  }
}

describe('PPO learner state', () => {
  test('continues optimizer accumulation, RNG, and metrics exactly', () => {
    const uninterruptedExecutor = createTrainableExecutor(createPhenotype())
    const uninterruptedUpdates: LearnerUpdateMetrics[] = []
    const uninterrupted = createPPOStepAgent(
      uninterruptedExecutor,
      config,
      createRNG('ppo-state').gen,
      { onUpdate: (metrics) => uninterruptedUpdates.push(metrics) }
    )
    runEpisode(uninterrupted, 0, 1, 1)
    const checkpoint = uninterrupted.toJSON()
    expect(checkpoint.optimizer.accumulationCount).toBe(1)
    expect(checkpoint.pendingDiagnostics?.samples).toBe(1)

    const resumedExecutor = createTrainableExecutor(createPhenotype())
    const resumedUpdates: LearnerUpdateMetrics[] = []
    const resumed = createPPOStepAgent(
      resumedExecutor,
      config,
      createRNG('ppo-state').gen,
      { onUpdate: (metrics) => resumedUpdates.push(metrics) },
      structuredClone(checkpoint)
    )

    const uninterruptedAction = runEpisode(uninterrupted, 1, -1, 0.5)
    const resumedAction = runEpisode(resumed, 1, -1, 0.5)

    expect(resumedAction).toEqual(uninterruptedAction)
    expect(resumedExecutor.getParameterActions()).toEqual(
      uninterruptedExecutor.getParameterActions()
    )
    expect(resumedUpdates.map(deterministicMetrics)).toEqual(
      uninterruptedUpdates.map(deterministicMetrics)
    )
    expect(resumed.toJSON()).toEqual(uninterrupted.toJSON())
  })

  test('rejects open-step, version, and configuration mismatches', () => {
    const executor = createTrainableExecutor(createPhenotype())
    const agent = createPPOStepAgent(
      executor,
      config,
      createRNG('ppo-state-errors').gen
    )
    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    expect(() => agent.toJSON()).toThrow('open step')
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })
    const state = agent.toJSON()

    expect(() =>
      createPPOStepAgent(
        createTrainableExecutor(createPhenotype()),
        config,
        createRNG('ppo-state-errors').gen,
        {},
        { ...state, version: 99 } as unknown as PPOLearnerState
      )
    ).toThrow('version')
    expect(() =>
      createPPOStepAgent(
        createTrainableExecutor(createPhenotype()),
        { ...config, clipRange: 0.1 },
        createRNG('ppo-state-errors').gen,
        {},
        state
      )
    ).toThrow('configuration mismatch')
  })

  test('validates the full restored boundary before consuming RNG draws', () => {
    const normalizedConfig: PPOStepAgentConfig = {
      ...config,
      normalization: {
        observations: { clip: 10, epsilon: 1e-8 },
        rewards: { clip: 10, epsilon: 1e-8 },
      },
      trajectoryConfig: {
        rolloutLength: 'episode',
        batchTransitions: 10,
      },
    }
    const agent = createPPOStepAgent(
      createTrainableExecutor(createPhenotype()),
      normalizedConfig,
      createRNG('ppo-state-validation').gen
    )
    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([2]),
      terminated: false,
      truncated: false,
    })
    const state = agent.toJSON()

    const missingRewardState = structuredClone(state)
    delete missingRewardState.rewardReturnMoments
    let randomDraws = 0
    const countingRng = (): number => {
      randomDraws++
      return 0
    }
    expect(() =>
      createPPOStepAgent(
        createTrainableExecutor(createPhenotype()),
        normalizedConfig,
        countingRng,
        {},
        missingRewardState
      )
    ).toThrow('missing reward normalization')
    expect(randomDraws).toBe(0)

    const invalidObservationState = structuredClone(state)
    const pendingObservation = invalidObservationState.pendingObservation
    if (pendingObservation == null) {
      throw new Error('Missing PPO pending-observation test fixture')
    }
    pendingObservation.raw[0] = Number.NaN
    expect(() =>
      createPPOStepAgent(
        createTrainableExecutor(createPhenotype()),
        normalizedConfig,
        countingRng,
        {},
        invalidObservationState
      )
    ).toThrow('finite')
    expect(randomDraws).toBe(0)

    const invalidTransitionState = structuredClone(state)
    const transition =
      invalidTransitionState.collector.currentEpisodeTransitions[0]
    if (transition == null) {
      throw new Error('Missing PPO transition test fixture')
    }
    transition.action.fill(0)
    expect(() =>
      createPPOStepAgent(
        createTrainableExecutor(createPhenotype()),
        normalizedConfig,
        countingRng,
        {},
        invalidTransitionState
      )
    ).toThrow('select every factor')
    expect(randomDraws).toBe(0)
  })
})
