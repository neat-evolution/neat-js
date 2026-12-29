import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'

export const PACKED_PHENOTYPE_VERSION = 1 as const
export const PACKED_ACTION_LINK = 0 as const
export const PACKED_ACTION_ACTIVATION = 1 as const

/**
 * Frozen numeric activation IDs (0..23) matching `@neat-evolution/core`'s
 * `Activation` enum order. Safe to pass across JS/WASM/native FFI boundaries.
 */
export const ActivationId = {
  None: 0,
  Linear: 1,
  Step: 2,
  ReLU: 3,
  LeakyReLU: 4,
  ELU: 5,
  Sigmoid: 6,
  Swish: 7,
  HardSigmoid: 8,
  Tanh: 9,
  HardTanh: 10,
  Softmax: 11,
  Gaussian: 12,
  OffsetGaussian: 13,
  GELU: 14,
  Sine: 15,
  Cos: 16,
  Square: 17,
  Abs: 18,
  Softsign: 19,
  Exp: 20,
  ClippedExp: 21,
  Softplus: 22,
  Mish: 23,
} as const

export type ActivationId = (typeof ActivationId)[keyof typeof ActivationId]

const ACTIVATION_TO_ID: Record<Activation, ActivationId> = {
  [Activation.None]: ActivationId.None,
  [Activation.Linear]: ActivationId.Linear,
  [Activation.Step]: ActivationId.Step,
  [Activation.ReLU]: ActivationId.ReLU,
  [Activation.LeakyReLU]: ActivationId.LeakyReLU,
  [Activation.ELU]: ActivationId.ELU,
  [Activation.Sigmoid]: ActivationId.Sigmoid,
  [Activation.Swish]: ActivationId.Swish,
  [Activation.HardSigmoid]: ActivationId.HardSigmoid,
  [Activation.Tanh]: ActivationId.Tanh,
  [Activation.HardTanh]: ActivationId.HardTanh,
  [Activation.Softmax]: ActivationId.Softmax,
  [Activation.Gaussian]: ActivationId.Gaussian,
  [Activation.OffsetGaussian]: ActivationId.OffsetGaussian,
  [Activation.GELU]: ActivationId.GELU,
  [Activation.Sine]: ActivationId.Sine,
  [Activation.Cos]: ActivationId.Cos,
  [Activation.Square]: ActivationId.Square,
  [Activation.Abs]: ActivationId.Abs,
  [Activation.Softsign]: ActivationId.Softsign,
  [Activation.Exp]: ActivationId.Exp,
  [Activation.ClippedExp]: ActivationId.ClippedExp,
  [Activation.Softplus]: ActivationId.Softplus,
  [Activation.Mish]: ActivationId.Mish,
}

const ID_TO_ACTIVATION: readonly Activation[] = [
  Activation.None,
  Activation.Linear,
  Activation.Step,
  Activation.ReLU,
  Activation.LeakyReLU,
  Activation.ELU,
  Activation.Sigmoid,
  Activation.Swish,
  Activation.HardSigmoid,
  Activation.Tanh,
  Activation.HardTanh,
  Activation.Softmax,
  Activation.Gaussian,
  Activation.OffsetGaussian,
  Activation.GELU,
  Activation.Sine,
  Activation.Cos,
  Activation.Square,
  Activation.Abs,
  Activation.Softsign,
  Activation.Exp,
  Activation.ClippedExp,
  Activation.Softplus,
  Activation.Mish,
]

export function toActivationId(activation: Activation): ActivationId {
  const id = ACTIVATION_TO_ID[activation]
  if (id === undefined) {
    throw new Error(`Unsupported activation function: ${activation}`)
  }
  return id
}

export function fromActivationId(id: ActivationId): Activation {
  const activation = ID_TO_ACTIVATION[id]
  if (activation === undefined) {
    throw new Error(`Unsupported activation id: ${id}`)
  }
  return activation
}

/**
 * Flat typed-array representation of a `Phenotype` (v1), suitable for
 * zero-overhead execution in JS, WASM, or native FFI runtimes.
 */
