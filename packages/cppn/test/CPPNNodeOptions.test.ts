import { Activation } from '@neat-evolution/core'
import {
  toActivationDerivative,
  toActivationFunction,
} from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import {
  defaultBackpropHiddenActivations,
  defaultCPPNNodeOptions,
} from '../src/CPPNNodeOptions.js'

describe('defaultCPPNNodeOptions', () => {
  test('keeps generator output channels independent by excluding Softmax', () => {
    expect(defaultCPPNNodeOptions.outputActivations).not.toContain(
      Activation.Softmax
    )
  })

  test('includes every scalar activation with a stable backprop implementation', () => {
    const excluded = new Set([
      Activation.Step,
      Activation.Abs,
      Activation.Softmax,
      Activation.Exp,
      Activation.Square,
    ])
    expect(defaultBackpropHiddenActivations).toEqual(
      Object.values(Activation).filter(
        (activation) => !excluded.has(activation)
      )
    )
  })

  test.each(
    defaultBackpropHiddenActivations
  )('%s stays finite across the backprop stress domain', (activation) => {
    const forward = toActivationFunction(activation)
    const derivative = toActivationDerivative(activation)
    for (const input of [-1e160, -1000, -10, -1, 0, 1, 10, 1000, 1e160]) {
      const output = forward(input)
      expect(Number.isFinite(output), `${activation} forward(${input})`).toBe(
        true
      )
      expect(
        Number.isFinite(derivative(input, output)),
        `${activation} derivative(${input})`
      ).toBe(true)
    }
  })
})
