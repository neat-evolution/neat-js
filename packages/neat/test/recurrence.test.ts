import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import { defaultPopulationOptions } from '@neat-evolution/evolution'
import { createExecutor, type Executor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createLink,
  createPhenotype,
  createPopulation,
  createState,
  defaultNEATGenomeOptions,
} from '../src/index.ts'
import { createEvaluator, createReproducer } from './fixtures/localParts.ts'

const input0 = toNodeKey(NodeType.Input, 0)
const hidden0 = toNodeKey(NodeType.Hidden, 0)
const hidden1 = toNodeKey(NodeType.Hidden, 1)
const output0 = toNodeKey(NodeType.Output, 0)

describe('opt-in 1-tick recurrence', () => {
  test('allowRecurrentLinks defaults to false: rejects cycles and preserves 4-tuple JSON', () => {
    const config = createConfig({ neat: defaultNEATConfigOptions })
    const state = createState()
    const genome = createGenome(
      config,
      state,
      { ...defaultNEATGenomeOptions },
      { inputs: 1, outputs: 1 },
      {
        hiddenNodes: [0],
        links: [
          [input0, hidden0, 1, toLinkKey(input0, hidden0)],
          [hidden0, output0, 1, toLinkKey(hidden0, output0)],
        ],
      }
    )

    // Attempt to insert self-loop and back-edge
    genome.insertLink(
      createLink(
        {
          from: hidden0,
          to: hidden0,
          weight: 0.5,
          innovation: toLinkKey(hidden0, hidden0),
        },
        null,
        null
      )
    )
    genome.insertLink(
      createLink(
        {
          from: output0,
          to: hidden0,
          weight: -0.5,
          innovation: toLinkKey(output0, hidden0),
        },
        null,
        null
      )
    )

    expect(genome.links.size).toBe(2)
    expect(genome.links.has(toLinkKey(hidden0, hidden0))).toBe(false)
    expect(genome.links.has(toLinkKey(output0, hidden0))).toBe(false)

    const factoryOptions = genome.toFactoryOptions()
    for (const link of factoryOptions.links) {
      expect(link).toHaveLength(4)
    }

    const phenotype = createPhenotype(genome)
    expect(phenotype.recurrentLinks).toBeUndefined()
  })

  test('allowRecurrentLinks: true allows self-loop and back-edge, round-trips through clone/JSON/crossover/splitLink', async () => {
    const rng = createRNG('recurrence-roundtrip')
    const config = createConfig({ neat: defaultNEATConfigOptions })
    const state = createState()
    const options = {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      allowRecurrentLinks: true,
    }
    const genome = createGenome(
      config,
      state,
      options,
      { inputs: 1, outputs: 1 },
      {
        hiddenNodes: [0],
        links: [
          [input0, hidden0, 1, toLinkKey(input0, hidden0)],
          [hidden0, output0, 1, toLinkKey(hidden0, output0)],
        ],
      }
    )

    // Self-loop H0 -> H0
    genome.insertLink(
      createLink(
        {
          from: hidden0,
          to: hidden0,
          weight: 0.5,
          innovation: toLinkKey(hidden0, hidden0),
        },
        null,
        null
      )
    )
    // Back-edge O0 -> H0
    genome.insertLink(
      createLink(
        {
          from: output0,
          to: hidden0,
          weight: -0.25,
          innovation: toLinkKey(output0, hidden0),
        },
        null,
        null
      )
    )

    expect(genome.links.get(toLinkKey(hidden0, hidden0))?.recurrent).toBe(true)
    expect(genome.links.get(toLinkKey(output0, hidden0))?.recurrent).toBe(true)
    expect(genome.connections.hasConnection(hidden0, hidden0)).toBe(false)
    expect(genome.connections.hasConnection(output0, hidden0)).toBe(false)

    // Feedforward links stay 4-tuples, recurrent links serialize as 5-tuples
    const data = genome.toJSON()
    const serializedSelfLoop = data.factoryOptions.links.find(
      (l) => l[0] === hidden0 && l[1] === hidden0
    )
    const serializedFf = data.factoryOptions.links.find(
      (l) => l[0] === input0 && l[1] === hidden0
    )
    expect(serializedFf).toHaveLength(4)
    expect(serializedSelfLoop).toEqual([
      hidden0,
      hidden0,
      0.5,
      toLinkKey(hidden0, hidden0),
      true,
    ])

    // JSON round-trip
    const hydrated = createGenome(
      config,
      state,
      data.genomeOptions,
      { inputs: 1, outputs: 1 },
      data.factoryOptions
    )
    expect(hydrated.links.get(toLinkKey(hidden0, hidden0))?.recurrent).toBe(
      true
    )
    expect(hydrated.links.get(toLinkKey(output0, hidden0))?.recurrent).toBe(
      true
    )
    expect(hydrated.connections.hasConnection(hidden0, hidden0)).toBe(false)

    // clone() round-trip
    const cloned = hydrated.clone()
    expect(cloned.links.get(toLinkKey(hidden0, hidden0))?.recurrent).toBe(true)

    // crossover() preserves recurrent links
    const child = hydrated.crossover(cloned, 1, 0, rng)
    expect(child.links.get(toLinkKey(hidden0, hidden0))?.recurrent).toBe(true)
    expect(child.links.get(toLinkKey(output0, hidden0))?.recurrent).toBe(true)

    // Phenotype builds without hanging and produces exact 1-tick recurrent output
    const phenotype = createPhenotype(child)
    expect(phenotype.recurrentLinks).toHaveLength(2)
    const executor = createExecutor(phenotype)
    // t=0: H0=1, O0=1
    expect(executor.forward([1])[0]).toBeCloseTo(1, 12)
    // t=1: H0 = 0 + 0.5*1 - 0.25*1 = 0.25, O0 = 0.25
    expect(executor.forward([0])[0]).toBeCloseTo(0.25, 12)

    // mutateLinkWeight does not throw on recurrent links
    child.mutateLinkWeight(rng)

    // splitLink on self-loop preserves DAG safety and recurrence
    await child.splitLink(hidden0, hidden0, hidden1, true, rng)
    expect(child.links.has(toLinkKey(hidden0, hidden0))).toBe(false)
    expect(child.links.has(toLinkKey(hidden0, hidden1))).toBe(true)
    expect(child.links.get(toLinkKey(hidden1, hidden0))?.recurrent).toBe(true)
    const splitPhenotype = createPhenotype(child)
    expect(splitPhenotype.recurrentLinks?.length).toBeGreaterThanOrEqual(1)
    const splitExec = createExecutor(splitPhenotype)
    expect(Number.isFinite(splitExec.forward([1])[0])).toBe(true)
    expect(Number.isFinite(splitExec.forward([0])[0])).toBe(true)

    // mutationRemoveNode clears attached recurrent links cleanly
    const nodeRemoved = child.clone()
    while (nodeRemoved.hiddenNodes.size > 0) {
      nodeRemoved.mutationRemoveNode(rng)
    }
    for (const link of nodeRemoved.links.values()) {
      expect(link.from === hidden0 || link.to === hidden0).toBe(false)
      expect(link.from === hidden1 || link.to === hidden1).toBe(false)
    }
    const cleanPhenotype = createPhenotype(nodeRemoved)
    expect(
      Number.isFinite(createExecutor(cleanPhenotype).forward([1])[0])
    ).toBe(true)
  })

  test('evolves a NEAT population with allowRecurrentLinks to solve 1-tick delayed memory', async () => {
    const rng = createRNG('delayed-memory-neat-v1')

    // Task: output[t] must equal input[t - 1] (for t >= 1) over binary sequences (+1 / -1).
    // Mathematically impossible for any feedforward network!
    const episodes: number[][] = [
      [1, -1, 1, 1, -1, -1, 1, -1, 1, -1, 1, 1],
      [-1, 1, -1, -1, 1, 1, -1, 1, -1, 1, -1, -1],
      [1, 1, -1, 1, -1, 1, 1, -1, -1, 1, -1, 1],
    ]

    const delayedMemoryEnv: Environment<null> = {
      description: { inputs: 1, outputs: 1 },
      isAsync: false,
      evaluate(executor: Executor): number {
        let totalErr = 0
        let totalSteps = 0
        for (const seq of episodes) {
          executor.reset?.()
          for (let t = 0; t < seq.length; t++) {
            const out = executor.forward([seq[t] as number])[0] as number
            if (t >= 1) {
              const target = seq[t - 1] as number
              const diff = out - target
              totalErr += diff * diff
              totalSteps++
            }
          }
        }
        const mse = totalErr / totalSteps
        return 1 / (1 + mse)
      },
      toFactoryOptions: () => null,
    }

    const evaluator = createEvaluator(delayedMemoryEnv)
    const population = createPopulation(
      createReproducer,
      evaluator,
      {
        ...defaultNEATConfigOptions,
        initialLinkProbability: 1,
        initialMutations: 0,
        mutateLinkWeightProbability: 0.9,
        mutateLinkWeightShare: 0.35,
        mutateLinkWeightSize: 1.0,
        mutateBiasProbability: 0.2,
        mutateBiasSize: 0.5,
        addLinkProbability: 0.4,
        addNodeProbability: 0.25,
        removeLinkProbability: 0.02,
        removeNodeProbability: 0.01,
      },
      {
        ...defaultPopulationOptions,
        populationSize: 60,
        speciesTarget: 6,
      },
      {
        ...defaultNEATGenomeOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation: Activation.Tanh,
        allowRecurrentLinks: true,
      }
    )
    await population.start(rng)

    let bestFitness = 0
    let bestHasRecurrent = false
    for (let gen = 0; gen < 120; gen++) {
      await population.evaluate(rng)
      const best = population.best()
      if (
        best !== null &&
        best.fitness !== null &&
        best.fitness > bestFitness
      ) {
        bestFitness = best.fitness
        bestHasRecurrent = false
        for (const link of best.genome.links.values()) {
          if (link.recurrent === true) {
            bestHasRecurrent = true
            break
          }
        }
      }
      if (bestFitness > 0.9) {
        break
      }
      await population.evolve(rng)
    }

    // A memoryless feedforward network can only match the mean (0), giving MSE ≈ 1.0 (fitness ≈ 0.5).
    // With recurrence, the evolved network achieves > 0.9 fitness (MSE < 0.11).
    expect(bestFitness).toBeGreaterThan(0.9)
    expect(bestHasRecurrent).toBe(true)
  })
})
