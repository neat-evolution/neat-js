import type {
  OwnedGradient,
  OwnedParameterValue,
  ParameterId,
  ParameterOwnerId,
} from '@neat-evolution/core'
import { ownedParameterKey } from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'
import {
  createOptimizer,
  learningRateAt,
  type OptimizerConfig,
  type OptimizerStateV1,
  type OwnedGradientTarget,
  type RestorableOptimizerState,
  restoreOptimizer,
} from '../src/index.js'

const directOwner = { kind: 'direct-genome' } as const
const nestedOwner = { kind: 'root-cppn' } as const
const weight = {
  kind: 'link-weight',
  fromNodeKey: 0,
  toNodeKey: 1,
} as const
const bias = { kind: 'node-bias', nodeKey: 1 } as const

interface GradientValue {
  ownerId: ParameterOwnerId
  parameterId: ParameterId
  value: number
}

class FixtureTarget implements OwnedGradientTarget {
  public gradients: OwnedGradient[] = []
  public parameters: OwnedParameterValue[] = gradients(0, 0)
  public readonly applied: OwnedGradient[][] = []
  public failNextApply = false
  public parameterReads = 0

  getOwnedParameters(): OwnedParameterValue[] {
    this.parameterReads++
    return this.parameters.map((parameter) => ({ ...parameter }))
  }

  getOwnedGradients(): OwnedGradient[] {
    return this.gradients.map((gradient) => ({ ...gradient }))
  }

  applyOwnedGradients(
    gradients: readonly OwnedGradient[],
    scale: number
  ): void {
    if (this.failNextApply) {
      this.failNextApply = false
      throw new Error('fixture apply failed')
    }
    this.applied.push(
      gradients.map((gradient) => ({
        ...gradient,
        value: gradient.value * scale,
      }))
    )
    const parameterByKey = new Map(
      this.parameters.map((parameter) => [
        ownedParameterKey(parameter.ownerId, parameter.parameterId),
        parameter,
      ])
    )
    for (const gradient of gradients) {
      const key = ownedParameterKey(gradient.ownerId, gradient.parameterId)
      const parameter = parameterByKey.get(key)
      if (parameter != null) parameter.value -= scale * gradient.value
    }
  }

  zeroGradients(): void {
    this.gradients = this.gradients.map((gradient) => ({
      ...gradient,
      value: 0,
    }))
  }
}

function gradients(first: number, second: number): GradientValue[] {
  return [
    { ownerId: directOwner, parameterId: weight, value: first },
    { ownerId: nestedOwner, parameterId: bias, value: second },
  ]
}

function appliedValues(target: FixtureTarget, index: number): number[] {
  return target.applied[index]?.map(({ value }) => value) ?? []
}

