export type ScalarActivation = (value: number) => number
export type ScalarActivationDerivative = (
  preActivation: number,
  postActivation: number
) => number

export const identity: ScalarActivation = (value) => value
export const identityDerivative: ScalarActivationDerivative = () => 1

export const step: ScalarActivation = (value) => (value > 0 ? 1 : 0)
export const stepDerivative: ScalarActivationDerivative = () => {
  throw new Error('Step activation is not differentiable')
}

export const relu: ScalarActivation = (value) => Math.max(0, value)
export const reluDerivative: ScalarActivationDerivative = (value) =>
  value > 0 ? 1 : 0

export const leakyRelu: ScalarActivation = (value) =>
  value > 0 ? value : 0.01 * value
export const leakyReluDerivative: ScalarActivationDerivative = (value) =>
  value > 0 ? 1 : 0.01

export const elu: ScalarActivation = (value) =>
  value > 0 ? value : Math.expm1(value)
export const eluDerivative: ScalarActivationDerivative = (value) =>
  value > 0 ? 1 : Math.exp(value)

// Preserve the executor's established arithmetic order. At large negative
// inputs Math.exp overflows to Infinity and the quotient safely becomes zero.
export const sigmoid: ScalarActivation = (value) => 1 / (1 + Math.exp(-value))
export const sigmoidDerivative: ScalarActivationDerivative = (
  _preActivation,
  postActivation
) => postActivation * (1 - postActivation)

export const silu: ScalarActivation = (value) => value / (1 + Math.exp(-value))
export const siluDerivative: ScalarActivationDerivative = (value) => {
  const probability = sigmoid(value)
  return probability * (1 + value * (1 - probability))
}

export const hardSigmoid: ScalarActivation = (value) => {
  if (value < -2.5) return 0
  if (value > 2.5) return 1
  return 0.2 * value + 0.5
}
export const hardSigmoidDerivative: ScalarActivationDerivative = (value) =>
  value < -2.5 || value > 2.5 ? 0 : 0.2

export const tanh: ScalarActivation = (value) => Math.tanh(value)
export const tanhDerivative: ScalarActivationDerivative = (
  _preActivation,
  postActivation
) => 1 - postActivation * postActivation

export const hardTanh: ScalarActivation = (value) =>
  Math.min(Math.max(value, -1), 1)
export const hardTanhDerivative: ScalarActivationDerivative = (value) =>
  value < -1 || value > 1 ? 0 : 1

export const gaussian: ScalarActivation = (value) =>
  Math.exp(-6.25 * value * value)
export const gaussianDerivative: ScalarActivationDerivative = (value) =>
  -12.5 * value * Math.exp(-6.25 * value * value)

export const offsetGaussian: ScalarActivation = (value) =>
  2 * Math.exp(-6.25 * value * value) - 1
export const offsetGaussianDerivative: ScalarActivationDerivative = (value) =>
  -25 * value * Math.exp(-6.25 * value * value)

export const gelu: ScalarActivation = (value) => {
  if (value >= 10) return value
  if (value <= -10) return 0
  return (
    0.5 *
    value *
    (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (value + 0.044715 * value ** 3)))
  )
}
export const geluDerivative: ScalarActivationDerivative = (value) => {
  if (value >= 10) return 1
  if (value <= -10) return 0
  const scale = Math.sqrt(2 / Math.PI)
  const inner = scale * (value + 0.044715 * value ** 3)
  const tangent = Math.tanh(inner)
  const tangentDerivative =
    (1 - tangent * tangent) * scale * (1 + 3 * 0.044715 * value * value)
  return 0.5 * (1 + tangent) + 0.5 * value * tangentDerivative
}

export const sine2x: ScalarActivation = (value) => Math.sin(2 * value)
export const sine2xDerivative: ScalarActivationDerivative = (value) =>
  2 * Math.cos(2 * value)
export const cosine2x: ScalarActivation = (value) => Math.cos(2 * value)
export const cosine2xDerivative: ScalarActivationDerivative = (value) =>
  -2 * Math.sin(2 * value)
export const square: ScalarActivation = (value) => value * value
export const squareDerivative: ScalarActivationDerivative = (value) => 2 * value
export const absolute: ScalarActivation = (value) => Math.abs(value)
export const absoluteDerivative: ScalarActivationDerivative = () => {
  throw new Error('Abs activation is not differentiable at zero')
}
export const softsign: ScalarActivation = (value) =>
  value / (Math.abs(value) + 1)
export const softsignDerivative: ScalarActivationDerivative = (value) => {
  const denominator = Math.abs(value) + 1
  return 1 / (denominator * denominator)
}
export const exponential: ScalarActivation = (value) => Math.exp(value)
export const exponentialDerivative: ScalarActivationDerivative = (value) =>
  Math.exp(value)
export const clippedExponential: ScalarActivation = (value) =>
  Math.exp(Math.min(value, 1))
export const clippedExponentialDerivative: ScalarActivationDerivative = (
  value
) => (value <= 1 ? Math.exp(value) : 0)

export const softplus: ScalarActivation = (value) =>
  value > 0 ? value + Math.log1p(Math.exp(-value)) : Math.log1p(Math.exp(value))
export const softplusDerivative: ScalarActivationDerivative = (value) =>
  sigmoid(value)
export const mish: ScalarActivation = (value) =>
  value * Math.tanh(softplus(value))
export const mishDerivative: ScalarActivationDerivative = (value) => {
  const tangent = Math.tanh(softplus(value))
  return tangent + value * (1 - tangent * tangent) * sigmoid(value)
}
