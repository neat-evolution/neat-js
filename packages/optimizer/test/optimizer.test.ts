import type {
  OwnedGradient,
  OwnedParameterValue,
  ParameterId,
  ParameterOwnerId,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'
import {
  createOptimizer,
  learningRateAt,
  type OwnedGradientTarget,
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
      version: 1,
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
