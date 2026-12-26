import type {
  AlgorithmContext,
  ConfigDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  GenomeTypeOf,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'

import type { OrganismData } from './OrganismData.ts'
import type { OrganismFactoryOptions } from './OrganismFactoryOptions.ts'
import type { ScoreRecord } from './ScoreRecord.ts'

export class Organism<Ctx extends AlgorithmContext = AlgorithmContext> {
  public readonly genome: GenomeTypeOf<Ctx>
  public readonly generation: number

  public fitness: number | null
  public adjustedFitness: number | null
  /** All its scores, in a population with `heroes`. */
  public record: ScoreRecord | undefined

  constructor(
    genome: GenomeTypeOf<Ctx>,
    generation?: number,
    organismFactoryOptions?: Omit<OrganismFactoryOptions, 'generation'>
  ) {
    this.genome = genome
    this.generation = generation ?? 0
    this.fitness = organismFactoryOptions?.fitness ?? null
    this.adjustedFitness = organismFactoryOptions?.adjustedFitness ?? null
    this.record = organismFactoryOptions?.record
  }

  // Breed organism with other organism
  crossover(other: Organism<Ctx>, rng: RNG): Organism<Ctx> {
    return new Organism<Ctx>(
      this.genome.crossover(
        other.genome,
        // FIXME: is it correct to cast to zero here?
        this.fitness ?? 0,
        other.fitness ?? 0,
        rng
      ),
      this.generation + 1
    )
  }

  // Mutate organism
  async mutate(rng: RNG): Promise<void> {
    await this.genome.mutate(rng)
  }

  // Genetic distance to other organism
  distance(other: Organism<Ctx>): number {
    return this.genome.distance(other.genome)
  }

  // Produce an elite for the next generation
  asElite(): Organism<Ctx> {
    return new Organism<Ctx>(this.genome.clone(), this.generation + 1)
  }

  toJSON(): OrganismData<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  > {
    return {
      genome: this.genome.toJSON(),
      organismState: this.toFactoryOptions(),
    }
  }

  toFactoryOptions(): OrganismFactoryOptions {
    return {
      generation: this.generation,
      fitness: this.fitness,
      adjustedFitness: this.adjustedFitness,
      ...(this.record != null ? { record: this.record } : {}),
    }
  }
}
