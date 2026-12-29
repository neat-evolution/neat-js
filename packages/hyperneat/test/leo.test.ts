import {
  Activation,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createCPPNInitConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
} from '../src/index.ts'

const input = (id: number) => toNodeKey(NodeType.Input, id)
const output = (id: number) => toNodeKey(NodeType.Output, id)

const linksOf = (
  genome: ReturnType<typeof createGenome>
): Array<[number, number, number]> =>
  createPhenotype(genome)
    .actions.filter(isPhenotypeLinkAction)
    .map(([, from, to, weight]) => [from, to, weight])

describe('HyperNEAT weightThreshold and LEO', () => {
  test('default options leave CPPN init config unchanged (useLeo: false)', () => {
    expect(defaultHyperNEATGenomeOptions.weightThreshold).toBe(0.1)
    expect(defaultHyperNEATGenomeOptions.useLeo).toBe(false)
    expect(defaultHyperNEATGenomeOptions.leoThreshold).toBe(0)

    expect(
      createCPPNInitConfig({ hiddenLayers: null, hiddenLayerSizes: [] })
    ).toEqual({ inputs: 5, outputs: 2 })
    expect(
      createCPPNInitConfig({
        hiddenLayers: null,
        hiddenLayerSizes: [8],
        useLeo: false,
      })
    ).toEqual({ inputs: 5, outputs: 4 })
    expect(
      createCPPNInitConfig({
        hiddenLayers: null,
        hiddenLayerSizes: [8],
        useLeo: true,
      })
    ).toEqual({ inputs: 5, outputs: 5 })
  })

  test('weightThreshold controls expressed link density', () => {
    const createWithThreshold = (weightThreshold?: number) =>
      createGenome(
        createConfig({}),
        createState(),
        {
          ...defaultHyperNEATGenomeOptions,
          initConfig: { inputs: 2, outputs: 2 },
          hiddenLayerSizes: [],
          outputActivation: Activation.None,
          ...(weightThreshold === undefined ? {} : { weightThreshold }),
        },
        { inputs: 2, outputs: 2 },
        {
          hiddenNodes: [],
          outputs: [
            [0, 0.5, Activation.None],
            [1, 0, Activation.None],
          ],
          // Include a zero-weight link so createPainter evaluates the output node's bias.
          links: [[input(0), output(0), 0, toLinkKey(input(0), output(0))]],
        }
      )

    expect(linksOf(createWithThreshold(undefined))).toHaveLength(4)
    expect(linksOf(createWithThreshold(0.1))).toHaveLength(4)
    expect(linksOf(createWithThreshold(0.5))).toHaveLength(0)
    expect(linksOf(createWithThreshold(0.49))).toHaveLength(4)
  })

  test('useLeo seeds a locality bias and gates long-range links', async () => {
    const rng = createRNG('42')
    const options: HyperNEATGenomeOptions = {
      ...defaultHyperNEATGenomeOptions,
      initConfig: { inputs: 3, outputs: 3 },
      hiddenLayerSizes: [3],
      outputActivation: Activation.None,
      useLeo: true,
      leoThreshold: 0,
    }
    const genome = createGenome(createConfig({}), createState(), options, {
      inputs: 3,
      outputs: 3,
    })
    await genome.connect(rng)

    expect(genome.outputs.size).toBe(5)
    const leoNode = genome.outputs.get(output(4))
    expect(leoNode).toBeDefined()
    expect(leoNode?.activation).toBe(Activation.OffsetGaussian)
    expect(leoNode?.bias).toBe(0)
    expect(genome.links.has(toLinkKey(input(4), output(4)))).toBe(true)

    // With uniform nonzero weights on all layer pairs, LEO should suppress long-range links.
    const gatedGenome = createGenome(
      createConfig({}),
      createState(),
      options,
      { inputs: 3, outputs: 3 },
      {
        hiddenNodes: [],
        outputs: [
          [0, 1, Activation.None],
          [1, 1, Activation.None],
          [2, 1, Activation.None],
          [3, 0, Activation.None],
          [4, 0, Activation.OffsetGaussian],
        ],
        links: [
          [input(0), output(0), 0, toLinkKey(input(0), output(0))],
          [input(0), output(1), 0, toLinkKey(input(0), output(1))],
          [input(0), output(2), 0, toLinkKey(input(0), output(2))],
          [input(4), output(4), 0.25, toLinkKey(input(4), output(4))],
        ],
      }
    )

    const ungatedGenome = createGenome(
      createConfig({}),
      createState(),
      { ...options, useLeo: false },
      { inputs: 3, outputs: 3 },
      {
        hiddenNodes: [],
        outputs: [
          [0, 1, Activation.None],
          [1, 1, Activation.None],
          [2, 1, Activation.None],
          [3, 0, Activation.None],
        ],
        links: [
          [input(0), output(0), 0, toLinkKey(input(0), output(0))],
          [input(0), output(1), 0, toLinkKey(input(0), output(1))],
          [input(0), output(2), 0, toLinkKey(input(0), output(2))],
        ],
      }
    )

    const ungatedLinks = linksOf(ungatedGenome)
    const gatedLinks = linksOf(gatedGenome)
    expect(gatedLinks.length).toBeGreaterThan(0)
    expect(gatedLinks.length).toBeLessThan(ungatedLinks.length)

    // Raising leoThreshold strictly reduces or eliminates expressed links.
    const stricterGenome = createGenome(
      createConfig({}),
      createState(),
      { ...options, leoThreshold: 0.99 },
      { inputs: 3, outputs: 3 },
      gatedGenome.toFactoryOptions()
    )
    expect(linksOf(stricterGenome).length).toBeLessThan(gatedLinks.length)

    // Serialize / hydrate round-trip preserves identical links.
    const serialized = gatedGenome.toJSON()
    const hydrated = createGenome(
      createConfig(serialized.config),
      createState(serialized.state),
      serialized.genomeOptions,
      { inputs: 3, outputs: 3 },
      serialized.factoryOptions
    )
    expect(linksOf(hydrated)).toEqual(gatedLinks)
  })
})
