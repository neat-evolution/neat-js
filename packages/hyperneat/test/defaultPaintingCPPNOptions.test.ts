import { Activation } from '@neat-evolution/core'
import { expect, test } from 'vite-plus/test'

import { defaultPaintingCPPNOptions } from '../src/index.ts'

test('a painting CPPN never chooses Softmax, which needs a group of outputs', () => {
  const { hiddenActivations, outputActivations } = defaultPaintingCPPNOptions
  expect(outputActivations).toEqual(hiddenActivations)
  expect(outputActivations).not.toContain(Activation.Softmax)
  expect(new Set(outputActivations).size).toBe(21)
})
