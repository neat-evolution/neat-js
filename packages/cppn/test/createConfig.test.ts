import { defaultNEATConfigOptions } from '@neat-evolution/core'
import { expect, test } from 'vite-plus/test'

import { CPPNAlgorithm, createConfig } from '../src/index.ts'

test('a CPPN adds nodes more often than NEAT, and nothing else is different', () => {
  const expected = { ...defaultNEATConfigOptions, addNodeProbability: 0.1 }
  expect(createConfig().neat()).toEqual(expected)
  expect(CPPNAlgorithm.createConfig().neat()).toEqual(expected)
})

test('a setting of your own wins', () => {
  const config = createConfig({
    neat: { addNodeProbability: 0.5, addLinkProbability: 0.4 },
  })
  expect(config.neat()).toEqual({
    ...defaultNEATConfigOptions,
    addNodeProbability: 0.5,
    addLinkProbability: 0.4,
  })
})
