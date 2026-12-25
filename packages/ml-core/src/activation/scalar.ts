export type ScalarActivation = (value: number) => number

export const identity: ScalarActivation = (value) => value

export const step: ScalarActivation = (value) => (value > 0 ? 1 : 0)

export const relu: ScalarActivation = (value) => Math.max(0, value)

export const leakyRelu: ScalarActivation = (value) =>
  value > 0 ? value : 0.01 * value

export const elu: ScalarActivation = (value) =>
  value > 0 ? value : Math.expm1(value)

// Preserve the executor's established arithmetic order. At large negative
// inputs Math.exp overflows to Infinity and the quotient safely becomes zero.
export const sigmoid: ScalarActivation = (value) => 1 / (1 + Math.exp(-value))

export const silu: ScalarActivation = (value) => value / (1 + Math.exp(-value))

export const hardSigmoid: ScalarActivation = (value) => {
  if (value < -2.5) return 0
  if (value > 2.5) return 1
  return 0.2 * value + 0.5
}

export const tanh: ScalarActivation = (value) => Math.tanh(value)

export const hardTanh: ScalarActivation = (value) =>
  Math.min(Math.max(value, -1), 1)

export const gaussian: ScalarActivation = (value) =>
  Math.exp(-6.25 * value * value)

export const offsetGaussian: ScalarActivation = (value) =>
  2 * Math.exp(-6.25 * value * value) - 1

export const gelu: ScalarActivation = (value) => {
  if (value >= 10) return value
  if (value <= -10) return 0
  return (
    0.5 *
    value *
    (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (value + 0.044715 * value ** 3)))
  )
}

export const sine2x: ScalarActivation = (value) => Math.sin(2 * value)

export const cosine2x: ScalarActivation = (value) => Math.cos(2 * value)

export const square: ScalarActivation = (value) => value * value

export const absolute: ScalarActivation = (value) => Math.abs(value)

export const softsign: ScalarActivation = (value) =>
  value / (Math.abs(value) + 1)

export const exponential: ScalarActivation = (value) => Math.exp(value)

export const clippedExponential: ScalarActivation = (value) =>
  Math.exp(Math.min(value, 1))

export const softplus: ScalarActivation = (value) =>
  value > 0 ? value + Math.log1p(Math.exp(-value)) : Math.log1p(Math.exp(value))

export const mish: ScalarActivation = (value) =>
  value * Math.tanh(softplus(value))
