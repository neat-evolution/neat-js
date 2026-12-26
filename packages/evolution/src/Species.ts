import type {
  AlgorithmContext,
  ConfigDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'

import type { Organism } from './Organism.ts'
import type { SpeciesData, SpeciesState } from './SpeciesData.ts'
import type { SpeciesFactoryOptions } from './SpeciesFactoryOptions.ts'
import type { SpeciesOptions } from './SpeciesOptions.ts'

/** A species that no longer improves counts with this share of its fitness. */
const STAGNANT_SHARE = 0.2

/// Collection of similar organisms
// The lock is used to add new organisms without affecting the reproduction of the previous generation.
// It is unlocked after reproduction, which will remove the previous generation and keep the new.
export class Species<Ctx extends AlgorithmContext = AlgorithmContext> {
  public readonly speciesOptions: SpeciesOptions

  // internal state
  public readonly speciesState: SpeciesState

  // organism set
  public organisms: Array<Organism<Ctx>>

  /** The next generation gets plain copies of these. */
  public keepers: ReadonlyArray<Organism<Ctx>> = []

  constructor(
    speciesOptions: SpeciesOptions,
    speciesFactoryOptions?: SpeciesFactoryOptions<Ctx>
  ) {
    this.speciesOptions = speciesOptions
    const speciesState = speciesFactoryOptions?.speciesState
    this.speciesState = {
      currentAge: speciesState?.currentAge ?? 0,
      bestFitness: speciesState?.bestFitness ?? 0,
      lifetimeBestFitness: speciesState?.lifetimeBestFitness ?? null,
      lastImprovement: speciesState?.lastImprovement ?? 0,
      offsprings: speciesState?.offsprings ?? 0,
      elites: speciesState?.elites ?? 0,
      extinct: speciesState?.extinct ?? false,
      locked: speciesState?.locked ?? false,
      lockedOrganisms: speciesState?.lockedOrganisms ?? 0,
    }
    this.organisms = speciesFactoryOptions?.organisms ?? []
  }

  public get extinct(): boolean {
    return this.speciesState.extinct
  }

  public set extinct(value: boolean) {
    this.speciesState.extinct = value
  }

  public get bestFitness(): number {
    return this.speciesState.bestFitness
  }

  public get elites(): number {
    return this.speciesState.elites
  }

  public set elites(value: number) {
    this.speciesState.elites = value
  }

  public get offsprings(): number {
    return this.speciesState.offsprings
  }

  public set offsprings(value: number) {
    this.speciesState.offsprings = value
  }

  /// Determine wether a new organism is compatible
  isCompatible(other: Organism<Ctx>, threshold: number): boolean {
    const organism = this.organisms[0]
    if (organism != null) {
      return organism.distance(other) < threshold
    }
    return true // All organisms are compatible if the species is empty
  }

  /// Add an organism
  push(individual: Organism<Ctx>): void {
    this.organisms.push(individual)
  }

  /// Number of organisms. Adheres to lock.
  get size(): number {
    if (this.speciesState.locked) {
      return this.speciesState.lockedOrganisms
    } else {
      return this.organisms.length
    }
  }

  /// Iterate organisms. Adheres to lock.
  *organismValues(): Generator<Organism<Ctx>, void, void> {
    const size = this.size
    for (let i = 0; i < size; i++) {
      const organism = this.organisms[i]
      if (organism == null) {
        throw new Error('Organism is null')
      }
      yield organism
    }
  }

  /// Enumerate organisms. Adheres to lock.
  *organismEntries(): Generator<
    [index: number, organism: Organism<Ctx>],
    void,
    void
  > {
    const size = this.size
    for (let i = 0; i < size; i++) {
      const organism = this.organisms[i]
      if (organism == null) {
        throw new Error('Organism is null')
      }
      yield [i, organism]
    }
  }

  /// Get random organism. Adheres to lock.
  randomOrganism(rng: RNG): Organism<Ctx> | null {
    const randomIndex = rng.genIntRange(0, this.size)
    let i = 0
    for (const organism of this.organismValues()) {
      if (i === randomIndex) {
        return organism
      }
      i++
    }
    return null
  }

  adjustFitness(): void {
    if (this.speciesState.locked) {
      throw new Error('Species is locked.')
    }

    const isStagnant =
      this.speciesState.currentAge - this.speciesState.lastImprovement >
      this.speciesOptions.dropoffAge
    const size = this.organisms.length

    for (const organism of this.organisms.values()) {
      let adjustedFitness = organism.fitness
      if (adjustedFitness == null) {
        throw new Error('Organism fitness is null')
      }

      if (isStagnant) {
        adjustedFitness *= STAGNANT_SHARE
      }

      // Share fitness within species
      adjustedFitness /= size

      // Avoid zero fitness
      if (adjustedFitness <= 0.0 || !Number.isFinite(adjustedFitness)) {
        adjustedFitness = 0.0001
      }

      organism.adjustedFitness = adjustedFitness
    }

    // Best first
    this.organisms.sort((a, b) => (b.fitness ?? 0) - (a.fitness ?? 0))

    // Update best fitness and last improvement if currently best in lifetime
    this.speciesState.bestFitness = this.organisms[0]?.fitness ?? 0.0
    if (
      this.speciesState.lifetimeBestFitness == null ||
      this.speciesState.bestFitness > this.speciesState.lifetimeBestFitness
    ) {
      this.speciesState.lifetimeBestFitness = this.speciesState.bestFitness
      this.speciesState.lastImprovement = this.speciesState.currentAge
    }
  }

  /** Set these aside for plain copies, out of the places for children. */
  keep(organisms: ReadonlyArray<Organism<Ctx>>): void {
    this.keepers = organisms
    this.elites = organisms.length
    this.offsprings -= organisms.length
  }

  // Retain only the best individuals
  retainBest(): void {
    if (this.speciesState.locked) throw new Error('Species is locked.')

    const newSize = Math.round(
      this.organisms.length * this.speciesOptions.survivalRatio
    )
    const truncateSize = Math.max(
      Math.max(newSize, this.speciesState.elites),
      2
    )

    // Assumes the individuals are sorted in descending fitness order
    // Keep a minimum of two individuals for sexual reproduction
    this.organisms.splice(truncateSize)
  }

  lock(): void {
    if (this.speciesState.locked) {
      throw new Error('Species is already locked.')
    }

    this.speciesState.lockedOrganisms = this.organisms.length
    this.speciesState.locked = true
  }

  age(): void {
    this.lock()
    this.speciesState.currentAge++
  }

  // Remove all the locked organisms (the old generation), and retain the organisms pushed after lock (next generation)
  removeOld(): void {
    if (!this.speciesState.locked) {
      throw new Error('Species is not locked.')
    }

    this.speciesState.locked = false
    this.keepers = []

    if (this.speciesState.lockedOrganisms < this.organisms.length) {
      this.organisms.splice(0, this.speciesState.lockedOrganisms)
    } else {
      // No new individuals were added, species is now extinct
      this.organisms.splice(1)
      this.speciesState.extinct = true
    }
  }

  calculateOffsprings(avgFitness: number): void {
    if (this.speciesState.locked) {
      throw new Error('Species is locked.')
    }

    this.speciesState.offsprings = 0
    for (const organism of this.organisms) {
      if (organism.adjustedFitness == null) {
        throw new Error('Organism adjusted fitness is null')
      }
      this.speciesState.offsprings += organism.adjustedFitness / avgFitness
    }
  }

  tournamentSelect(k: number, rng: RNG): Organism<Ctx> | null {
    let best: Organism<Ctx> | null = null
    let bestFitness: number | null = null

    for (let i = 0; i < k; i++) {
      const organism = this.randomOrganism(rng)
      const fitness = organism?.fitness ?? null
      if (
        best === null ||
        (bestFitness === null && fitness !== null) ||
        (bestFitness !== null && fitness !== null && fitness > bestFitness)
      ) {
        best = organism
        bestFitness = fitness
      }
    }

    return best
  }

  toJSON(): SpeciesData<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  > {
    const config = this.organisms[0]?.genome.config.toJSON() ?? null
    const state = this.organisms[0]?.genome.state.toJSON() ?? null
    const genomeOptions = this.organisms[0]?.genome.genomeOptions ?? null
    return {
      // species state
      speciesOptions: this.speciesOptions,
      speciesState: this.speciesState,

      // to recreate the genomes
      config,
      state,
      genomeOptions,

      // to recreate the organisms
      organisms: this.organisms.map((organism) => {
        return {
          organismState: organism.toFactoryOptions(),
          genome: organism.genome.toFactoryOptions(),
        }
      }),
    }
  }

  toFactoryOptions(): SpeciesFactoryOptions<Ctx> {
    return {
      speciesState: this.speciesState,
      organisms: this.organisms,
    }
  }
}
