import { Activation } from '@neat-evolution/core'

/**
 * Broad scalar palette for ordinary CPPN evolution and pattern generation.
 *
 * Exp and Square are intentionally available despite their superlinear numeric
 * growth. Step and Abs remain
 * outside the established ordinary-evolution palette, while Softmax requires
 * an explicit output group.
 */
export const defaultHiddenActivations: Activation[] = [
  Activation.None,
  Activation.Linear,
  Activation.ReLU,
  Activation.LeakyReLU,
  Activation.ELU,
  Activation.Sigmoid,
  Activation.Swish,
  Activation.HardSigmoid,
  Activation.Tanh,
  Activation.HardTanh,
  Activation.Gaussian,
  Activation.OffsetGaussian,
  Activation.GELU,
  Activation.Sine,
  Activation.Cos,
  Activation.Square,
  Activation.Softsign,
  Activation.Exp,
  Activation.ClippedExp,
  Activation.Softplus,
  Activation.Mish,
]

export interface CPPNNodeOptions {
  hiddenActivations: Activation[]
  outputActivations: Activation[]
}

/**
 * CPPN output channels are independent scalar generator signals. Softmax is a
 * vector activation and would couple adjacent channels without an explicit
 * output-group contract, so it is not a safe generator default.
 */
const defaultOutputActivations: Activation[] = [...defaultHiddenActivations]

export const defaultCPPNNodeOptions: CPPNNodeOptions = {
  hiddenActivations: [...defaultHiddenActivations],
  outputActivations: [...defaultOutputActivations],
}
