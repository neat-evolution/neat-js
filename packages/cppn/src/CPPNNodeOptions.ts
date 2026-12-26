import { Activation } from '@neat-evolution/core'

/**
 * A short list on purpose. Four of the eight mirror a pattern (Gaussian, Cos, Abs, Square) and two repeat
 * it (Sine, Cos). In a long list most functions are steps and bends that are much alike, so a new node
 * rarely gets one of those. Softmax is not in it, because it needs a group of outputs.
 */
export const defaultActivations: readonly Activation[] = [
  Activation.Tanh,
  Activation.Sigmoid,
  Activation.ReLU,
  Activation.Gaussian,
  Activation.Sine,
  Activation.Cos,
  Activation.Abs,
  Activation.Square,
]

export interface CPPNNodeOptions {
  hiddenActivations: Activation[]
  outputActivations: Activation[]
}

export const defaultCPPNNodeOptions: CPPNNodeOptions = {
  hiddenActivations: [...defaultActivations],
  outputActivations: [...defaultActivations],
}
