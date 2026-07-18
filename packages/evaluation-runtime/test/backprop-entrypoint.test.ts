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
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0]),
      forwardBatch: () => [],
      backward: () => {},
      getParameterActions: (): PhenotypeAction[] => [],
      getWeightGradients: () => new Float64Array([accumulatedGradient]),
      getOwnedParameters: () => [{ ownerId, parameterId, value: 0 }],
      getOwnedGradients: (): OwnedGradient[] => [
        { ownerId, parameterId, value: accumulatedGradient },
      ],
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
      },
      {
        rng: createRNG('backprop-optimizer'),
        stats: {
          wants: () => true,
          record,
          toJSON: () => ({ wantedMetrics: ['learner-update'] }),
        },
        recordTelemetry: telemetry,
      }
    )

    trainer.train({
      inputs: [new Float64Array([1]), new Float64Array([2])],
      targets: [new Float64Array([1]), new Float64Array([3])],
      count: 2,
    })

    expect(applied).toEqual([expect.closeTo(-0.0999999995, 10)])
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
  })
})
