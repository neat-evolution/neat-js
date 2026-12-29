import {
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import {
  createEvaluationTransaction,
  type Evaluator,
} from '@neat-evolution/evaluator'
import {
  breed,
  copyElites,
  defaultPopulationOptions,
  type Organism,
} from '@neat-evolution/evolution'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createPopulation,
  createState,
  defaultCPPNGenomeOptions,
  type CPPNGenome,
  type CPPNGenomeOptions,
  type CPPNReproducerFactory,
} from '../src/index.ts'

describe('CPPN 1-tick recurrence', () => {
  test('mutationAddLink creates recurrent output->output links on dense 34x4 CPPN', async () => {
    const rng = createRNG('cppn-dense-34x4-add-link')
    const config = createConfig({
      neat: {
        ...defaultNEATConfigOptions,
        initialLinkProbability: 1.0,
        addLinkProbability: 0.1,
        addNodeProbability: 0.03,
      },
    })
    const state = createState()
    const genomeOptions: CPPNGenomeOptions = {
      ...defaultCPPNGenomeOptions,
      allowRecurrentLinks: true,
    }
    const genome = createGenome(config, state, genomeOptions, {
      inputs: 34,
      outputs: 4,
    })
    await genome.connect(rng)
    expect(genome.links.size).toBe(136)

    for (let i = 0; i < 20; i++) {
      await genome.mutationAddLink(rng)
    }

    // All 16 output->output links should be added: 6 acyclic feedforward + 10 recurrent.
    expect(genome.links.size).toBe(152)
    let recurrentCount = 0
    for (const link of genome.links.values()) {
      if (link.recurrent === true) recurrentCount++
    }
    expect(recurrentCount).toBe(10)

    const phenotype = createPhenotype(genome)
    expect(phenotype.recurrentLinks).toHaveLength(10)
    const executor = createExecutor(phenotype)
    const input = new Float64Array(34).fill(0.5)
    const out1 = executor.forward(input)
    const out2 = executor.forward(input)
    expect(Array.from(out2)).not.toEqual(Array.from(out1))
  })

  test('splitLink with reused hidden node does not introduce a cycle into connections', async () => {
    const rng = createRNG('cppn-split-reuse')
    const config = createConfig({
      neat: {
        ...defaultNEATConfigOptions,
        initialLinkProbability: 0,
      },
    })
    const state = createState()
    const genomeOptions: CPPNGenomeOptions = {
      ...defaultCPPNGenomeOptions,
      allowRecurrentLinks: true,
    }
    const genome = createGenome(config, state, genomeOptions, {
      inputs: 1,
      outputs: 1,
    })
    const i0 = toNodeKey(NodeType.Input, 0)
    const o0 = toNodeKey(NodeType.Output, 0)
    const h0 = await state.neat().getSplitInnovation(i0, o0)
    const h1 = await state.neat().getSplitInnovation(i0, o0)
    expect(h1).toBe(h0)

    const link = genome.createLink(
      {
        from: i0,
        to: o0,
        weight: 1.0,
        innovation: await state.neat().getConnectInnovation(i0, o0),
      },
      null,
      null
    )
    genome.insertLink(link, true)
    // Add a reverse feedforward path h0 -> i0 isn't typical, so use o0 -> h0 -> h2.
    await genome.splitLink(i0, o0, h0, undefined, rng)
    // Now add feedforward edge o0 -> h2 and split h2 -> i0? Even simpler:
    // directly add a feedforward link h0 -> o0, split another link reusing h0
    // where h0 already has a path to the source.
    const l2 = genome.createLink(
      {
        from: o0,
        to: h0,
        weight: 0.5,
        innovation: await state.neat().getConnectInnovation(o0, h0),
      },
      null,
      null
    )
    genome.insertLink(l2, false)
    // o0 -> h0 creates cycle h0 -> o0 -> h0, so it must be marked recurrent, not in connections.
    expect(genome.links.get(toLinkKey(o0, h0))?.recurrent).toBe(true)
    expect(genome.connections.hasConnection(o0, h0)).toBe(false)
  })

  test('evolves dense 34x4 CPPN population with allowRecurrentLinks and JSON round-trip', async () => {
    const rng = createRNG('cppn-dense-34x4-evolve-50')
    const input = new Float64Array(34).fill(0.5)

    const env: Environment<null> = {
      description: { inputs: 34, outputs: 4 },
      isAsync: false,
      evaluate(executor): number {
        executor.reset?.()
        const o1 = executor.forward(input)
        const o2 = executor.forward(input)
        let diff = 0
        for (let k = 0; k < 4; k++) {
          diff += Math.abs((o2[k] ?? 0) - (o1[k] ?? 0))
        }
        return Math.min(diff, 10)
      },
      toFactoryOptions: () => null,
    }

    const evaluator: Evaluator<null> = {
      environment: env,
      evaluate: (entries) =>
        createEvaluationTransaction({
          async *results() {
            for (const [species, organism, genome] of entries) {
              const cppnGenome =
                genome as unknown as CPPNGenome<CPPNGenomeOptions>
              // Simulate worker boundary JSON serialization/hydration.
              const serialized = JSON.parse(
                JSON.stringify(cppnGenome.toFactoryOptions())
              )
              const hydrated = createGenome(
                cppnGenome.config,
                cppnGenome.state,
                cppnGenome.genomeOptions,
                cppnGenome.initConfig,
                serialized
              )
              const phenotype = createPhenotype(hydrated)
              const executor = createExecutor(phenotype)
              yield [species, organism, env.evaluate(executor)]
            }
          },
          onCommit() {},
          onAbort() {},
        }),
    }

    const createReproducer: CPPNReproducerFactory = (population) => ({
      copyElites: async (speciesIds) =>
        copyElites(population, speciesIds) as unknown as Organism[],
      reproduce: async (speciesIds, repRng) => {
        const children = breed(population, speciesIds, repRng)
        for (const { organism, mutationRNG } of children) {
          await organism.mutate(mutationRNG)
        }
        return children.map(({ organism }) => organism) as unknown as Organism[]
      },
    })

    const population = createPopulation(
      createReproducer,
      evaluator,
      {
        ...defaultNEATConfigOptions,
        initialLinkProbability: 1.0,
        initialMutations: 0,
        addLinkProbability: 0.1,
        addNodeProbability: 0.03,
        removeLinkProbability: 0.02,
        removeNodeProbability: 0.01,
        mutateLinkWeightProbability: 0.8,
      },
      {
        ...defaultPopulationOptions,
        populationSize: 40,
      },
      {
        ...defaultCPPNGenomeOptions,
        allowRecurrentLinks: true,
      }
    )

    await population.start(rng)
    for (let gen = 0; gen < 50; gen++) {
      await population.evaluate(rng)
      await population.evolve(rng)
    }
    await population.evaluate(rng)

    const best = population.best()
    expect(best).not.toBeNull()
    if (best === null) return

    let bestRecurrent = 0
    for (const link of best.genome.links.values()) {
      if (link.recurrent === true) bestRecurrent++
    }
    expect(bestRecurrent).toBeGreaterThanOrEqual(1)
    expect(best.fitness ?? 0).toBeGreaterThan(0)
  })
})
