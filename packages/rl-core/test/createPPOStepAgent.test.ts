import type {
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, it } from 'vitest'
import {
  createFrozenPPOStepAgent,
  createPPOStepAgent,
} from '../src/features/step-agent/ppo/createPPOStepAgent.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

interface RecordingTrainableExecutor extends TrainableExecutor {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
  accumulatedErrors: number[][]
  appliedLearningRates: number[]
  zeroGradientCalls: number
}

function createMockTrainableExecutor(): RecordingTrainableExecutor {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  const outputs = new Map<string, Float64Array>([
    ['0,0', new Float64Array([0.5, 0.5, 0])],
    ['0.999999995,0', new Float64Array([0.6, 0.4, 0.2])],
    ['1,0', new Float64Array([0.6, 0.4, 0.2])],
    ['0,1', new Float64Array([0.3, 0.7, 0.4])],
  ])

  return {
    ...createStubDevelopmentEpoch(),
    backwardCalls,
    accumulatedErrors: [],
    appliedLearningRates: [],
    zeroGradientCalls: 0,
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
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 1,
      },
    ],
    applyOwnedGradients(gradients, scale) {
      this.appliedLearningRates.push((gradients[0]?.value ?? 0) * scale)
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward(outputErrors: Float64Array) {
      this.accumulatedErrors.push(Array.from(outputErrors))
    },
    applyGradients(learningRate: number) {
      this.appliedLearningRates.push(learningRate)
    },
    zeroGradients() {
      this.zeroGradientCalls += 1
    },
  }
}

function createMultiDiscreteMockExecutor(): RecordingTrainableExecutor {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  // 2 binary factors → 4 action probs (paired softmax) + 1 value = 5 outputs
  const outputs = new Map<string, Float64Array>([
    ['1,0', new Float64Array([0.7, 0.3, 0.6, 0.4, 0.2])],
    ['0,1', new Float64Array([0.4, 0.6, 0.5, 0.5, 0.5])],
  ])

  return {
    ...createStubDevelopmentEpoch(),
    backwardCalls,
    accumulatedErrors: [],
    appliedLearningRates: [],
    zeroGradientCalls: 0,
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
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 1,
      },
    ],
    applyOwnedGradients(gradients, scale) {
      this.appliedLearningRates.push((gradients[0]?.value ?? 0) * scale)
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward(outputErrors: Float64Array) {
      this.accumulatedErrors.push(Array.from(outputErrors))
    },
    applyGradients(learningRate: number) {
      this.appliedLearningRates.push(learningRate)
    },
    zeroGradients() {
      this.zeroGradientCalls += 1
    },
  }
}

function createChangingMultiDiscreteMockExecutor(): RecordingTrainableExecutor {
  const backwardCalls: Array<{ errors: number[]; learningRate: number }> = []
  const outputs = [
    new Float64Array([0.5, 0.5, 0.5, 0.5, 0]),
    new Float64Array([0.8, 0.2, 0.3, 0.7, 0]),
    new Float64Array([0.6, 0.4, 0.4, 0.6, 0]),
  ]
  let forwardCallCount = 0

  return {
    ...createStubDevelopmentEpoch(),
    backwardCalls,
    accumulatedErrors: [],
    appliedLearningRates: [],
    zeroGradientCalls: 0,
    forward(): Float64Array {
      const output =
        forwardCallCount === 0
          ? outputs[0]
          : outputs[
              Math.min(this.appliedLearningRates.length + 1, outputs.length - 1)
            ]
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
    getParameterActions: () => [],
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 1,
      },
    ],
    applyOwnedGradients(gradients, scale) {
      this.appliedLearningRates.push((gradients[0]?.value ?? 0) * scale)
    },
    getWeightGradients() {
      return new Float64Array(0)
    },
    accumulateBackward(outputErrors: Float64Array) {
      this.accumulatedErrors.push(Array.from(outputErrors))
    },
    applyGradients(learningRate: number) {
      this.appliedLearningRates.push(learningRate)
    },
    zeroGradients() {
      this.zeroGradientCalls += 1
    },
  }
}

