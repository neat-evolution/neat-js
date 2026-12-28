import { Activation, isPhenotypeLinkAction } from '@neat-evolution/core'
import {
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import { createExecutor, toActivationFunction } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  ConnectionSearch,
  cppnInitConfig,
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
  type ESHyperNEATGenomeOptions,
} from '../src/index.ts'

import { SimpleNetwork } from './reference/SimpleNetwork.ts'

const places: { inputConfig: Point[]; outputConfig: Point[] } = {
  inputConfig: [
    [-1, -1],
    [0.28125, -1],
    [1, -1],
  ],
  // The second one is in the middle of a cell, so the search can find it too.
  outputConfig: [
    [-0.40625, 1],
    [0.125, 0.125],
  ],
}

const createTestGenome = (options: Partial<ESHyperNEATGenomeOptions> = {}) =>
  createGenome(
    createConfig({
      neat: {
        addLinkProbability: 0.2,
        removeLinkProbability: 0,
        removeNodeProbability: 0,
      },
    }),
    createState(),
    {
      ...defaultESHyperNEATGenomeOptions,
      ...places,
      initConfig: { inputs: 3, outputs: 2 },
      hiddenActivation: Activation.Tanh,
      outputActivation: Activation.Linear,
      ...options,
    },
    cppnInitConfig
  )

type TestGenome = ReturnType<typeof createTestGenome>

/** Follows the method step by step, with a new search for each point. */
const createReference = (genome: TestGenome): SimpleNetwork => {
  const options = genome.genomeOptions
  const cppn = createCPPNPhenotype(
    genome as unknown as CPPNGenome<CPPNGenomeOptions>
  )
  const paint = createExecutor(cppn)
  const { inputConfig: inputs, outputConfig: outputs } = places
  const known = new Set([...inputs, ...outputs].map(String))
  const weightOf = ([x0, y0]: Point, [x1, y1]: Point, output: number) =>
    Math.tanh(
      paint.forward([x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0)])[
        output
      ] as number
    )
  const search = (point: Point, output: number, reverse: boolean): Point[] => {
    const cells = new ConnectionSearch(cppn, output, reverse, options)
    return cells
      .from(point[0], point[1])
      .map((cell): Point => [cells.x[cell] as number, cells.y[cell] as number])
      .filter((found) => !known.has(String(found)))
  }

  const network = new SimpleNetwork((name) => {
    const isOutput = outputs.some((point) => String(point) === name)
    const [x = 0, y = 0] = name.split(',').map(Number)
    return {
      bias: 3 * weightOf([0, 0], [x, y], 3),
      activate: toActivationFunction(
        isOutput ? Activation.Linear : Activation.Tanh
      ),
    }
  })
  const link = (from: Point, to: Point, output: number) =>
    network.add(String(from), String(to), 3 * weightOf(from, to, output))

  // Forward from the inputs, layer by layer. A layer never links to an earlier one.
  let layer = inputs
  const closed = new Set<string>()
  for (let step = 0; step <= options.iterationLevel; step++) {
    const next = new Map<string, Point>()
    for (const from of layer) {
      for (const to of search(from, 0, false)) {
        if (closed.has(String(to))) continue
        next.set(String(to), to)
        link(from, to, 0)
      }
    }
    for (const name of next.keys()) closed.add(name)
    layer = [...next.values()]
  }
  for (const to of outputs) {
    for (const from of search(to, 1, true)) link(from, to, 1)
    for (const from of inputs) {
      if (Math.abs(weightOf(from, to, 2)) > 0.1) link(from, to, 2)
    }
  }
  return network
}

describe('createPhenotype', () => {
  test.each([
    ['the defaults', {}],
    ['one more layer', { iterationLevel: 2 }],
    ['a fine grid', { initialSearchDepth: 3, maxSearchDepth: 5 }],
    ['no band', { bandThreshold: 0 }],
  ])('builds the network of the paper with %s', async (_, options) => {
    const rng = createRNG('reference')
    let hidden = 0
    for (let i = 0; i < 35; i++) {
      const genome = createTestGenome(options)
      for (let round = 0; round < 60; round++) await genome.mutate(rng)
      const phenotype = createPhenotype(genome)
      const network = createExecutor(phenotype)
      const reference = createReference(genome)
      hidden += phenotype.length - 5

      for (let probe = 0; probe < 3; probe++) {
        const values = Array.from({ length: 3 }, () => rng.gen() * 2 - 1)
        const expected = reference.run(
          new Map(
            places.inputConfig.map((point, at) => [
              String(point),
              values[at] as number,
            ])
          ),
          places.outputConfig.map(String)
        )
        const outputs = network.forward(values)
        for (const [at, value] of expected.entries()) {
          expect(outputs[at]).toBeCloseTo(value, 10)
        }
      }
    }
    expect(hidden).toBeGreaterThan(20)
  })

  test('an output in the middle of a cell gets each link once', async () => {
    const rng = createRNG('output-on-the-grid')
    let count = 0
    for (let i = 0; i < 30; i++) {
      const genome = createTestGenome()
      for (let round = 0; round < 40; round++) await genome.mutate(rng)

      const links = createPhenotype(genome)
        .actions.filter(isPhenotypeLinkAction)
        .map(([, from, to]) => `${from} to ${to}`)
      expect(links).toHaveLength(new Set(links).size)
      count += links.length
    }
    expect(count).toBeGreaterThan(0)
  })

  test('an input and an output cannot have the same place', () => {
    const genome = createTestGenome({ outputConfig: places.inputConfig })
    expect(() => createPhenotype(genome)).toThrow('same place')
  })
})
