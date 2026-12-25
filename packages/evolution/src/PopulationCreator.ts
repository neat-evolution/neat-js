import type {
  AlgorithmContext,
  ConfigDataOf,
  ConfigFactoryOptionsOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'

import type { Population } from './Population.ts'
import type { PopulationFactoryOptions } from './PopulationFactoryOptions.ts'
import type { PopulationOptions } from './PopulationOptions.ts'
import type { ReproducerFactory } from './reproducer/ReproducerFactory.ts'

/**
 * Interface for algorithms that can create populations directly.
 *
 * This is separate from the core Algorithm interface because it depends on
 * Population, Evaluator, and other types that would create circular dependencies
 * if placed in @neat-evolution/core.
 */
export interface PopulationCreator<Ctx extends AlgorithmContext> {
  createPopulation: (
    createReproducer: ReproducerFactory<Population<Ctx>>,
    evaluator: Evaluator,
    /** Merged over the algorithm's defaults. */
    config: ConfigFactoryOptionsOf<Ctx> | undefined,
    populationOptions: PopulationOptions,
    genomeOptions: GenomeOptionsOf<Ctx>,
    populationFactoryOptions?: PopulationFactoryOptions<
      ConfigDataOf<Ctx>,
      StateDataOf<Ctx>,
      NodeHiddenDataOf<Ctx>,
      LinkDataOf<Ctx>,
      GenomeFactoryOptionsOf<Ctx>,
      GenomeOptionsOf<Ctx>
    >
  ) => Population<Ctx>
}
