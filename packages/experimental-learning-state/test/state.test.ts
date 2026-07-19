import type {
  OwnedGradient,
  OwnedParameterValue,
  ParameterId,
} from '@neat-evolution/core'
import {
  createOptimizer,
  type OptimizerState,
  type OwnedGradientTarget,
  restoreOptimizer,
} from '@neat-evolution/optimizer'
import {
  createRunningMeanVariance,
  PPO_LEARNER_STATE_VERSION,
  type PPOLearnerState,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  captureExperimentalPPOState,
  createInheritedPPOLearnerState,
  crossoverExperimentalPPOStates,
  reconcileExperimentalPPOState,
} from '../src/state.js'
import type {
  ExperimentalPPOState,
  ExperimentalPPOStatePolicy,
} from '../src/types.js'

const owner = { kind: 'direct-genome' } as const
const firstParameter = {
  kind: 'link-weight',
  fromNodeKey: 0,
  toNodeKey: 1,
} as const
const secondParameter = { kind: 'node-bias', nodeKey: 1 } as const
const policy: ExperimentalPPOStatePolicy = {
  arm: 'adam-and-normalization',
  taskInterfaceSignature: 'fixture/task-v1',
}

class Target implements OwnedGradientTarget {
  public parameters: OwnedParameterValue[]
  public gradients: OwnedGradient[] = []
  public applied: OwnedGradient[][] = []

  constructor(parameters: OwnedParameterValue[]) {
    this.parameters = parameters
  }

  getOwnedParameters(): OwnedParameterValue[] {
    return structuredClone(this.parameters)
  }

  getOwnedGradients(): OwnedGradient[] {
    return structuredClone(this.gradients)
  }

  applyOwnedGradients(gradients: readonly OwnedGradient[]): void {
    this.applied.push(structuredClone([...gradients]))
  }

  zeroGradients(): void {
    this.gradients = []
  }
}

describe('experimental PPO state', () => {
  test('continues clean Adam history exactly across a finalized boundary', () => {
    const parameters = parameterValues(firstParameter, secondParameter)
    const target = new Target(parameters)
    const source = createOptimizer({
      kind: 'adam',
      learningRate: 0.01,
      beta1: 0.9,
      beta2: 0.999,
      epsilon: 1e-8,
    })
    target.gradients = gradients(1, -2)
    source.update(target)

    const moments = createRunningMeanVariance(2)
    moments.update(new Float64Array([2, 4]))
    const finalized = learnerState(source.toJSON(), true)
    finalized.observationMoments = moments.toJSON()
    const inherited = captureExperimentalPPOState(finalized, policy)
    const initial = createInheritedPPOLearnerState(
      learnerState(
        createOptimizer({ kind: 'adam', learningRate: 0.01 }).toJSON(),
        false
      ),
      inherited,
      policy
    )
    if (initial == null) throw new Error('Expected inherited learner state')

    const uninterruptedTarget = new Target(parameters)
    const resumedTarget = new Target(parameters)
    uninterruptedTarget.gradients = gradients(3, 1)
    resumedTarget.gradients = gradients(3, 1)
    const resumed = restoreOptimizer(initial.optimizer)
    source.update(uninterruptedTarget)
    resumed.update(resumedTarget)

    expect(resumed.toJSON()).toEqual(source.toJSON())
    expect(resumedTarget.applied).toEqual(uninterruptedTarget.applied)
    expect(initial.observationMoments).toEqual(moments.toJSON())
    expect(initial.collector.batchTransitions).toEqual([])
  })

  test('rejects finalized state containing pending optimizer work', () => {
    const optimizer = createOptimizer({
      kind: 'adam',
      learningRate: 0.01,
      accumulationSteps: 2,
    })
    const target = new Target(parameterValues(firstParameter, secondParameter))
    target.gradients = gradients(1, 2)
    optimizer.update(target)

    expect(() =>
      captureExperimentalPPOState(
        learnerState(optimizer.toJSON(), true),
        policy
      )
    ).toThrow(/pending accumulation/i)
  })

  test('retains the frozen observation transform without restoring reset learning state', () => {
    const moments = createRunningMeanVariance(2)
    moments.update(new Float64Array([2, 4]))
    const finalized = learnerState(
      createOptimizer({ kind: 'adam', learningRate: 0.01 }).toJSON(),
      true
    )
    finalized.observationMoments = moments.toJSON()
    const resetPolicy: ExperimentalPPOStatePolicy = {
      arm: 'reset',
      taskInterfaceSignature: policy.taskInterfaceSignature,
    }

    const captured = captureExperimentalPPOState(finalized, resetPolicy)
    const restored = createInheritedPPOLearnerState(
      learnerState(
        createOptimizer({ kind: 'adam', learningRate: 0.01 }).toJSON(),
        false
      ),
      captured,
      resetPolicy
    )

    expect(captured?.observationMoments).toEqual(moments.toJSON())
    expect(captured?.optimizer).toBeUndefined()
    expect(captured?.rewardReturnMoments).toBeUndefined()
    expect(restored).toBeUndefined()
  })

  test('reconciles retained, added, and removed slots with local age', () => {
    const source = experimentalState(
      optimizerState([
        slot(firstParameter, 4, 0.2, 0.3),
        slot(secondParameter, 4, 0.4, 0.5),
      ])
    )
    const added = { kind: 'node-bias', nodeKey: 2 } as const

    const reconciled = reconcileExperimentalPPOState(
      source,
      parameterValues(firstParameter, added),
      { optimizerMutation: 'retain' }
    )

    expect(reconciled?.optimizer?.slots).toEqual([
      expect.objectContaining({
        parameterId: firstParameter,
        updateStep: 4,
        firstMoment: 0.2,
        secondMoment: 0.3,
      }),
      expect.objectContaining({
        parameterId: added,
        updateStep: 0,
        firstMoment: 0,
        secondMoment: 0,
      }),
    ])
  })

  test('crosses complete Adam tuples independently of parameter values', () => {
    const left = experimentalState(
      optimizerState([
        slot(firstParameter, 3, 0.1, 0.2),
        slot(secondParameter, 3, 0.3, 0.4),
      ])
    )
    const right = experimentalState(
      optimizerState([
        slot(firstParameter, 7, 0.5, 0.6),
        slot(secondParameter, 7, 0.7, 0.8),
      ])
    )

    const child = crossoverExperimentalPPOStates(
      left,
      right,
      parameterValues(firstParameter, secondParameter),
      { optimizerMutation: 'retain' },
      createRNG('independent-adam-tuples')
    )

    for (const childSlot of child?.optimizer?.slots ?? []) {
      const tuple = [
        childSlot.updateStep,
        childSlot.firstMoment,
        childSlot.secondMoment,
      ]
      const isLeft =
        (childSlot.parameterId as { kind: string }).kind === 'link-weight'
          ? JSON.stringify(tuple) === JSON.stringify([3, 0.1, 0.2])
          : JSON.stringify(tuple) === JSON.stringify([3, 0.3, 0.4])
      const isRight =
        (childSlot.parameterId as { kind: string }).kind === 'link-weight'
          ? JSON.stringify(tuple) === JSON.stringify([7, 0.5, 0.6])
          : JSON.stringify(tuple) === JSON.stringify([7, 0.7, 0.8])
      expect(isLeft || isRight).toBe(true)
    }
  })
})

