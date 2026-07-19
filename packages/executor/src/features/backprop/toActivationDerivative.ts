import { Activation } from '@neat-evolution/core'
import {
  absoluteDerivative,
  clippedExponentialDerivative,
  cosine2xDerivative,
  eluDerivative,
  exponentialDerivative,
  gaussianDerivative,
  geluDerivative,
  hardSigmoidDerivative,
  hardTanhDerivative,
  identityDerivative,
  leakyReluDerivative,
  mishDerivative,
  offsetGaussianDerivative,
  reluDerivative,
  type ScalarActivationDerivative,
  sigmoidDerivative,
  siluDerivative,
  sine2xDerivative,
  softplusDerivative,
  softsignDerivative,
  squareDerivative,
  stepDerivative,
  tanhDerivative,
} from '@neat-evolution/ml-core/activation'

export type ActivationDerivative = ScalarActivationDerivative

const derivatives: Record<string, ActivationDerivative> = {
  [Activation.None]: identityDerivative,
  [Activation.Linear]: identityDerivative,
  [Activation.Step]: stepDerivative,
  [Activation.ReLU]: reluDerivative,
  [Activation.LeakyReLU]: leakyReluDerivative,
  [Activation.ELU]: eluDerivative,
  [Activation.Sigmoid]: sigmoidDerivative,
  [Activation.Swish]: siluDerivative,
  [Activation.HardSigmoid]: hardSigmoidDerivative,
  [Activation.Tanh]: tanhDerivative,
  [Activation.HardTanh]: hardTanhDerivative,
  // The executor applies the group Jacobian before scalar graph backprop.
  [Activation.Softmax]: identityDerivative,
  [Activation.Gaussian]: gaussianDerivative,
  [Activation.OffsetGaussian]: offsetGaussianDerivative,
  [Activation.GELU]: geluDerivative,
  [Activation.Sine]: sine2xDerivative,
  [Activation.Cos]: cosine2xDerivative,
  [Activation.Square]: squareDerivative,
  [Activation.Abs]: absoluteDerivative,
  [Activation.Softsign]: softsignDerivative,
  [Activation.Exp]: exponentialDerivative,
  [Activation.ClippedExp]: clippedExponentialDerivative,
  [Activation.Softplus]: softplusDerivative,
  [Activation.Mish]: mishDerivative,
}

export function toActivationDerivative(
  activation: Activation
): ActivationDerivative {
  const fn = derivatives[activation]
  if (fn === undefined) {
    throw new Error(`Unsupported activation function: ${activation}`)
  }
  return fn
}