describe('owned-parameter optimizer', () => {
  test('evaluates and clamps a serializable linear schedule', () => {
    const schedule = {
      kind: 'linear',
      initialValue: 1,
      finalValue: 0.2,
      totalSteps: 4,
    } as const

    expect(
      [0, 1, 2, 4, 8].map((step) => learningRateAt(schedule, step))
    ).toEqual([1, 0.8, 0.6, 0.2, 0.2])
    expect(structuredClone(schedule)).toEqual(schedule)
  })

  test('evaluates cosine decay with warmup by optimizer update step', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: {
        kind: 'cosine-decay',
        initialValue: 1,
        finalValue: 0,
        totalSteps: 2,
        warmup: { initialValue: 0.2, steps: 1 },
      },
    })
    const target = new FixtureTarget()
    const learningRates: number[] = []
    for (let step = 0; step < 4; step++) {
      target.gradients = gradients(1, 0)
      const metrics = optimizer.update(target)
      learningRates.push(metrics?.learningRate ?? Number.NaN)
    }

    expect(learningRates).toEqual([
      expect.closeTo(0.2, 14),
      1,
      expect.closeTo(0.5, 14),
      expect.closeTo(0, 14),
    ])
  })

  test('retains learning-rate-specific nonnegative validation', () => {
    expect(() =>
      createOptimizer({
        kind: 'sgd',
        learningRate: {
          kind: 'cosine-decay',
          initialValue: 1,
          finalValue: -0.1,
          totalSteps: 10,
        },
      })
    ).toThrow(/non-negative/)
  })

  test('normalizes and validates AdamW and RMSprop-specific configuration', () => {
    expect(
      createOptimizer({ kind: 'adamw', learningRate: 0.01 }).toJSON().config
    ).toMatchObject({
      kind: 'adamw',
      weightDecay: 0.004,
      weightDecayParameterRoles: ['weight'],
    })
    expect(
      createOptimizer({ kind: 'rmsprop', learningRate: 0.01 }).toJSON().config
    ).toMatchObject({ kind: 'rmsprop', rho: 0.9, epsilon: 1e-7 })
    expect(() =>
      createOptimizer({
        kind: 'adamw',
        learningRate: 0.01,
        weightDecay: -1,
      })
    ).toThrow(/weight decay/)
    expect(() =>
      createOptimizer({ kind: 'rmsprop', learningRate: 0.01, rho: 1 })
    ).toThrow(/rho/)
    expect(() =>
      createOptimizer({
        kind: 'adam',
        learningRate: 0.01,
        ownerPolicies: [
          { ownerId: directOwner, weightDecayParameterRoles: ['weight'] },
        ],
      })
    ).toThrow(/require AdamW/)
    expect(() =>
      createOptimizer({
        kind: 'adamw',
        learningRate: 0.01,
        weightDecayParameterRoles: ['kernel'],
      } as unknown as OptimizerConfig)
    ).toThrow(/unsupported role/)
  })

  test('matches pinned multi-step Adam bias-corrected updates', () => {
    const optimizer = createOptimizer({
      kind: 'adam',
      learningRate: { kind: 'constant', value: 0.001 },
      beta1: 0.9,
      beta2: 0.999,
      epsilon: 1e-8,
    })
    const target = new FixtureTarget()

    const fixture = [
      {
        input: [0.1, -0.2],
        expected: [0.0009999999000000108, -0.0009999999500000033],
      },
      {
        input: [0.2, -0.1],
        expected: [0.0009651819647874603, -0.0009321795798463402],
      },
      {
        input: [-0.1, 0.3],
        expected: [0.0004200892738654759, 0.00008197679405669017],
      },
    ]

    for (const [index, step] of fixture.entries()) {
      target.gradients = gradients(step.input[0] ?? 0, step.input[1] ?? 0)
      const metrics = optimizer.update(target)
      expect(metrics?.updateStep).toBe(index + 1)
      expect(appliedValues(target, index)).toEqual(
        step.expected.map((expected) => expect.closeTo(expected, 15))
      )
    }
  })

  test('matches pinned multi-step AdamW updates with weight-only decay', () => {
    const optimizer = createOptimizer({
      kind: 'adamw',
      learningRate: 0.1,
      beta1: 0.9,
      beta2: 0.999,
      epsilon: 1e-8,
      weightDecay: 0.05,
    })
    const target = new FixtureTarget()
    target.parameters = gradients(2, -3)
    const fixture = [
      {
        input: [0.5, -0.25],
        expected: [0.10999999800000004, -0.09999999600000016],
      },
      {
        input: [-0.5, 0.5],
        expected: [0.004186842220526353, 0.03661035177754648],
      },
      {
        input: [0, 0.25],
        expected: [0.005360629591674105, 0.05192408015278423],
      },
    ]

    for (const [index, step] of fixture.entries()) {
      target.gradients = gradients(step.input[0] ?? 0, step.input[1] ?? 0)
      const metrics = optimizer.update(target)
      expect(appliedValues(target, index)).toEqual(
        step.expected.map((expected) => expect.closeTo(expected, 15))
      )
      expect(metrics?.weightDecay).toEqual({
        coefficient: 0.05,
        decayedParameterCount: 1,
      })
    }
    expect(target.parameters.map(({ value }) => value)).toEqual([
      expect.closeTo(1.8804525301877992, 15),
      expect.closeTo(-2.9885344359303305, 15),
    ])
  })

  test('matches pinned multi-step uncentered RMSprop updates', () => {
    const optimizer = createOptimizer({
      kind: 'rmsprop',
      learningRate: 0.01,
      rho: 0.9,
      epsilon: 1e-7,
    })
    const target = new FixtureTarget()
    const fixture = [
      {
        input: [0.1, -0.2],
        expected: [0.03162119558142924, -0.0316223813243877],
      },
      {
        input: [0.2, -0.1],
        expected: [0.028571137030701424, -0.014744035355106832],
      },
      {
        input: [-0.1, 0.3],
        expected: [-0.013595567914691076, 0.026171096544096873],
      },
    ]

    for (const [index, step] of fixture.entries()) {
      target.gradients = gradients(step.input[0] ?? 0, step.input[1] ?? 0)
      const metrics = optimizer.update(target)
      expect(metrics?.optimizer).toBe('rmsprop')
      expect(appliedValues(target, index)).toEqual(
        step.expected.map((expected) => expect.closeTo(expected, 15))
      )
    }
    expect(
      optimizer.toJSON().slots.map(({ firstMoment }) => firstMoment)
    ).toEqual([0, 0])
    expect(
      optimizer.toJSON().slots.map(({ secondMoment }) => secondMoment)
    ).toEqual([
      expect.closeTo(0.005409999999999999, 15),
      expect.closeTo(0.013139999999999997, 15),
    ])
  })

  test('feeds RMSprop the globally clipped reduced gradient', () => {
    const optimizer = createOptimizer({
      kind: 'rmsprop',
      learningRate: 0.1,
      rho: 0,
      epsilon: 1,
      clipGlobalNorm: 1,
    })
    const target = new FixtureTarget()
    target.gradients = gradients(3, 4)

    const metrics = optimizer.update(target)

    expect(metrics?.clipScale).toBeCloseTo(0.2, 15)
    expect(appliedValues(target, 0)).toEqual([
      expect.closeTo((0.1 * 0.6) / Math.sqrt(1.36), 15),
      expect.closeTo((0.1 * 0.8) / Math.sqrt(1.64), 15),
    ])
    expect(
      optimizer.toJSON().slots.map(({ secondMoment }) => secondMoment)
    ).toEqual([expect.closeTo(0.36, 15), expect.closeTo(0.64, 15)])
  })

  test('keeps AdamW decay outside clipping and applies owner role overrides', () => {
    const common = {
      learningRate: 0.2,
      beta1: 0,
      beta2: 0,
      epsilon: 1,
      clipGlobalNorm: 1,
    }
    const adam = createOptimizer({
      ...common,
      kind: 'adam',
      ownerPolicies: [{ ownerId: directOwner, learningRateScale: 0.25 }],
    })
    const adamw = createOptimizer({
      ...common,
      kind: 'adamw',
      weightDecay: 0.5,
      ownerPolicies: [
        { ownerId: directOwner, learningRateScale: 0.25 },
        { ownerId: nestedOwner, weightDecayParameterRoles: ['bias'] },
      ],
    })
    const adamTarget = new FixtureTarget()
    const adamwTarget = new FixtureTarget()
    adamTarget.parameters = gradients(2, -3)
    adamwTarget.parameters = gradients(2, -3)
    adamTarget.gradients = gradients(30, 40)
    adamwTarget.gradients = gradients(30, 40)

    const adamMetrics = adam.update(adamTarget)
    const adamwMetrics = adamw.update(adamwTarget)
    const adamApplied = appliedValues(adamTarget, 0)
    const adamwApplied = appliedValues(adamwTarget, 0)

    expect(adamMetrics?.clipScale).toBeCloseTo(0.02, 15)
    expect(adamwMetrics?.clipScale).toBe(adamMetrics?.clipScale)
    expect((adamwApplied[0] ?? 0) - (adamApplied[0] ?? 0)).toBeCloseTo(
      0.2 * 0.25 * 0.5 * 2,
      15
    )
    expect((adamwApplied[1] ?? 0) - (adamApplied[1] ?? 0)).toBeCloseTo(
      0.2 * 0.5 * -3,
      15
    )
    expect(adamwMetrics?.weightDecay?.decayedParameterCount).toBe(2)
  })

  test('applies AdamW decay once at a tail flush and never to frozen owners', () => {
    const optimizer = createOptimizer({
      kind: 'adamw',
      learningRate: 0.1,
      weightDecay: 0.5,
      accumulationSteps: 3,
      ownerPolicies: [{ ownerId: nestedOwner, frozen: true }],
    })
    const target = new FixtureTarget()
    target.parameters = gradients(2, -3)
    target.gradients = []

    expect(optimizer.update(target)).toBeNull()
    expect(target.applied).toHaveLength(0)
    const metrics = optimizer.flush(target)

    expect(appliedValues(target, 0)).toEqual([expect.closeTo(0.1, 15)])
    expect(metrics?.weightDecay?.decayedParameterCount).toBe(1)
  })

  test('reduces weighted means, clips globally, and flushes a partial accumulation', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: { kind: 'constant', value: 0.1 },
      reduction: 'mean',
      accumulationSteps: 3,
      clipGlobalNorm: 2,
    })
    const target = new FixtureTarget()

    target.gradients = gradients(2, 4)
    expect(optimizer.update(target, { weight: 1 })).toBeNull()
    target.gradients = gradients(4, 0)
    expect(optimizer.update(target, { weight: 3 })).toBeNull()

    const metrics = optimizer.flush(target)
    const norm = Math.sqrt(3.5 ** 2 + 1 ** 2)
    const scale = 2 / norm
    expect(appliedValues(target, 0)).toEqual([
      expect.closeTo(0.1 * 3.5 * scale, 15),
      expect.closeTo(0.1 * scale, 15),
    ])
    expect(metrics).toMatchObject({
      version: 2,
      optimizer: 'sgd',
      updateStep: 1,
      accumulationCount: 2,
      contributionWeight: 4,
      parameterCount: 2,
      updatedParameterCount: 2,
      gradientNorm: expect.closeTo(norm, 15),
      clippedGradientNorm: expect.closeTo(2, 15),
      clipScale: expect.closeTo(scale, 15),
      learningRate: 0.1,
    })
  })

  test('clips finite saturated gradients without overflowing weighted reduction', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: 0.1,
      reduction: 'mean',
      clipGlobalNorm: 10,
    })
    const target = new FixtureTarget()
    target.gradients = gradients(Number.MAX_VALUE, Number.MAX_VALUE)

    const metrics = optimizer.update(target, { weight: 120 })

    expect(metrics?.gradientNorm).toBe(Number.MAX_VALUE)
    expect(metrics?.clippedGradientNorm).toBe(10)
    expect(metrics?.clipScale).toBeGreaterThan(0)
    expect(
      target.applied[0]?.every(({ value }) => Number.isFinite(value))
    ).toBe(true)
  })

  test('applies exact frozen-owner and learning-rate policies before mutation', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: { kind: 'constant', value: 0.2 },
      ownerPolicies: [
        { ownerId: nestedOwner, frozen: true },
        { ownerId: directOwner, learningRateScale: 0.25 },
      ],
    })
    const target = new FixtureTarget()
    target.gradients = gradients(8, 100)

    const metrics = optimizer.update(target)

    expect(appliedValues(target, 0)).toEqual([expect.closeTo(0.4, 15)])
    expect(metrics).toMatchObject({
      parameterCount: 2,
      updatedParameterCount: 1,
      gradientNorm: 8,
    })
  })

  test('sums omitted sparse contributions without changing parameter identity', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: 0.1,
      reduction: 'sum',
      accumulationSteps: 2,
    })
    const target = new FixtureTarget()
    target.gradients = [gradients(0, 2)[1] as OwnedGradient]
    expect(optimizer.update(target)).toBeNull()
    target.gradients = [gradients(3, 0)[0] as OwnedGradient]

    const metrics = optimizer.update(target)

    expect(appliedValues(target, 0)).toEqual([
      expect.closeTo(0.3, 15),
      expect.closeTo(0.2, 15),
    ])
    expect(metrics?.gradientNorm).toBeCloseTo(Math.sqrt(13), 15)
  })

  test('treats an empty Adam contribution as dense zero and decays moments', () => {
    const config = {
      kind: 'adam',
      learningRate: 0.01,
      beta1: 0.9,
      beta2: 0.999,
      epsilon: 1e-8,
    } as const
    const sparseOptimizer = createOptimizer(config)
    const denseOptimizer = createOptimizer(config)
    const sparseTarget = new FixtureTarget()
    const denseTarget = new FixtureTarget()

    sparseTarget.gradients = gradients(1, -2)
    denseTarget.gradients = gradients(1, -2)
    sparseOptimizer.update(sparseTarget)
    denseOptimizer.update(denseTarget)

    sparseTarget.gradients = []
    denseTarget.gradients = gradients(0, 0)
    sparseOptimizer.update(sparseTarget)
    denseOptimizer.update(denseTarget)

    expect(sparseOptimizer.toJSON()).toEqual(denseOptimizer.toJSON())
    expect(sparseTarget.applied[1]).toEqual(denseTarget.applied[1])
    expect(sparseOptimizer.toJSON().slots[0]?.firstMoment).not.toBe(0)
  })

  test('treats sparse RMSprop contributions as dense zero', () => {
    const config = {
      kind: 'rmsprop',
      learningRate: 0.01,
      rho: 0.9,
      epsilon: 1e-7,
    } as const
    const sparseOptimizer = createOptimizer(config)
    const denseOptimizer = createOptimizer(config)
    const sparseTarget = new FixtureTarget()
    const denseTarget = new FixtureTarget()

    sparseTarget.gradients = gradients(1, -2)
    denseTarget.gradients = gradients(1, -2)
    sparseOptimizer.update(sparseTarget)
    denseOptimizer.update(denseTarget)
    sparseTarget.gradients = []
    denseTarget.gradients = gradients(0, 0)
    sparseOptimizer.update(sparseTarget)
    denseOptimizer.update(denseTarget)

    expect(sparseOptimizer.toJSON()).toEqual(denseOptimizer.toJSON())
    expect(sparseTarget.applied).toEqual(denseTarget.applied)
    expect(sparseOptimizer.toJSON().slots[0]?.secondMoment).toBeCloseTo(0.09)
  })

  test('serializes an in-flight accumulation and resumes exactly', () => {
    const config = {
      kind: 'adam',
      learningRate: {
        kind: 'linear',
        initialValue: 0.01,
        finalValue: 0.001,
        totalSteps: 4,
      },
      accumulationSteps: 2,
    } as const
    const uninterrupted = createOptimizer(config)
    const resumedSource = createOptimizer(config)
    const uninterruptedTarget = new FixtureTarget()
    const resumedTarget = new FixtureTarget()

    uninterruptedTarget.gradients = gradients(1, 2)
    resumedTarget.gradients = gradients(1, 2)
    expect(uninterrupted.update(uninterruptedTarget)).toBeNull()
    expect(resumedSource.update(resumedTarget)).toBeNull()

    const serialized = structuredClone(resumedSource.toJSON())
    const resumed = restoreOptimizer(serialized)

    uninterruptedTarget.gradients = gradients(3, 4)
    resumedTarget.gradients = gradients(3, 4)
    expect(uninterrupted.update(uninterruptedTarget)).toEqual(
      resumed.update(resumedTarget)
    )
    expect(uninterrupted.toJSON()).toEqual(resumed.toJSON())
    expect(uninterruptedTarget.applied).toEqual(resumedTarget.applied)
  })

  test.each<OptimizerConfig>([
    {
      kind: 'adamw',
      learningRate: 0.01,
      weightDecay: 0.02,
      accumulationSteps: 2,
    },
    {
      kind: 'rmsprop',
      learningRate: 0.01,
      rho: 0.8,
      accumulationSteps: 2,
    },
  ])('restores $kind accumulation and continuation exactly', (config) => {
    const uninterrupted = createOptimizer(config)
    const resumedSource = createOptimizer(config)
    const uninterruptedTarget = new FixtureTarget()
    const resumedTarget = new FixtureTarget()
    uninterruptedTarget.parameters = gradients(2, -3)
    resumedTarget.parameters = gradients(2, -3)
    uninterruptedTarget.gradients = gradients(1, 2)
    resumedTarget.gradients = gradients(1, 2)
    expect(uninterrupted.update(uninterruptedTarget)).toBeNull()
    expect(resumedSource.update(resumedTarget)).toBeNull()

    const resumed = restoreOptimizer(structuredClone(resumedSource.toJSON()))
    uninterruptedTarget.gradients = gradients(3, 4)
    resumedTarget.gradients = gradients(3, 4)

    expect(uninterrupted.update(uninterruptedTarget)).toEqual(
      resumed.update(resumedTarget)
    )
    expect(uninterrupted.toJSON()).toEqual(resumed.toJSON())
    expect(uninterruptedTarget.applied).toEqual(resumedTarget.applied)
    expect(uninterruptedTarget.parameters).toEqual(resumedTarget.parameters)
  })

  test('migrates version-1 Adam state and its legacy slot ages to version 2', () => {
    const source = createOptimizer({ kind: 'adam', learningRate: 0.01 })
    const target = new FixtureTarget()
    target.gradients = gradients(1, 2)
    source.update(target)
    const current = source.toJSON()
    if (current.config.kind !== 'adam') {
      throw new Error('Expected normalized Adam state')
    }
    const legacy: OptimizerStateV1 = {
      ...current,
      version: 1,
      config: current.config,
      slots: current.slots.map(({ updateStep: _updateStep, ...slot }) => slot),
    }

    const migrated = restoreOptimizer(legacy).toJSON()

    expect(migrated.version).toBe(2)
    expect(migrated.slots.map(({ updateStep }) => updateStep)).toEqual([1, 1])
  })

  test('rejects incompatible optimizer-specific state and unknown versions', () => {
    const rmsprop = createOptimizer({
      kind: 'rmsprop',
      learningRate: 0.01,
    })
    const target = new FixtureTarget()
    target.gradients = gradients(1, 2)
    rmsprop.update(target)
    const invalidRMSprop = rmsprop.toJSON()
    const firstSlot = invalidRMSprop.slots[0]
    if (firstSlot == null) throw new Error('Expected RMSprop slot')
    firstSlot.firstMoment = 1
    expect(() => restoreOptimizer(invalidRMSprop)).toThrow(/first moments/)

    const invalidVersion = {
      ...rmsprop.toJSON(),
      version: 99,
    } as unknown as RestorableOptimizerState
    expect(() => restoreOptimizer(invalidVersion)).toThrow(/version/)
  })

  test('uses parameter-local Adam age for inherited and newly added slots', () => {
    const source = createOptimizer({
      kind: 'adam',
      learningRate: 0.01,
      beta1: 0.9,
      beta2: 0.999,
      epsilon: 1e-8,
    })
    const sourceTarget = new FixtureTarget()
    sourceTarget.gradients = gradients(1, 1)
    source.update(sourceTarget)
    sourceTarget.gradients = gradients(1, 1)
    source.update(sourceTarget)

    const inherited = source.toJSON()
    const retained = inherited.slots[0]
    if (retained == null) {
      throw new Error('Expected retained Adam slot')
    }
    inherited.slots = [
      retained,
      {
        ownerId: nestedOwner,
        parameterId: bias,
        updateStep: 0,
        accumulatedGradient: 0,
        firstMoment: 0,
        secondMoment: 0,
      },
    ]
    const resumed = restoreOptimizer(inherited)
    const resumedTarget = new FixtureTarget()
    resumedTarget.gradients = gradients(1, 1)

    resumed.update(resumedTarget)

    const state = resumed.toJSON()
    expect(state.updateStep).toBe(3)
    expect(state.slots.map((slot) => slot.updateStep)).toEqual([3, 1])
    expect(appliedValues(resumedTarget, 0)).toEqual([
      expect.closeTo(0.0099999999, 15),
      expect.closeTo(0.0099999999, 15),
    ])
  })

  test('makes zero-decay AdamW numerically identical to Adam', () => {
    const common = {
      learningRate: 0.01,
      beta1: 0.8,
      beta2: 0.95,
      epsilon: 1e-8,
    }
    const adam = createOptimizer({ ...common, kind: 'adam' })
    const adamw = createOptimizer({
      ...common,
      kind: 'adamw',
      weightDecay: 0,
    })
    const adamTarget = new FixtureTarget()
    const adamwTarget = new FixtureTarget()
    for (const [first, second] of [
      [1, 2],
      [-3, 0.5],
      [0, -1],
    ]) {
      adamTarget.gradients = gradients(first ?? 0, second ?? 0)
      adamwTarget.gradients = gradients(first ?? 0, second ?? 0)
      adam.update(adamTarget)
      adamw.update(adamwTarget)
    }

    expect(adamwTarget.applied).toEqual(adamTarget.applied)
    expect(adamw.toJSON().slots).toEqual(adam.toJSON().slots)
    expect(adamw.toJSON().updateStep).toBe(adam.toJSON().updateStep)
  })

  test('does not advance optimizer state when parameter application rolls back', () => {
    const optimizer = createOptimizer({
      kind: 'adam',
      learningRate: { kind: 'constant', value: 0.01 },
    })
    const target = new FixtureTarget()
    target.gradients = gradients(1, 2)
    target.failNextApply = true
    const before = optimizer.toJSON()

    expect(() => optimizer.update(target)).toThrow('fixture apply failed')
    expect(optimizer.toJSON()).toEqual(before)
    expect(target.gradients).toEqual(gradients(1, 2))
  })

  test.each<OptimizerConfig>([
    { kind: 'adamw', learningRate: 0.01, weightDecay: 0.1 },
    { kind: 'rmsprop', learningRate: 0.01 },
  ])('rolls back $kind state when parameter application fails', (config) => {
    const optimizer = createOptimizer(config)
    const target = new FixtureTarget()
    target.parameters = gradients(2, -3)
    target.gradients = gradients(1, 2)
    target.failNextApply = true
    const before = optimizer.toJSON()

    expect(() => optimizer.update(target)).toThrow('fixture apply failed')
    expect(optimizer.toJSON()).toEqual(before)
    expect(target.parameters).toEqual(gradients(2, -3))
    expect(target.gradients).toEqual(gradients(1, 2))
  })

  test('reads live values only for AdamW and rejects a changed manifest', () => {
    const adamw = createOptimizer({
      kind: 'adamw',
      learningRate: 0.01,
      weightDecay: 0.1,
    })
    const target = new FixtureTarget()
    target.parameters = gradients(2, -3)
    target.gradients = gradients(1, 2)
    adamw.update(target)
    expect(target.parameterReads).toBe(1)

    target.parameters = [gradients(2, -3)[0] as OwnedParameterValue]
    target.gradients = [gradients(1, 2)[0] as OwnedGradient]
    expect(() => adamw.update(target)).toThrow(/manifest changed/)
    expect(target.parameterReads).toBe(2)
  })

  test('caches the topology-epoch manifest and rejects non-finite gradients', () => {
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: { kind: 'constant', value: 0.1 },
    })
    const target = new FixtureTarget()
    target.gradients = gradients(1, 2)
    optimizer.update(target)

    target.parameters = [gradients(3, 4)[0] as OwnedParameterValue]
    target.gradients = [gradients(3, 4)[0] as OwnedGradient]
    const sparseUpdate = optimizer.update(target)
    expect(sparseUpdate?.parameterCount).toBe(2)
    expect(sparseUpdate?.updatedParameterCount).toBe(1)
    expect(target.parameterReads).toBe(1)

    target.parameters = gradients(0, 0)
    target.gradients = gradients(Number.NaN, 1)
    expect(() => optimizer.update(target)).toThrow(/finite/i)
  })

  test('rejects a gradient identity outside the manifest without changing state', () => {
    const optimizer = createOptimizer({ kind: 'sgd', learningRate: 0.1 })
    const target = new FixtureTarget()
    target.gradients = gradients(1, 2)
    optimizer.update(target)
    const before = optimizer.toJSON()
    target.gradients = [
      {
        ownerId: directOwner,
        parameterId: { kind: 'node-bias', nodeKey: 99 },
        value: 3,
      },
    ]

    expect(() => optimizer.update(target)).toThrow(/not declared/i)
    expect(optimizer.toJSON()).toEqual(before)
  })

  test('handles an indirect-sized parameter set without argument overflow', () => {
    const parameterCount = 20_000
    const optimizer = createOptimizer({
      kind: 'sgd',
      learningRate: 0.01,
      clipGlobalNorm: 10,
    })
    const target = new FixtureTarget()
    target.gradients = Array.from({ length: parameterCount }, (_, index) => ({
      ownerId: {
        kind: 'ephemeral-model' as const,
        id: `nested:${index}`,
      },
      parameterId: { kind: 'owner-scalar' as const, name: 'weight' },
      value: index % 2 === 0 ? 1 : -1,
    }))
    target.parameters = target.gradients.map((gradient) => ({ ...gradient }))

    const metrics = optimizer.update(target)

    expect(metrics).toMatchObject({
      parameterCount,
      updatedParameterCount: parameterCount,
      gradientNorm: expect.closeTo(Math.sqrt(parameterCount), 10),
      clippedGradientNorm: expect.closeTo(10, 10),
    })
  })
})
