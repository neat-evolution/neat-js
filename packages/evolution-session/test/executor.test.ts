import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import { createStepByStepExecutor } from '../../executor/test/reference/createStepByStepExecutor.ts'
import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import { EvolutionSession } from '../src/index.ts'

const inputs = 6
const outputs = 5
const generations = 6

/** Networks that grow fast, lose links again and have many biases. */
const mutations = {
  addNodeProbability: 0.8,
  addLinkProbability: 0.4,
  removeLinkProbability: 0.05,
  mutateBiasProbability: 0.5,
}
const settings: Record<AlgorithmName, { config: object; genome: object }> = {
  NEAT: { config: { neat: mutations }, genome: {} },
  CPPN: { config: { neat: mutations }, genome: {} },
  HyperNEAT: {
    config: { neat: mutations },
    genome: { hiddenLayerSizes: [5, 4] },
  },
  'ES-HyperNEAT': { config: { neat: mutations }, genome: {} },
  'DES-HyperNEAT': {
    config: { cppn: mutations },
    genome: {
      initialSearchDepth: 2,
      maxSearchDepth: 3,
      maxOutgoing: 4,
      useBias: true,
      maxOutputSubstrateDepth: 1,
    },
  },
}
const outputActivations = [
  Activation.Sigmoid,
  Activation.Softmax,
  [
    [2, Activation.Softmax],
    [2, Activation.Softmax],
    [1, Activation.Tanh],
  ],
]

/** All networks of a small run, in which chance decides who has children. */
async function evolveNetworks(
  name: AlgorithmName,
  outputActivation: (typeof outputActivations)[number]
): Promise<Phenotype[]> {
  const algorithm = algorithms[name]
  const networks: Phenotype[] = []
  const session: EvolutionSession = new EvolutionSession({
    algorithm,
    seed: `${name} ${String(outputActivation)}`,
    environment: {
      description: { inputs, outputs },
      isAsync: false,
      toFactoryOptions: () => null,
      evaluate: (_, context) => context?.rng.gen() ?? 0,
    },
    config: settings[name].config,
    genomeOptions: {
      ...settings[name].genome,
      ...(name === 'CPPN'
        ? { standaloneOutputActivation: outputActivation }
        : { outputActivation }),
    },
    population: { populationSize: 20 },
    onGeneration: () => {
      for (const { genome } of session.population?.organismValues() ?? []) {
        networks.push(algorithm.createPhenotype(genome))
      }
    },
  })
  await session.evolve({ generations })
  return networks
}

/** The same network with weights so large that its signals overflow. */
const withHugeWeights = (phenotype: Phenotype): Phenotype => ({
  ...phenotype,
  actions: phenotype.actions.map((action): PhenotypeAction =>
    action[0] === PhenotypeActionType.Link
      ? [action[0], action[1], action[2], action[3] * 1e200]
      : action
  ),
})

const isLink = ([type]: PhenotypeAction) => type === PhenotypeActionType.Link

test.each(Object.keys(algorithms) as AlgorithmName[])(
  'networks of %s give the same outputs as step by step, to the last bit',
  async (name) => {
    const rng = createRNG('inputs')
    const batch = Array.from({ length: 6 }, () =>
      Array.from({ length: inputs }, () => rng.gen() * 4 - 2)
    )
    let links = 0
    let hiddenNodes = 0
    for (const outputActivation of outputActivations) {
      for (const network of await evolveNetworks(name, outputActivation)) {
        links += network.actions.filter(isLink).length
        hiddenNodes += network.length - inputs - outputs
        for (const phenotype of [network, withHugeWeights(network)]) {
          const expected = createStepByStepExecutor(phenotype)
          const executor = createExecutor(phenotype)
          // `toStrictEqual` tells the smallest difference, and 0 from -0.
          expect(executor.forwardBatch(batch)).toStrictEqual(
            expected.forwardBatch(batch)
          )
          const buffer = new Float64Array(outputs)
          expect(executor.forwardInto?.(batch[0] ?? [], buffer)).toBe(buffer)
          expect(buffer).toStrictEqual(expected.forward(batch[0] ?? []))
        }
      }
    }
    const networks = outputActivations.length * generations * 20
    expect(links / networks).toBeGreaterThan(5)
    expect(hiddenNodes / networks).toBeGreaterThan(1)
  },
  30_000
)
