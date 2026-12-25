import { Activation } from '@neat-evolution/core'
import {
  absolute,
  clippedExponential,
  cosine2x,
  elu,
  exponential,
  gaussian,
  gelu,
  hardSigmoid,
  hardTanh,
  identity,
  leakyRelu,
  mish,
  offsetGaussian,
  relu,
  type ScalarActivation,
  sigmoid,
  silu,
  sine2x,
  softplus,
  softsign,
  square,
  step,
  tanh,
} from '@neat-evolution/ml-core/activation'

export type ActivationFunction = ScalarActivation

const functions: Record<string, ActivationFunction> = {
  [Activation.None]: identity,
  [Activation.Linear]: identity,
  [Activation.Step]: step,
  [Activation.ReLU]: relu,
  [Activation.LeakyReLU]: leakyRelu,
  [Activation.ELU]: elu,
  [Activation.Sigmoid]: sigmoid,
  [Activation.Swish]: silu,
  [Activation.HardSigmoid]: hardSigmoid,
  [Activation.Tanh]: tanh,
  [Activation.HardTanh]: hardTanh,
  // Softmax is applied to complete output groups after scalar graph execution.
  [Activation.Softmax]: identity,
  [Activation.Gaussian]: gaussian,
  [Activation.OffsetGaussian]: offsetGaussian,
  [Activation.GELU]: gelu,
  [Activation.Sine]: sine2x,
  [Activation.Cos]: cosine2x,
  [Activation.Square]: square,
  [Activation.Abs]: absolute,
  [Activation.Softsign]: softsign,
  [Activation.ClippedExp]: clippedExponential,
  [Activation.Exp]: exponential,
  [Activation.Softplus]: softplus,
  [Activation.Mish]: mish,
}

export function toActivationFunction(
  activation: Activation
): ActivationFunction {
  const fn = functions[activation]
  if (fn === undefined) {
    throw new Error(`Unsupported activation function: ${activation}`)
  }
  return fn
}
