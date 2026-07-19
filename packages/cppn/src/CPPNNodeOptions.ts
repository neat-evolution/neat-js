import { Activation } from '@neat-evolution/core'

/**
 * Broad scalar palette for ordinary CPPN evolution and pattern generation.
 *
 * This is not the repeated-gradient palette: Exp and Square are intentionally
 * available here despite their superlinear numeric growth. Step and Abs remain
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

/**
 * Scalar activations suitable for repeated gradient optimization.
 *
 * Step supplies no useful gradient away from its discontinuity, Softmax
 * requires an explicit output group, and raw Exp/Square can turn ordinary
 * finite pre-activations into non-finite values. The remaining activations
 * have finite stable forward and derivative implementations over the
 * backprop stress domain.
 */
export const defaultBackpropHiddenActivations: Activation[] = [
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
  Activation.Abs,
  Activation.Softsign,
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

export const defaultBackpropCPPNNodeOptions: CPPNNodeOptions = {
  hiddenActivations: [...defaultBackpropHiddenActivations],
  outputActivations: [...defaultBackpropHiddenActivations],
}

export const defaultCPPNNodeOptions: CPPNNodeOptions = {
  hiddenActivations: [...defaultHiddenActivations],
  outputActivations: [...defaultOutputActivations],
}
