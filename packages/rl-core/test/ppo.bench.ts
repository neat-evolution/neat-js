import type { TrainableExecutor } from '@neat-evolution/executor'
import { bench, describe } from 'vitest'

import { createPPOStepAgent } from '../src/features/step-agent/ppo/createPPOStepAgent.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

const TRANSITION_COUNT = 128

function createBenchmarkExecutor(): TrainableExecutor {
  let gradient = 0
  return {
    ...createStubDevelopmentEpoch(),
    forward: () => new Float64Array([0.55, 0.45, 0.1]),
    forwardBatch: (batch) =>
      batch.map(() => new Float64Array([0.55, 0.45, 0.1])),
    backward() {},
    accumulateBackward(errors) {
      for (const error of errors) gradient += error
    },
    applyGradients() {},
    zeroGradients() {
      gradient = 0
    },
    getWeightGradients: () => new Float64Array([gradient]),
    getParameterActions: () => [],
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-benchmark' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-benchmark' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: gradient,
      },
    ],
    applyOwnedGradients: () => {},
    createSnapshot() {
      return this
    },
  }
}

function runFixedWork(): void {
  const agent = createPPOStepAgent(
    createBenchmarkExecutor(),
    {
      optimizer: { kind: 'adam', learningRate: 0.001, clipGlobalNorm: 1 },
      policy: { kind: 'categorical', categories: 2 },
      discountFactor: 0.99,
      clipRange: 0.2,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      valueClipRange: 0.2,
      gaeLambda: 0.95,
      normalizeAdvantages: true,
      minibatchSize: 32,
      epochs: 4,
      trajectoryConfig: {
        rolloutLength: 'episode',
        batchTransitions: TRANSITION_COUNT,
      },
    },
    () => 0
  )
  for (let episodeIndex = 0; episodeIndex < TRANSITION_COUNT; episodeIndex++) {
    agent.startEpisode({ episodeIndex })
    agent.act(new Float64Array([episodeIndex % 2]))
    agent.completeStep({
      reward: episodeIndex % 2,
      nextState: new Float64Array([(episodeIndex + 1) % 2]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: episodeIndex % 2,
      episodeReturn: episodeIndex % 2,
      totalSteps: 1,
      terminated: true,
    })
  }
  agent.finalize()
}

describe(`PPO fixed work (${TRANSITION_COUNT} transitions, 4 epochs)`, () => {
  bench('collects and updates one categorical rollout', runFixedWork, {
    iterations: 100,
  })
})
