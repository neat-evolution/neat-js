import {
  Activation,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import {
  createConfig,
  createCPPNInitConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
} from '../src/index.ts'

import { createPhenotypeLinkByLink } from './reference/createPhenotypeLinkByLink.ts'

const config = createConfig({})
const state = createState()

const createLayout = (
  inputs: number,
  outputs: number,
  options: Partial<HyperNEATGenomeOptions>
): HyperNEATGenomeOptions => ({
  ...defaultHyperNEATGenomeOptions,
  initConfig: { inputs, outputs },
  ...options,
})

const layouts = [
  createLayout(3, 2, { hiddenLayerSizes: [] }),
  createLayout(4, 3, {
    hiddenLayerSizes: [5],
    outputActivation: [
      [2, Activation.Softmax],
      [1, Activation.Tanh],
    ],
  }),
  createLayout(4, 1, { hiddenLayerSizes: [3, 1, 4] }),
  // A layer without nodes.
  createLayout(3, 2, { hiddenLayerSizes: [2, 0, 3] }),
  createLayout(2, 2, {
    inputConfig: [
      [-0.3, 0.9],
      [1, -0.7],
    ],
    hiddenLayers: [
      [
        [0, 0],
        [0.1, -0.2],
      ],
    ],
    outputConfig: [
      [0, 0],
      [-1, -1],
    ],
  }),
  // More links between two layers, and more nodes, than are painted at once.
  createLayout(2, 1, {
    hiddenLayerSizes: [1100],
    outputActivation: Activation.Tanh,
  }),
]

/** Softmax is for groups of outputs. Each output of this CPPN is a number of its own. */
const activations = Object.values(Activation).filter(
  (activation) => activation !== Activation.Softmax
)

/** A CPPN with nodes that read any earlier node. Some signals overflow, and some outputs have no link. */
function createRandomGenome(rng: RNG, options: HyperNEATGenomeOptions) {
  const pickActivation = () =>
    activations[rng.genIntRange(0, activations.length)] ?? Activation.None
  const pickWeight = () => {
    const size = rng.gen()
    if (size < 0.02) return 0
    return (rng.gen() - 0.5) * (size < 0.05 ? 1e200 : 6)
  }
  const createNodes = (count: number) =>
    Array.from({ length: count }, (_, id): [number, number, Activation] => [
      id,
      rng.gen() < 0.3 ? 0 : pickWeight(),
      pickActivation(),
    ])

  const { inputs, outputs } = createCPPNInitConfig(options)
  const hiddenNodes = createNodes(rng.genIntRange(0, 7))
  const keysOf = (type: NodeType, count: number) =>
    Array.from({ length: count }, (_, id) => toNodeKey(type, id))
  const hidden = keysOf(NodeType.Hidden, hiddenNodes.length)
  const sources = [...keysOf(NodeType.Input, inputs), ...hidden]
  const targets = [...hidden, ...keysOf(NodeType.Output, outputs)]
  const links = targets.flatMap((to, i) =>
    sources
      .slice(0, inputs + i)
      .filter(() => rng.gen() < 0.35)
      .map((from): [number, number, number, number] => [
        from,
        to,
        pickWeight(),
        toLinkKey(from, to),
      ])
  )
  return createGenome(
    config,
    state,
    options,
    { inputs, outputs },
    { hiddenNodes, outputs: createNodes(outputs), links }
  )
}

test('the networks are the same as with one link at a time, to the last bit', () => {
  const rng = createRNG('networks')
  let networks = 0
  let links = 0
  let possibleLinks = 0
  for (let i = 0; i < 400; i++) {
    for (const layout of layouts) {
      const genome = createRandomGenome(rng, layout)
      const phenotype = createPhenotype(genome)
      // `toStrictEqual` tells the smallest difference, and 0 from -0.
      expect(phenotype).toStrictEqual(createPhenotypeLinkByLink(genome))
      networks++
      if (layout !== layouts[0]) continue
      links += phenotype.actions.filter(isPhenotypeLinkAction).length
      possibleLinks += 6
    }
  }
  expect(networks).toBe(2400)
  // The CPPNs have to paint something, and also leave something out.
  expect(links / possibleLinks).toBeGreaterThan(0.3)
  expect(links / possibleLinks).toBeLessThan(0.9)
}, 30_000)
