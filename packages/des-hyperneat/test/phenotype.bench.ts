import { describe, test } from 'vite-plus/test'

import { createPhenotype } from '../src/index.js'
import { testCases } from './fixtures/genotype_actions/index.js'

const testCase = testCases[0]
if (testCase == null) {
  throw new Error('Expected at least one DES-HyperNEAT fixture')
}

describe('DES-HyperNEAT phenotype benchmark', () => {
  test('creates a historical Rust fixture phenotype', async ({ bench }) => {
    await bench('creates a historical Rust fixture phenotype', () => {
      createPhenotype(testCase.genome)
    }).run()
  })
})
