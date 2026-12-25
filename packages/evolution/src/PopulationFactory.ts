import type {
  AlgorithmContext,
  ConfigDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  LinkDataOf,
  NEATConfigOptions,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'

import type { Population } from './Population.ts'
import type { PopulationFactoryOptions } from './PopulationFactoryOptions.ts'
import type { PopulationOptions } from './PopulationOptions.ts'
import type { ReproducerFactory } from './reproducer/ReproducerFactory.ts'

export type PopulationFactory<Ctx extends AlgorithmContext> = (
  createReproducer: ReproducerFactory<Population<Ctx>>,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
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
