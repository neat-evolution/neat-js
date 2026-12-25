import type {
  Algorithm,
  AlgorithmContext,
  AnyErasedGenome,
  GenomeTypeOf,
  InitConfig,
} from '@neat-evolution/core'
import { createExecutor, type StaticExecutor } from '@neat-evolution/executor'

/** One genome with the settings it needs, as plain data. */
export interface SavedGenome {
  config: unknown
  genomeOptions: unknown
  initConfig: InitConfig
  factoryOptions: unknown
}

/** The best network of one generation, as plain data that can be stored. */
export interface Champion {
  /** The id of the algorithm that made it. */
  algorithm: string
  generation: number
  fitness: number
  genome: SavedGenome
}

export function saveGenome(genome: AnyErasedGenome): SavedGenome {
  return structuredClone({
    config: genome.config.toJSON(),
    genomeOptions: genome.genomeOptions,
    initConfig: genome.initConfig,
    factoryOptions: genome.toFactoryOptions(),
  })
}

export function loadGenome<Ctx extends AlgorithmContext>(
  algorithm: Algorithm<Ctx>,
  saved: SavedGenome
): GenomeTypeOf<Ctx> {
  const { config, genomeOptions, initConfig, factoryOptions } =
    structuredClone(saved)
  return algorithm.createGenome(
    algorithm.createConfig(config as never),
    algorithm.createState(),
    genomeOptions as never,
    initConfig,
    factoryOptions as never
  )
}

/** Turns a champion, fresh or loaded from storage, into a network that runs. */
export function championExecutor<Ctx extends AlgorithmContext>(
  algorithm: Algorithm<Ctx>,
  champion: Champion
): StaticExecutor {
  if (champion.algorithm !== algorithm.id) {
    throw new Error(
      `This champion was made by ${champion.algorithm}, not by ${algorithm.id}`
    )
  }
  return createExecutor(
    algorithm.createPhenotype(loadGenome(algorithm, champion.genome))
  )
}
