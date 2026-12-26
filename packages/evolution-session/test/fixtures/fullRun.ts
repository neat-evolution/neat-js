import { Activation } from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import { hashString } from '@neat-evolution/utils'

import { type AlgorithmName, algorithms } from '../../src/algorithms.ts'
import {
  EvolutionSession,
  type EvolutionSessionOptions,
} from '../../src/index.ts'

/** Says whether two numbers have the same sign. Each evaluation asks other questions. */
export const createEnvironment = (): Environment<null> => ({
  description: { inputs: 2, outputs: 2 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor, context) => {
    const rng = context?.rng
    if (rng == null) throw new Error('Expected seeded random numbers')
    let fitness = 0
    for (let i = 0; i < 8; i++) {
      const x = rng.gen() * 2 - 1
      const y = rng.gen() * 2 - 1
      fitness += executor.forward([x, y])[x * y > 0 ? 0 : 1] ?? 0
    }
    return fitness / 8
  },
})

/** Settings that use what the defaults leave off. */
const otherMutations = {
  initialLinkProbability: 0.5,
  initialMutations: 30,
  addNodeProbability: 0.2,
  removeLinkProbability: 0.05,
  removeNodeProbability: 0.05,
}
const otherPopulation = {
  speciesTarget: 3,
  survivalRatio: 0.4,
  tournamentSize: 3,
  asexualReproductionProbability: 0.5,
  interspeciesReproductionProbability: 0.2,
  elites: 2,
  dropoffAge: 2,
}
const coarseSearch = {
  initialSearchDepth: 3,
  maxSearchDepth: 4,
  iterationLevel: 1,
  maxDiscoveries: 40,
  maxOutgoing: 4,
}
const otherGenomes: Record<AlgorithmName, object> = {
  NEAT: {
    hiddenActivation: Activation.GELU,
    outputActivation: Activation.Softmax,
  },
  CPPN: { standaloneOutputActivation: Activation.Softmax },
  HyperNEAT: {
    hiddenLayerSizes: [4, 3],
    hiddenActivation: Activation.Tanh,
    weightThreshold: 0.3,
  },
  'ES-HyperNEAT': {
    ...coarseSearch,
    outputConfig: [
      [0.125, 0.125],
      [-0.5, 0.7],
    ],
  },
  'DES-HyperNEAT': {
    ...coarseSearch,
    inputConfig: 'separate',
    outputConfig: 'separate',
    maxInputSubstrateDepth: 1,
    maxOutputSubstrateDepth: 1,
    mutateAllComponents: false,
    enableIdentityMapping: false,
    useBias: true,
  },
}

const settings = {
  'the defaults': () => ({}),
  'other settings': (name: AlgorithmName) => ({
    config: {
      neat: otherMutations,
      ...(name === 'DES-HyperNEAT' ? { cppn: otherMutations } : {}),
    },
    population: otherPopulation,
    genomeOptions: otherGenomes[name],
  }),
}

export type SettingsName = keyof typeof settings

export const fullRuns = (Object.keys(algorithms) as AlgorithmName[]).flatMap(
  (name) =>
    (Object.keys(settings) as SettingsName[]).map(
      (which): [AlgorithmName, SettingsName] => [name, which]
    )
)

/** Processors round the last digit of `Math.exp` and others differently, and scores inherit that. */
const round = (score: number): string => score.toPrecision(10)

/** Runs an evolution and describes each generation in a line. The hash covers every network. */
export async function describeRun(
  name: AlgorithmName,
  which: SettingsName,
  options: Partial<EvolutionSessionOptions> = {}
): Promise<string[]> {
  const lines: string[] = []
  const { population, ...others }: Partial<EvolutionSessionOptions> =
    settings[which](name)
  const session: EvolutionSession = new EvolutionSession({
    algorithm: algorithms[name],
    environment: createEnvironment(),
    seed: 'full run',
    population: { populationSize: 24, ...population },
    ...others,
    ...options,
    onGeneration: ({ number, champion, species }) => {
      const organisms = Array.from(session.population?.organismValues() ?? [])
      const sum = (value: (organism: (typeof organisms)[number]) => number) =>
        organisms.reduce((total, organism) => total + value(organism), 0)
      const average = sum(({ fitness }) => fitness ?? NaN) / organisms.length
      const networks = organisms.map(({ genome }) => genome.toFactoryOptions())
      lines.push(
        [
          `${number}: best ${round(champion.fitness)}`,
          `average ${round(average)}`,
          `species ${species}`,
          `links ${sum(({ genome }) => genome.links.size)}`,
          `hidden nodes ${sum(({ genome }) => genome.hiddenNodes.size)}`,
          `networks #${hashString(JSON.stringify(networks)).toString(36)}`,
        ].join(', ')
      )
    },
  })
  await session.evolve({ generations: 8 })
  return lines
}