export interface PackedPhenotype {
  readonly version: typeof PACKED_PHENOTYPE_VERSION
  readonly nodeCount: number
  /** Input mapping: `values[i] = inputVec[inputs[i]]`. */
  readonly inputs: Int32Array
  /** Output mapping: `outputVec[i] = values[outputs[i]]`. */
  readonly outputs: Int32Array
  /** `0 = LINK`, `1 = ACTIVATION`. */
  readonly actionTypes: Uint8Array
  /** `LINK`: source node index; `ACTIVATION`: target node index. */
  readonly actionNodeOrFrom: Int32Array
  /** `LINK`: target node index; `ACTIVATION`: frozen `ActivationId` (0..23). */
  readonly actionToOrActivation: Int32Array
  /** `LINK`: weight; `ACTIVATION`: bias. */
  readonly actionValue: Float64Array
  /** `-1` if none; otherwise frozen `ActivationId` of the first output node. */
  readonly outputActivation: number
  /** Optional 1-tick recurrent link source node indices. */
  readonly recurrentFrom?: Int32Array
  /** Optional 1-tick recurrent link target node indices. */
  readonly recurrentTo?: Int32Array
  /** Optional 1-tick recurrent link weights. */
  readonly recurrentWeights?: Float64Array
}

export function packPhenotype(phenotype: Phenotype): PackedPhenotype {
  const nodeCount = phenotype.length
  const inputsCount = phenotype.inputs.length
  const outputsCount = phenotype.outputs.length
  const actionCount = phenotype.actions.length

  const inputs = new Int32Array(inputsCount)
  for (let i = 0; i < inputsCount; i++) {
    inputs[i] = phenotype.inputs[i] ?? 0
  }

  const outputs = new Int32Array(outputsCount)
  const isOutputNode = new Uint8Array(nodeCount)
  for (let i = 0; i < outputsCount; i++) {
    const outputNode = phenotype.outputs[i]
    if (outputNode !== undefined) {
      outputs[i] = outputNode
      isOutputNode[outputNode] = 1
    }
  }

  const actionTypes = new Uint8Array(actionCount)
  const actionNodeOrFrom = new Int32Array(actionCount)
  const actionToOrActivation = new Int32Array(actionCount)
  const actionValue = new Float64Array(actionCount)

  let outputActivation = -1
  for (let i = 0; i < actionCount; i++) {
    const action = phenotype.actions[i]
    if (action == null) {
      continue
    }

    if (action[0] === PhenotypeActionType.Activation) {
      const node = action[1]
      const activationId = toActivationId(action[3])
      actionTypes[i] = PACKED_ACTION_ACTIVATION
      actionNodeOrFrom[i] = node
      actionToOrActivation[i] = activationId
      actionValue[i] = action[2]
      if (outputActivation === -1 && isOutputNode[node] === 1) {
        outputActivation = activationId
      }
    } else {
      actionTypes[i] = PACKED_ACTION_LINK
      actionNodeOrFrom[i] = action[1]
      actionToOrActivation[i] = action[2]
      actionValue[i] = action[3]
    }
  }

  const recurrentLinks = phenotype.recurrentLinks
  let recurrentFrom: Int32Array | undefined
  let recurrentTo: Int32Array | undefined
  let recurrentWeights: Float64Array | undefined
  if (recurrentLinks !== undefined && recurrentLinks.length > 0) {
    recurrentFrom = new Int32Array(recurrentLinks.length)
    recurrentTo = new Int32Array(recurrentLinks.length)
    recurrentWeights = new Float64Array(recurrentLinks.length)
    for (let i = 0; i < recurrentLinks.length; i++) {
      const link = recurrentLinks[i]
      if (link !== undefined) {
        recurrentFrom[i] = link[0]
        recurrentTo[i] = link[1]
        recurrentWeights[i] = link[2]
      }
    }
  }

  return {
    version: PACKED_PHENOTYPE_VERSION,
    nodeCount,
    inputs,
    outputs,
    actionTypes,
    actionNodeOrFrom,
    actionToOrActivation,
    actionValue,
    outputActivation,
    ...(recurrentFrom !== undefined &&
    recurrentTo !== undefined &&
    recurrentWeights !== undefined
      ? { recurrentFrom, recurrentTo, recurrentWeights }
      : {}),
  }
}

/**
 * Returns the unique backing `ArrayBuffer`s of a `PackedPhenotype` so it can
 * be transferred zero-copy across Web Worker / Node / Deno `postMessage` calls.
 */
export function getPackedPhenotypeTransferables(
  packed: PackedPhenotype
): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>()
  const views: Array<ArrayBufferView> = [
    packed.inputs,
    packed.outputs,
    packed.actionTypes,
    packed.actionNodeOrFrom,
    packed.actionToOrActivation,
    packed.actionValue,
  ]
  if (packed.recurrentFrom !== undefined) views.push(packed.recurrentFrom)
  if (packed.recurrentTo !== undefined) views.push(packed.recurrentTo)
  if (packed.recurrentWeights !== undefined) views.push(packed.recurrentWeights)
  for (const view of views) {
    if (view.buffer instanceof ArrayBuffer) {
      buffers.add(view.buffer)
    }
  }
  return Array.from(buffers)
}
