import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import {
  ActivationId,
  createExecutor,
  fromActivationId,
  getPackedPhenotypeTransferables,
  PACKED_ACTION_ACTIVATION,
  PACKED_ACTION_LINK,
  PACKED_PHENOTYPE_VERSION,
  packPhenotype,
  toActivationId,
} from '../src/index.ts'

describe('PackedPhenotype v1', () => {
  test('freezes ActivationId 0..23 in exact Activation order', () => {
    const expected: Array<[Activation, ActivationId]> = [
      [Activation.None, ActivationId.None],
      [Activation.Linear, ActivationId.Linear],
      [Activation.Step, ActivationId.Step],
      [Activation.ReLU, ActivationId.ReLU],
      [Activation.LeakyReLU, ActivationId.LeakyReLU],
      [Activation.ELU, ActivationId.ELU],
      [Activation.Sigmoid, ActivationId.Sigmoid],
      [Activation.Swish, ActivationId.Swish],
      [Activation.HardSigmoid, ActivationId.HardSigmoid],
      [Activation.Tanh, ActivationId.Tanh],
      [Activation.HardTanh, ActivationId.HardTanh],
      [Activation.Softmax, ActivationId.Softmax],
      [Activation.Gaussian, ActivationId.Gaussian],
      [Activation.OffsetGaussian, ActivationId.OffsetGaussian],
      [Activation.GELU, ActivationId.GELU],
      [Activation.Sine, ActivationId.Sine],
      [Activation.Cos, ActivationId.Cos],
      [Activation.Square, ActivationId.Square],
      [Activation.Abs, ActivationId.Abs],
      [Activation.Softsign, ActivationId.Softsign],
      [Activation.Exp, ActivationId.Exp],
      [Activation.ClippedExp, ActivationId.ClippedExp],
      [Activation.Softplus, ActivationId.Softplus],
      [Activation.Mish, ActivationId.Mish],
    ]

    expect(expected.length).toBe(24)
    for (let i = 0; i < expected.length; i++) {
      const pair = expected[i]
      expect(pair).toBeDefined()
      if (pair === undefined) continue
      const [activation, id] = pair
      expect(id).toBe(i)
      expect(toActivationId(activation)).toBe(id)
      expect(fromActivationId(id)).toBe(activation)
    }
    expect(ActivationId.Exp).toBe(20)
    expect(ActivationId.ClippedExp).toBe(21)
  })

  test('packs phenotype actions and attaches packedPhenotype to StaticExecutor', () => {
    const phenotype: Phenotype = {
      length: 4,
      inputs: [0, 1],
      outputs: [2, 3],
      actions: [
        [PhenotypeActionType.Link, 0, 2, 0.5],
        [PhenotypeActionType.Link, 1, 3, -0.25],
        [PhenotypeActionType.Activation, 2, 0.1, Activation.Softmax],
        [PhenotypeActionType.Activation, 3, -0.2, Activation.Softmax],
      ],
    }

    const packed = packPhenotype(phenotype)
    expect(packed.version).toBe(PACKED_PHENOTYPE_VERSION)
    expect(packed.nodeCount).toBe(4)
    expect(Array.from(packed.inputs)).toEqual([0, 1])
    expect(Array.from(packed.outputs)).toEqual([2, 3])
    expect(Array.from(packed.actionTypes)).toEqual([
      PACKED_ACTION_LINK,
      PACKED_ACTION_LINK,
      PACKED_ACTION_ACTIVATION,
      PACKED_ACTION_ACTIVATION,
    ])
    expect(Array.from(packed.actionNodeOrFrom)).toEqual([0, 1, 2, 3])
    expect(Array.from(packed.actionToOrActivation)).toEqual([
      2,
      3,
      ActivationId.Softmax,
      ActivationId.Softmax,
    ])
    expect(Array.from(packed.actionValue)).toEqual([0.5, -0.25, 0.1, -0.2])
    expect(packed.outputActivation).toBe(ActivationId.Softmax)

    const executor = createExecutor(phenotype)
    expect(executor.packedPhenotype).toBeDefined()
    expect(executor.packedPhenotype?.version).toBe(1)
    expect(executor.packedPhenotype?.outputActivation).toBe(
      ActivationId.Softmax
    )

    const out = executor.forward([1, 2])
    expect((out[0] ?? 0) + (out[1] ?? 0)).toBeCloseTo(1, 10)
  })

  test('sets outputActivation to -1 when no output node has an activation', () => {
    const phenotype: Phenotype = {
      length: 2,
      inputs: [0],
      outputs: [1],
      actions: [[PhenotypeActionType.Link, 0, 1, 1.5]],
    }

    const packed = packPhenotype(phenotype)
    expect(packed.outputActivation).toBe(-1)
  })

  test('forwardBatchFlat matches forward() and getPackedPhenotypeTransferables returns all backing buffers', () => {
    const phenotype: Phenotype = {
      length: 4,
      inputs: [0, 1],
      outputs: [2, 3],
      actions: [
        [PhenotypeActionType.Link, 0, 2, 0.5],
        [PhenotypeActionType.Link, 1, 3, -0.25],
        [PhenotypeActionType.Activation, 2, 0.1, Activation.Softmax],
        [PhenotypeActionType.Activation, 3, -0.2, Activation.Softmax],
      ],
    }

    const executor = createExecutor(phenotype)
    const inputsFlat = new Float64Array([1, 2, -0.5, 0.75, 0, 0])
    const flatOut = executor.forwardBatchFlat?.(inputsFlat, 3)
    expect(flatOut).toBeDefined()
    if (flatOut === undefined) return

    for (let s = 0; s < 3; s++) {
      const single = executor.forward([
        inputsFlat[s * 2] ?? 0,
        inputsFlat[s * 2 + 1] ?? 0,
      ])
      expect(flatOut[s * 2]).toBeCloseTo(single[0] ?? 0, 12)
      expect(flatOut[s * 2 + 1]).toBeCloseTo(single[1] ?? 0, 12)
    }

    expect(executor.packedPhenotype).toBeDefined()
    if (executor.packedPhenotype === undefined) return
    const transferables = getPackedPhenotypeTransferables(
      executor.packedPhenotype
    )
    expect(transferables.length).toBe(6)
    expect(transferables.every((buf) => buf instanceof ArrayBuffer)).toBe(true)
  })

  test('packs recurrentLinks and includes their buffers in transferables', () => {
    const phenotype: Phenotype = {
      length: 3,
      inputs: [0],
      outputs: [2],
      actions: [
        [PhenotypeActionType.Link, 0, 1, 1.0],
        [PhenotypeActionType.Activation, 1, 0, Activation.Tanh],
        [PhenotypeActionType.Link, 1, 2, 1.0],
        [PhenotypeActionType.Activation, 2, 0, Activation.Linear],
      ],
      recurrentLinks: [
        [1, 1, 0.5],
        [2, 1, -0.25],
      ],
    }

    const packed = packPhenotype(phenotype)
    expect(Array.from(packed.recurrentFrom ?? [])).toEqual([1, 2])
    expect(Array.from(packed.recurrentTo ?? [])).toEqual([1, 1])
    expect(Array.from(packed.recurrentWeights ?? [])).toEqual([0.5, -0.25])

    const transferables = getPackedPhenotypeTransferables(packed)
    expect(transferables.length).toBe(9)
    expect(transferables.every((buf) => buf instanceof ArrayBuffer)).toBe(true)
  })
})
