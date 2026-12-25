import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import { createExecutor } from '@neat-evolution/executor'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createPhenotype } from '../src/createPhenotype.ts'
import type { NEATGenome } from '../src/NEATGenome.ts'

import { testCases } from './fixtures/fitness/testCases.ts'
import { withRustInputs } from './fixtures/rustInputs.ts'

vi.mock('@neat-evolution/utils', async () => {
  const actual = await vi.importActual<typeof import('@neat-evolution/utils')>(
    '@neat-evolution/utils'
  )
  return {
    ...actual,
    shuffle: vi.fn((array) => array),
  }
})

// Restore the original implementation of shuffle after the test
// ;(shuffle as jest.Mock).mockRestore()
const formattedTestCases = testCases.map(({ name, fitness, genome }) => [
  name,
  genome,
  fitness,
]) as Array<[name: string, a: NEATGenome, expected: number]>

describe('Genome fitness fixtures', () => {
  const datasetOptions = defaultDatasetOptions
  datasetOptions.dataset = new URL(
    // FIXME: make dataset pathname an env variable
    './fixtures/iris',
    import.meta.url
  ).pathname
  datasetOptions.validationFraction = 0.1
  datasetOptions.testFraction = 0.1
  let environment: DatasetEnvironment

  beforeEach(async () => {
    const dataset = await loadDataset(datasetOptions)
    environment = new DatasetEnvironment(dataset)
  })

  test.each(formattedTestCases)(
    '%s',
    async (_name: string, a: NEATGenome, expected: number) => {
      const phenotype = withRustInputs(createPhenotype(a))
      const executor = createExecutor(phenotype)
      const fitness = await environment.evaluate(executor)
      expect(fitness).toBe(expected)
    }
  )
})
