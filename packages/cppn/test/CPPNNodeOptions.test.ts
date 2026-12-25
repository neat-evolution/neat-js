import { Activation } from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { defaultCPPNNodeOptions } from '../src/CPPNNodeOptions.js'

describe('defaultCPPNNodeOptions', () => {
  test('keeps generator output channels independent by excluding Softmax', () => {
    expect(defaultCPPNNodeOptions.outputActivations).not.toContain(
      Activation.Softmax
    )
  })
})
