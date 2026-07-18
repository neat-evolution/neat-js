import type { TrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, it } from 'vitest'
import { createA2CStepAgent } from '../src/features/actor-critic/createA2CStepAgent.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

function createMockTrainableExecutor(): TrainableExecutor & {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
} {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  const outputs = new Map<string, Float64Array>([
    ['1,0', new Float64Array([0.7, 0.3, 0.2])],
    ['0,1', new Float64Array([0.4, 0.6, 0.5])],
  ])

  return {
    ...createStubDevelopmentEpoch(),
    backwardCalls,
    forward(inputs: number[] | Float64Array): Float64Array {
      const key = Array.from(inputs).join(',')
      const output = outputs.get(key)
      if (output === undefined) {
        throw new Error(`Unexpected forward input: ${key}`)
      }
      return Float64Array.from(output)
    },
    forwardBatch(batch: Array<number[] | Float64Array>): Float64Array[] {
      return batch.map((inputs) => this.forward(inputs))
    },
    backward(outputErrors: Float64Array, learningRate: number): void {
      backwardCalls.push({ errors: Array.from(outputErrors), learningRate })
    },
    createSnapshot() {
      return {
        forward: (inputs: number[] | Float64Array) => this.forward(inputs),
        forwardBatch: (batch: Array<number[] | Float64Array>) =>
          batch.map((inputs) => this.forward(inputs)),
      }
    },
    getParameterActions: () => [],
    getOwnedParameters: () => [],
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
  }
}

describe('createA2CStepAgent', () => {
  it('trains from a collected rollout batch', () => {
    const executor = createMockTrainableExecutor()
    const agent = createA2CStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        discountFactor: 0.5,
        gradientConfig: {
          entropyCoefficient: 0,
          clipGradients: false,
          gradientClipValue: 1,
        },
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 2,
        },
      },
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1, 0]))
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([0, 1]),
      terminated: false,
      truncated: false,
    })
    agent.act(new Float64Array([0, 1]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([0, 1]),
      terminated: false,
      truncated: true,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 2,
      terminated: false,
      truncated: true,
    })

    expect(executor.backwardCalls).toHaveLength(2)
  })

  it('finalizes an eligible partial rollout exactly once', () => {
    const executor = createMockTrainableExecutor()
    const agent = createA2CStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        discountFactor: 0.5,
        gradientConfig: {
          entropyCoefficient: 0,
          clipGradients: false,
          gradientClipValue: 1,
        },
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 2,
        },
      },
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1, 0]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([0, 1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })

    expect(executor.backwardCalls).toHaveLength(0)
    agent.finalize()
    agent.finalize()
    expect(executor.backwardCalls).toHaveLength(1)
  })
})
