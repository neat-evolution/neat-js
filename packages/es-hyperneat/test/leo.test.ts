import {
  Activation,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { Point } from '@neat-evolution/hyperneat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  CPPN_LEO_OUTPUT,
  CPPNOutput,
  cppnInitConfig,
  createConfig,
  createCPPNInitConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
} from '../src/index.ts'

const input = (id: number) => toNodeKey(NodeType.Input, id)
const output = (id: number) => toNodeKey(NodeType.Output, id)

const places: { inputConfig: Point[]; outputConfig: Point[] } = {
  inputConfig: [
    [-0.5, -0.5],
    [0.5, 0.5],
  ],
  outputConfig: [
    [-0.5, -0.4],
    [0.5, 0.4],
  ],
}

const linksOf = (genome: ReturnType<typeof createGenome>) =>
  createPhenotype(genome)
    .actions.filter(isPhenotypeLinkAction)
    .map(([, from, to, weight]) => [from, to, weight])

describe('ES-HyperNEAT opt-in LEO', () => {
  test('useLeo defaults to false and leaves CPPN init config unchanged', () => {
    expect(defaultESHyperNEATGenomeOptions.useLeo).toBe(false)
    expect(defaultESHyperNEATGenomeOptions.leoThreshold).toBe(0)
    expect(CPPN_LEO_OUTPUT).toBe(4)
    expect(createCPPNInitConfig()).toEqual(cppnInitConfig)
    expect(createCPPNInitConfig({ useLeo: false })).toEqual({
      inputs: 5,
      outputs: 4,
    })
    expect(createCPPNInitConfig({ useLeo: true })).toEqual({
      inputs: 5,
      outputs: 5,
    })
  })

  test('useLeo gates candidate link expression and round-trips through JSON', async () => {
    const rng = createRNG('7')
    const connected = createGenome(
      createConfig(),
      createState(),
      {
        ...defaultESHyperNEATGenomeOptions,
        ...places,
        initConfig: { inputs: 2, outputs: 2 },
        outputActivation: Activation.Linear,
        useLeo: true,
      },
      cppnInitConfig
    )
    await connected.connect(rng)
    expect(connected.outputs.size).toBe(5)
    expect(connected.outputs.get(output(CPPN_LEO_OUTPUT))?.activation).toBe(
      Activation.OffsetGaussian
    )

    // Constant weight on Direct output so both local and distant pairs are candidates.
    const baseOptions = {
      ...defaultESHyperNEATGenomeOptions,
      ...places,
      initConfig: { inputs: 2, outputs: 2 },
      outputActivation: Activation.Linear,
    }
    const ungated = createGenome(
      createConfig(),
      createState(),
      { ...baseOptions, useLeo: false },
      cppnInitConfig,
      {
        hiddenNodes: [],
        outputs: [
          [CPPNOutput.ToHidden, 0, Activation.None],
          [CPPNOutput.ToOutput, 0, Activation.None],
          [CPPNOutput.Direct, 1, Activation.None],
          [CPPNOutput.Bias, 0, Activation.None],
        ],
        links: [
          [
            input(0),
            output(CPPNOutput.Direct),
            0,
            toLinkKey(input(0), output(CPPNOutput.Direct)),
          ],
        ],
      }
    )

    const gated = createGenome(
      createConfig(),
      createState(),
      { ...baseOptions, useLeo: true, leoThreshold: 0 },
      createCPPNInitConfig({ useLeo: true }),
      {
        hiddenNodes: [],
        outputs: [
          [CPPNOutput.ToHidden, 0, Activation.None],
          [CPPNOutput.ToOutput, 0, Activation.None],
          [CPPNOutput.Direct, 1, Activation.None],
          [CPPNOutput.Bias, 0, Activation.None],
          [CPPN_LEO_OUTPUT, 0, Activation.OffsetGaussian],
        ],
        links: [
          [
            input(0),
            output(CPPNOutput.Direct),
            0,
            toLinkKey(input(0), output(CPPNOutput.Direct)),
          ],
          [
            input(4),
            output(CPPN_LEO_OUTPUT),
            0.25,
            toLinkKey(input(4), output(CPPN_LEO_OUTPUT)),
          ],
        ],
      }
    )

    const ungatedLinks = linksOf(ungated)
    const gatedLinks = linksOf(gated)
    expect(ungatedLinks).toHaveLength(4)
    expect(gatedLinks.length).toBeGreaterThan(0)
    expect(gatedLinks.length).toBeLessThan(ungatedLinks.length)

    // Round-trip through JSON serialization.
    const data = gated.toJSON()
    const hydrated = createGenome(
      createConfig(data.config),
      createState(data.state),
      data.genomeOptions,
      createCPPNInitConfig({ useLeo: true }),
      data.factoryOptions
    )
    expect(linksOf(hydrated)).toEqual(gatedLinks)
  })
})
