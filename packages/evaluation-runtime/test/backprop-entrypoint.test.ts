import type { OwnedGradient, PhenotypeAction } from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vitest'

import { createAgent } from '../src/features/backprop/index.js'

describe('backprop learner entrypoint', () => {
  test('exports the session runtime field by its semantic name', () => {
    expect(createAgent).toBeTypeOf('function')
  })

  test('uses one evaluation-local optimizer and emits typed update metrics', () => {
    const ownerId = { kind: 'direct-genome' } as const
    const parameterId = {
      kind: 'link-weight',
      fromNodeKey: 0,
      toNodeKey: 1,
    } as const
    let accumulatedGradient = 0
    const applied: number[] = []
    const forward = vi.fn(() => new Float64Array([0]))
    const forwardInto = vi.fn(
      (_input: number[] | Float64Array, output: Float64Array) => {
        output[0] = 0
        return output
      }
    )
    const executor: TrainableExecutor = {
      forward,
      forwardInto,
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: (): PhenotypeAction[] => [],
      getWeightGradients: () => new Float64Array([accumulatedGradient]),
      getOwnedParameters: () => [{ ownerId, parameterId, value: 0 }],
      getOwnedGradients: (): OwnedGradient[] => [
        { ownerId, parameterId, value: accumulatedGradient },
      ],
      hasParameterChanges: () => true,
      applyOwnedGradients: (gradients, scale) => {
        applied.push((gradients[0]?.value ?? 0) * scale)
      },
      createSnapshot: () => ({ forward: () => [], forwardBatch: () => [] }),
      createRedevelopedCandidate: () => {
        throw new Error('Redevelopment is outside this learner-entrypoint test')
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
      accumulateBackward: (errors) => {
        accumulatedGradient += errors[0] ?? 0
      },
      applyGradients: () => {
        throw new Error('implicit SGD must not be used')
      },
      zeroGradients: () => {
        accumulatedGradient = 0
      },
    }
    const record = vi.fn()
    const telemetry = vi.fn()
    const scheduleWriteback = vi.fn()
    const trainer = createAgent(
      executor,
      {
        optimizer: {
          kind: 'adam',
          learningRate: { kind: 'constant', value: 0.1 },
          epsilon: 1e-8,
          reduction: 'mean',
          accumulationSteps: 2,
        },
        epochs: 1,
        batchSize: 1,
        telemetry: 'updates',
      },
      {
        rng: createRNG('backprop-optimizer'),
        telemetry: {
          wants: () => true,
          record,
          toJSON: () => ({ wantedMetrics: ['learner-update'] }),
        },
        recordTelemetry: telemetry,
        scheduleWriteback,
      }
    )

    trainer.train({
      inputs: [new Float64Array([1]), new Float64Array([2])],
      targets: [new Float64Array([1]), new Float64Array([3])],
      count: 2,
      loss: { kind: 'mean-squared-error' },
    })

    expect(applied).toEqual([expect.closeTo(-0.1, 9)])
    expect(forwardInto).toHaveBeenCalledTimes(2)
    expect(forward).not.toHaveBeenCalled()
    expect(record).toHaveBeenCalledWith(
      'learner-update',
      expect.objectContaining({
        version: 1,
        learner: 'supervised-backprop',
        samples: 2,
        optimizer: expect.objectContaining({
          optimizer: 'adam',
          updateStep: 1,
        }),
      })
    )
    expect(telemetry).toHaveBeenCalledWith(
      executor,
      'learner-updates',
      expect.any(Array)
    )
    expect(telemetry).toHaveBeenCalledWith(
      executor,
      'backprop-learner-summary',
      expect.objectContaining({
        updates: 1,
        samples: 2,
        fusedBatch: false,
        retainedUpdateDetails: 1,
      })
    )
    expect(scheduleWriteback).toHaveBeenCalledOnce()
  })

  test('uses one mean-reduced optimizer update for a full batch', () => {
    const ownerId = { kind: 'direct-genome' } as const
    const parameterId = {
      kind: 'link-weight',
      fromNodeKey: 0,
      toNodeKey: 1,
    } as const
    let accumulatedGradient = 0
    let ownedGradientReads = 0
    const applied: number[] = []
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0]),
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: () => [],
      getWeightGradients: () => new Float64Array([accumulatedGradient]),
      getOwnedParameters: () => [{ ownerId, parameterId, value: 0 }],
      getOwnedGradients: () => {
        ownedGradientReads++
        return [{ ownerId, parameterId, value: accumulatedGradient }]
      },
      hasParameterChanges: () => false,
      applyOwnedGradients: (gradients, scale) => {
        applied.push((gradients[0]?.value ?? 0) * scale)
      },
      createSnapshot: () => ({ forward: () => [], forwardBatch: () => [] }),
      createRedevelopedCandidate: () => {
        throw new Error('Redevelopment is outside this batching test')
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
      accumulateBackward: (errors) => {
        accumulatedGradient += errors[0] ?? 0
      },
      applyGradients: () => {},
      zeroGradients: () => {
        accumulatedGradient = 0
      },
    }
    const scheduleWriteback = vi.fn()
    const trainer = createAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1, reduction: 'mean' },
        epochs: 1,
      },
      { rng: createRNG('no-op-writeback'), scheduleWriteback }
    )

    trainer.train({
      inputs: [[1], [2]],
      targets: [[1], [3]],
      count: 2,
      loss: { kind: 'mean-squared-error' },
    })

    expect(applied).toEqual([expect.closeTo(-0.4, 12)])
    expect(ownedGradientReads).toBe(1)
    expect(scheduleWriteback).not.toHaveBeenCalled()
  })

  test('uses fused batches and retains constant-size summary telemetry', () => {
    const ownerId = { kind: 'direct-genome' } as const
    const parameterId = {
      kind: 'link-weight',
      fromNodeKey: 0,
      toNodeKey: 1,
    } as const
    let accumulatedGradient = 0
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0]),
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: () => [],
      getWeightGradients: () => new Float64Array([accumulatedGradient]),
      getOwnedParameters: () => [{ ownerId, parameterId, value: 0 }],
      getOwnedGradients: () => [
        { ownerId, parameterId, value: accumulatedGradient },
      ],
      applyOwnedGradients: () => {},
      createSnapshot: () => ({ forward: () => [], forwardBatch: () => [] }),
      createRedevelopedCandidate: () => {
        throw new Error('Redevelopment is outside this telemetry test')
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 100,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
      accumulateBackward: () => {},
      accumulateBatchGradients: (inputs, start, end, outputGradient) => {
        let loss = 0
        const output = new Float64Array(1)
        const gradients = new Float64Array(1)
        for (let index = start; index < end; index++) {
          gradients.fill(0)
          loss += outputGradient(output, index, gradients)
          accumulatedGradient += gradients[0] ?? 0
        }
        expect(inputs).toHaveLength(2)
        return loss
      },
      applyGradients: () => {},
      zeroGradients: () => {
        accumulatedGradient = 0
      },
    }
    const telemetry = vi.fn()
    const trainer = createAgent(
      executor,
      {
        optimizer: { kind: 'sgd', learningRate: 0.1, reduction: 'mean' },
        epochs: 100,
      },
      { rng: createRNG('bounded-telemetry'), recordTelemetry: telemetry }
    )

    trainer.train({
      inputs: [[1], [2]],
      targets: [[1], [3]],
      count: 2,
      loss: { kind: 'mean-squared-error' },
    })

    expect(telemetry).toHaveBeenCalledTimes(1)
    expect(telemetry).toHaveBeenCalledWith(
      executor,
      'backprop-learner-summary',
      expect.objectContaining({
        updates: 100,
        samples: 200,
        fusedBatch: true,
        retainedUpdateDetails: 0,
      })
    )
  })

  test('applies one update per batch and uses the actual tail size', () => {
    const ownerId = { kind: 'direct-genome' } as const
    const parameterId = {
      kind: 'link-weight',
      fromNodeKey: 0,
      toNodeKey: 1,
    } as const
    let accumulatedGradient = 0
    let gradientReads = 0
    const applied: number[] = []
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0]),
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: () => [],
      getWeightGradients: () => new Float64Array([accumulatedGradient]),
      getOwnedParameters: () => [{ ownerId, parameterId, value: 0 }],
      getOwnedGradients: () => {
        gradientReads++
        return [{ ownerId, parameterId, value: accumulatedGradient }]
      },
      applyOwnedGradients: (gradients, scale) => {
        applied.push((gradients[0]?.value ?? 0) * scale)
      },
      createSnapshot: () => ({ forward: () => [], forwardBatch: () => [] }),
      createRedevelopedCandidate: () => {
        throw new Error('Redevelopment is outside this batching test')
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
      accumulateBackward: (errors) => {
        accumulatedGradient += errors[0] ?? 0
      },
      applyGradients: () => {},
      zeroGradients: () => {
        accumulatedGradient = 0
      },
    }
    const trainer = createAgent(executor, {
      optimizer: { kind: 'sgd', learningRate: 0.1, reduction: 'mean' },
      epochs: 2,
      batchSize: 2,
    })

    trainer.train({
      inputs: [[1], [2], [3], [4], [5]],
      targets: [[1], [1], [1], [1], [3]],
      count: 5,
      loss: { kind: 'mean-squared-error' },
    })

    expect(gradientReads).toBe(6)
    expect(applied).toHaveLength(6)
    expect(applied[2]).toBeCloseTo(-0.6, 12)
    expect(applied[5]).toBeCloseTo(-0.6, 12)
  })

  test('rejects empty training data', () => {
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0]),
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: () => [],
      getWeightGradients: () => new Float64Array(),
      getOwnedParameters: () => [],
      getOwnedGradients: () => [],
      applyOwnedGradients: () => {},
      createSnapshot: () => ({ forward: () => [], forwardBatch: () => [] }),
      createRedevelopedCandidate: () => {
        throw new Error('Redevelopment is outside this validation test')
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
      accumulateBackward: () => {},
      applyGradients: () => {},
      zeroGradients: () => {},
    }
    const trainer = createAgent(executor, {
      optimizer: { kind: 'sgd', learningRate: 0.1 },
      epochs: 1,
    })

    expect(() =>
      trainer.train({
        inputs: [],
        targets: [],
        count: 0,
        loss: { kind: 'mean-squared-error' },
      })
    ).toThrow(/positive integer/)
  })
})
