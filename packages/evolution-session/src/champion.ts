import type {
  Algorithm,
  AlgorithmContext,
  AnyErasedGenome,
  GenomeTypeOf,
  InitConfig,
} from '@neat-evolution/core'
import { createExecutor, type StaticExecutor } from '@neat-evolution/executor'

/**
 * Raise this when a genome saved by the last release would load as another network, because its
 * format or the calculation changed. Older genomes and checkpoints are then refused, not converted.
 * Then run `node packages/evolution-session/test/fixtures/saveChampions.ts`.
 */
export const GENOME_VERSION = 1

/** One genome with the settings it needs, as plain data. */
export interface SavedGenome {
  /** The `GENOME_VERSION` of the release that saved it. */
  version: number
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

/** A network that proved itself in several generations. The option `population.heroes` keeps them. */
export interface Hero extends Champion {
  /** The generation in which it was new. */
  generation: number
  /**
   * How good it is likely to be: the average of its scores, pulled towards the usual score of new
   * networks while there are few of them. So it is not too high because of luck.
   */
  fitness: number
  /** How many scores that is made of. It gets one more in each generation. */
  scores: number
}

export function saveGenome(genome: AnyErasedGenome): SavedGenome {
  return structuredClone({
    version: GENOME_VERSION,
    config: genome.config.toJSON(),
    genomeOptions: genome.genomeOptions,
    initConfig: genome.initConfig,
    factoryOptions: genome.toFactoryOptions(),
  })
}

/** Why this release cannot read a saved genome, or `undefined` when it can. */
export function explainGenomeVersion(saved: SavedGenome): string | undefined {
  // An app may have stored it with an older release, so the type proves nothing.
  const { version }: { version?: unknown } = saved
  if (version === GENOME_VERSION) return undefined
  const found =
    version === undefined ? 'no version' : `version ${JSON.stringify(version)}`
  return `The saved genome has ${found}. This release reads version ${GENOME_VERSION}.`
}

/** Throws when another version saved the genome. */
export function loadGenome<Ctx extends AlgorithmContext>(
  algorithm: Algorithm<Ctx>,
  saved: SavedGenome
): GenomeTypeOf<Ctx> {
  const problem = explainGenomeVersion(saved)
  if (problem != null) {
    throw new Error(`${problem} Evolve a new one.`)
  }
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

/**
 * Turns a champion, fresh or loaded from storage, into a network that runs. Throws when another
 * algorithm made it, or when another version of this library saved it.
 */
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
