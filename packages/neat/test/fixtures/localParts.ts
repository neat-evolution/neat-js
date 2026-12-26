import type { Environment } from '@neat-evolution/environment'
import {
  createEvaluationTransaction,
  type Evaluator,
} from '@neat-evolution/evaluator'
import { breed, copyElites, type Organism } from '@neat-evolution/evolution'
import { createExecutor } from '@neat-evolution/executor'

import {
  createPhenotype,
  type NEATGenome,
  type NEATReproducerFactory,
} from '../../src/index.ts'

// What a population needs to live in a test. An app uses `EvolutionSession`.

/** Scores each genome alone. */
export const createEvaluator = <EFO>(
  environment: Environment<EFO>
): Evaluator<EFO> => ({
  environment,
  evaluate: (entries) =>
    createEvaluationTransaction({
      async *results() {
        for (const [species, organism, genome] of entries) {
          const phenotype = createPhenotype(genome as unknown as NEATGenome)
          const executor = createExecutor(phenotype)
          yield [species, organism, environment.evaluate(executor)]
        }
      },
      onCommit() {},
      onAbort() {},
    }),
})

/** Breeds in this thread, one child after the other. */
export const createReproducer: NEATReproducerFactory = (population) => ({
  copyElites: async (speciesIds) =>
    copyElites(population, speciesIds) as unknown as Organism[],
  reproduce: async (speciesIds, rng) => {
    const children = breed(population, speciesIds, rng)
    for (const { organism, mutationRNG } of children) {
      await organism.mutate(mutationRNG)
    }
    return children.map(({ organism }) => organism) as unknown as Organism[]
  },
})
