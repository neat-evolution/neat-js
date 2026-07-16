import type { TrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, it } from 'vitest'
import { createPPOStepAgent } from '../src/features/actor-critic/createPPOStepAgent.js'

function createMockTrainableExecutor(): TrainableExecutor & {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
} {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  const outputs = new Map<string, Float64Array>([
    ['1,0', new Float64Array([0.6, 0.4, 0.2])],
    ['0,1', new Float64Array([0.3, 0.7, 0.4])],
  ])

  return {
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
    getUpdatedActions() {
      return { actions: [] }
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
  }
}

function createMultiDiscreteMockExecutor(): TrainableExecutor & {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
} {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  // 2 binary factors → 4 action probs (paired softmax) + 1 value = 5 outputs
  const outputs = new Map<string, Float64Array>([
    ['1,0', new Float64Array([0.7, 0.3, 0.6, 0.4, 0.2])],
    ['0,1', new Float64Array([0.4, 0.6, 0.5, 0.5, 0.5])],
  ])

  return {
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
    getUpdatedActions() {
      return { actions: [] }
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
  }
}

function createChangingMultiDiscreteMockExecutor(): TrainableExecutor & {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
} {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  const outputs = [
    new Float64Array([0.5, 0.5, 0.5, 0.5, 0]),
    new Float64Array([0.8, 0.2, 0.3, 0.7, 0]),
  ]
  let forwardCallCount = 0

  return {
    backwardCalls,
    forward(): Float64Array {
      const output = outputs[Math.min(forwardCallCount, outputs.length - 1)]
      forwardCallCount += 1
      if (output === undefined) {
        throw new Error('Missing changing PPO test output')
      }
      return Float64Array.from(output)
    },
    forwardBatch(batch: Array<number[] | Float64Array>): Float64Array[] {
      return batch.map(() => this.forward([]))
    },
    backward(outputErrors: Float64Array, learningRate: number): void {
      backwardCalls.push({ errors: Array.from(outputErrors), learningRate })
    },
    createSnapshot() {
      return {
        forward: () => Float64Array.from(outputs[0] as Float64Array),
        forwardBatch: (batch: Array<number[] | Float64Array>) =>
          batch.map(() => Float64Array.from(outputs[0] as Float64Array)),
      }
    },
    getUpdatedActions() {
      return { actions: [] }
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
  }
}

describe('createPPOStepAgent', () => {
  it('uses raw GAE for value targets when policy advantages are normalized', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        discountFactor: 0,
        clipEpsilon: 0.2,
        entropyCoefficient: 0,
        valueLossCoefficient: 1,
        normalizeAdvantages: true,
        minibatchSize: 1,
        epochs: 1,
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
      reward: 2,
      nextState: new Float64Array([0, 1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 2,
      episodeReturn: 2,
      totalSteps: 2,
      terminated: true,
    })

    const valueErrors = executor.backwardCalls
      .map((call) => call.errors[2] as number)
      .sort((a, b) => a - b)
    expect(valueErrors[0]).toBeCloseTo(-1.6, 12)
    expect(valueErrors[1]).toBeCloseTo(0.2, 12)
  })

  it('reuses collected rollout data across PPO epochs', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        discountFactor: 0.5,
        clipEpsilon: 0.2,
        entropyCoefficient: 0,
        minibatchSize: 1,
        epochs: 2,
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

    expect(executor.backwardCalls).toHaveLength(4)
  })

  it('supports multi-discrete actions with grouped binary outputs', () => {
    const executor = createMultiDiscreteMockExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        multiDiscrete: true,
        discountFactor: 0.5,
        clipEpsilon: 0.2,
        entropyCoefficient: 0,
        minibatchSize: 1,
        epochs: 2,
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

    // 2 epochs × 2 transitions = 4 backward calls
    expect(executor.backwardCalls).toHaveLength(4)

    // Each error array should have 5 elements (2*2 action probs + 1 value)
    for (const call of executor.backwardCalls) {
      expect(call.errors).toHaveLength(5)
    }
  })

  it('uses the current joint likelihood ratio for grouped policy errors', () => {
    const executor = createChangingMultiDiscreteMockExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        multiDiscrete: true,
        discountFactor: 0,
        clipEpsilon: 0.2,
        entropyCoefficient: 0,
        valueLossCoefficient: 0,
        normalizeAdvantages: false,
        minibatchSize: 1,
        epochs: 1,
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 1,
        },
      },
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    expect(agent.act(new Float64Array([1, 0]))).toEqual(
      new Float64Array([1, 0, 1, 0])
    )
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

    expect(executor.backwardCalls).toHaveLength(1)
    expect(executor.backwardCalls[0]?.errors[0]).toBeCloseTo(-1.2, 12)
    expect(executor.backwardCalls[0]?.errors[1]).toBe(0)
    expect(executor.backwardCalls[0]?.errors[2]).toBeCloseTo(-3.2, 12)
    expect(executor.backwardCalls[0]?.errors[3]).toBe(0)
    expect(executor.backwardCalls[0]?.errors[4]).toBeCloseTo(0, 12)
  })

  it('applies entropy to every categorical probability but not the value', () => {
    const executor = createChangingMultiDiscreteMockExecutor()
    const entropyCoefficient = 0.25
    const agent = createPPOStepAgent(
      executor,
      {
        learningRate: 0.1,
        actionCount: 2,
        multiDiscrete: true,
        discountFactor: 0,
        clipEpsilon: 0.2,
        entropyCoefficient,
        valueLossCoefficient: 0,
        normalizeAdvantages: false,
        minibatchSize: 1,
        epochs: 1,
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 1,
        },
      },
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1, 0]))
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([0, 1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 0,
      episodeReturn: 0,
      totalSteps: 1,
      terminated: true,
    })

    const currentProbabilities = [0.8, 0.2, 0.3, 0.7]
    const errors = executor.backwardCalls[0]?.errors
    expect(errors).toBeDefined()
    for (let i = 0; i < currentProbabilities.length; i++) {
      const probability = currentProbabilities[i] as number
      expect(errors?.[i]).toBeCloseTo(
        entropyCoefficient * (Math.log(probability) + 1),
        12
      )
    }
    expect(errors?.[4]).toBeCloseTo(0, 12)
  })
})
