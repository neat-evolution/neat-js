import { Activation, isPhenotypeLinkAction } from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
} from '../src/index.ts'

test('an output in the middle of a cell gets each link once', async () => {
  const rng = createRNG('output-on-the-grid')
  let count = 0
  for (let i = 0; i < 30; i++) {
    const genome = createGenome(
      createConfig(),
      createState(),
      {
        ...defaultESHyperNEATGenomeOptions,
        initConfig: { inputs: 2, outputs: 1 },
        outputActivation: Activation.Sigmoid,
        // On the 8 by 8 grid, so the search forward can find it too.
        outputConfig: [[0.125, 0.125]],
      },
      { inputs: 4, outputs: 2 }
    )
    for (let round = 0; round < 100; round++) await genome.mutate(rng)

    const links = createPhenotype(genome)
      .actions.filter(isPhenotypeLinkAction)
      .map(([, from, to]) => `${from} to ${to}`)
    expect(links).toHaveLength(new Set(links).size)
    count += links.length
  }
  expect(count).toBeGreaterThan(0)
})

test('an input and an output cannot have the same place', () => {
  const genome = createGenome(
    createConfig(),
    createState(),
    {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 2, outputs: 1 },
      outputActivation: Activation.Sigmoid,
      inputConfig: [
        [-1, 0],
        [1, 0],
      ],
      outputConfig: [[1, 0]],
    },
    { inputs: 4, outputs: 2 }
  )
  expect(() => createPhenotype(genome)).toThrow('same place')
})
