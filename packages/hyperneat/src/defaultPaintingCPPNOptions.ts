import { Activation } from '@neat-evolution/core'
import {
  type CPPNGenomeOptions,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'

/** Every function that takes one number, except Step and Abs. Softmax needs a group of outputs. */
const manyActivations: readonly Activation[] = [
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
 * For a CPPN that paints the weights of another network, as in HyperNEAT, ES-HyperNEAT and DES-HyperNEAT.
 * The short list of a CPPN that solves a task itself was slower here, and worse in a game with falling rocks.
 */
export const defaultPaintingCPPNOptions: CPPNGenomeOptions = {
  ...defaultCPPNGenomeOptions,
  hiddenActivations: [...manyActivations],
  outputActivations: [...manyActivations],
}