function learnerState(
  optimizer: OptimizerState,
  finalized: boolean
): PPOLearnerState {
  return {
    version: PPO_LEARNER_STATE_VERSION,
    configSignature: 'fixture/ppo-v1',
    optimizer,
    collector: {
      version: 1,
      config: {
        rolloutLength: 4,
        batchTransitions: 8,
        minRolloutLength: 1,
      },
      currentEpisodeIndex: 0,
      currentEpisodeTransitions: [],
      batchTransitions: [],
      batchEpisodeIndices: [],
    },
    randomDrawCount: 0,
    episodeActive: false,
    finalized,
    discountedRewardReturn: 0,
    targetKLEarlyStopCount: 0,
  }
}

function experimentalState(optimizer: OptimizerState): ExperimentalPPOState {
  return {
    version: 1,
    ppoConfigSignature: 'fixture/ppo-v1',
    taskInterfaceSignature: 'fixture/task-v1',
    optimizer,
  }
}

function optimizerState(slots: OptimizerState['slots']): OptimizerState {
  const base = createOptimizer({ kind: 'adam', learningRate: 0.01 }).toJSON()
  return {
    ...base,
    updateStep: Math.max(0, ...slots.map((entry) => entry.updateStep ?? 0)),
    parameterSetInitialized: true,
    slots,
  }
}

function slot(
  parameterId: ParameterId,
  updateStep: number,
  firstMoment: number,
  secondMoment: number
): OptimizerState['slots'][number] {
  return {
    ownerId: owner,
    parameterId,
    updateStep,
    accumulatedGradient: 0,
    firstMoment,
    secondMoment,
  }
}

function parameterValues(
  first: ParameterId,
  second: ParameterId
): OwnedParameterValue[] {
  return [
    { ownerId: owner, parameterId: first, value: 0 },
    { ownerId: owner, parameterId: second, value: 0 },
  ]
}

function gradients(first: number, second: number): OwnedGradient[] {
  return [
    { ownerId: owner, parameterId: firstParameter, value: first },
    { ownerId: owner, parameterId: secondParameter, value: second },
  ]
}