describe('createPPOStepAgent', () => {
  it('freezes normalization and exposes only the policy head', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        normalization: { observations: { clip: 10, epsilon: 1e-8 } },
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
      nextState: new Float64Array([3, 0]),
      terminated: false,
      truncated: false,
    })
    agent.act(new Float64Array([3, 0]))
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([3, 0]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 0,
      episodeReturn: 0,
      totalSteps: 2,
      terminated: true,
    })
    agent.finalize()

    const forwardedInputs: number[][] = []
    const frozenExecutor: StaticExecutor = {
      forward(inputs) {
        forwardedInputs.push(Array.from(inputs))
        return new Float64Array([0.75, 0.25, 1e12])
      },
      forwardBatch(batch) {
        return batch.map((inputs) => this.forward(inputs))
      },
    }
    const frozen = createFrozenPPOStepAgent(
      frozenExecutor,
      structuredClone(agent.toFrozenPolicyState())
    )

    expect(Array.from(frozen.act(new Float64Array([3, 0])))).toEqual([
      0.75, 0.25,
    ])
    frozen.act(new Float64Array([3, 0]))
    expect(forwardedInputs).toHaveLength(2)
    expect(forwardedInputs[0]?.[0]).toBeCloseTo(1, 7)
    expect(forwardedInputs[0]?.[1]).toBe(0)
    expect(forwardedInputs[1]).toEqual(forwardedInputs[0])
  })

  it('cannot freeze PPO before learner finalization', () => {
    const agent = createPPOStepAgent(
      createMockTrainableExecutor(),
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        minibatchSize: 1,
        epochs: 1,
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 2,
        },
      },
      () => 0
    )

    expect(() =>
      agent.createFrozenAgent?.({
        forward: () => new Float64Array([0.5, 0.5, 0]),
        forwardBatch: () => [],
      })
    ).toThrow('PPO must be finalized before freezing its policy')
  })

  it('uses raw GAE for value targets when policy advantages are normalized', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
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

    const valueErrors = executor.accumulatedErrors
      .map((errors) => errors[2] as number)
      .sort((a, b) => a - b)
    expect(valueErrors[0]).toBeCloseTo(-1.6, 12)
    expect(valueErrors[1]).toBeCloseTo(0.2, 12)
  })

  it('reuses collected rollout data across PPO epochs', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0.5,
        clipRange: 0.2,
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

    expect(executor.backwardCalls).toHaveLength(0)
    expect(executor.accumulatedErrors).toHaveLength(4)
    expect(executor.appliedLearningRates).toEqual([0.1, 0.1, 0.1, 0.1])
  })

  it('supports multi-discrete actions with grouped binary outputs', () => {
    const executor = createMultiDiscreteMockExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'multi-categorical', factors: [2, 2] },
        discountFactor: 0.5,
        clipRange: 0.2,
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

    // 2 epochs × 2 transitions = 4 accumulated samples and 4 size-1 updates
    expect(executor.backwardCalls).toHaveLength(0)
    expect(executor.accumulatedErrors).toHaveLength(4)
    expect(executor.appliedLearningRates).toEqual([0.1, 0.1, 0.1, 0.1])

    // Each error array should have 5 elements (2*2 action probs + 1 value)
    for (const errors of executor.accumulatedErrors) {
      expect(errors).toHaveLength(5)
    }
  })

  it('uses the current joint likelihood ratio for grouped policy errors', () => {
    const executor = createChangingMultiDiscreteMockExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'multi-categorical', factors: [2, 2] },
        discountFactor: 0,
        clipRange: 0.2,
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

    expect(executor.accumulatedErrors).toHaveLength(1)
    expect(executor.accumulatedErrors[0]?.[0]).toBeCloseTo(-1.2, 12)
    expect(executor.accumulatedErrors[0]?.[1]).toBe(0)
    expect(executor.accumulatedErrors[0]?.[2]).toBeCloseTo(-3.2, 12)
    expect(executor.accumulatedErrors[0]?.[3]).toBe(0)
    expect(executor.accumulatedErrors[0]?.[4]).toBeCloseTo(0, 12)
  })

  it('applies entropy to every categorical probability but not the value', () => {
    const executor = createChangingMultiDiscreteMockExecutor()
    const entropyCoefficient = 0.25
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'multi-categorical', factors: [2, 2] },
        discountFactor: 0,
        clipRange: 0.2,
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
    const errors = executor.accumulatedErrors[0]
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

  it('re-evaluates the current policy while preserving old rollout odds', () => {
    const executor = createChangingMultiDiscreteMockExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'multi-categorical', factors: [2, 2] },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        valueLossCoefficient: 0,
        normalizeAdvantages: false,
        minibatchSize: 1,
        epochs: 2,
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

    expect(executor.appliedLearningRates).toEqual([0.1, 0.1])
    expect(executor.accumulatedErrors).toHaveLength(2)
    expect(executor.accumulatedErrors[0]?.[0]).toBeCloseTo(-1.2, 12)
    expect(executor.accumulatedErrors[0]?.[2]).toBeCloseTo(-3.2, 12)
    expect(executor.accumulatedErrors[1]?.[0]).toBeCloseTo(-1.6, 12)
    expect(executor.accumulatedErrors[1]?.[2]).toBeCloseTo(-2.4, 12)
  })

  it('applies one averaged update per actual minibatch size', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        valueLossCoefficient: 0,
        normalizeAdvantages: false,
        minibatchSize: 2,
        epochs: 1,
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 3,
        },
      },
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    for (let step = 0; step < 3; step++) {
      const state =
        step % 2 === 0 ? new Float64Array([1, 0]) : new Float64Array([0, 1])
      const nextState =
        step % 2 === 0 ? new Float64Array([0, 1]) : new Float64Array([1, 0])
      agent.act(state)
      agent.completeStep({
        reward: 1,
        nextState,
        terminated: step === 2,
        truncated: false,
      })
    }
    agent.endEpisode({
      fitness: 3,
      episodeReturn: 3,
      totalSteps: 3,
      terminated: true,
    })

    expect(executor.backwardCalls).toHaveLength(0)
    expect(executor.accumulatedErrors).toHaveLength(3)
    expect(executor.zeroGradientCalls).toBe(2)
    expect(executor.appliedLearningRates).toEqual([0.1, 0.1])
    expect(executor.accumulatedErrors[0]?.[0]).toBeCloseTo(-1, 12)
    expect(executor.accumulatedErrors[1]?.[0]).toBeCloseTo(-2 / 3, 12)
    expect(executor.accumulatedErrors[2]?.[0]).toBeCloseTo(-4 / 3, 12)
  })

  it('finalizes an eligible partial trajectory exactly once', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        normalizeAdvantages: false,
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

    expect(executor.accumulatedErrors).toHaveLength(0)
    agent.finalize()
    expect(executor.accumulatedErrors).toHaveLength(1)
    expect(executor.appliedLearningRates).toEqual([0.1])
    agent.finalize()
    expect(executor.accumulatedErrors).toHaveLength(1)
  })

  it('refuses to finalize an open step', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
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

    expect(() => agent.finalize()).toThrow(
      'finalize() called with an open step'
    )
  })

  it('does not train a rollout shorter than the configured minimum', () => {
    const executor = createMockTrainableExecutor()
    const agent = createPPOStepAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1 },
        policy: { kind: 'categorical', categories: 2 },
        discountFactor: 0,
        clipRange: 0.2,
        entropyCoefficient: 0,
        minibatchSize: 1,
        epochs: 1,
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 2,
          minRolloutLength: 2,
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
    agent.finalize()

    expect(executor.accumulatedErrors).toHaveLength(0)
    expect(executor.appliedLearningRates).toHaveLength(0)
  })

  it('rejects a zero minibatch size before training', () => {
    expect(() =>
      createPPOStepAgent(
        createMockTrainableExecutor(),
        {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0.99,
          clipRange: 0.2,
          entropyCoefficient: 0,
          minibatchSize: 0,
          epochs: 1,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 1,
          },
        },
        () => 0
      )
    ).toThrow('PPO minibatch size must be a positive integer')
  })

  it('rejects categorical factors with fewer than two choices', () => {
    expect(() =>
      createPPOStepAgent(
        createMockTrainableExecutor(),
        {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'multi-categorical', factors: [2, 1] },
          discountFactor: 0.99,
          clipRange: 0.2,
          entropyCoefficient: 0,
          minibatchSize: 1,
          epochs: 1,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 1,
          },
        },
        () => 0
      )
    ).toThrow('factor 1 must contain at least two categories')
  })
})
