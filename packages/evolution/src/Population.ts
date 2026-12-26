import type {
  Algorithm,
  AlgorithmContext,
  ConfigDataOf,
  ConfigTypeOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  InitConfig,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
  StateTypeOf,
} from '@neat-evolution/core'
import type { Evaluator, GenomeEntry } from '@neat-evolution/evaluator'
import type { RNG } from '@neat-evolution/utils'
import QuickLRU from 'quick-lru'

import { Organism } from './Organism.ts'
import type { OrganismFactoryOptions } from './OrganismFactoryOptions.ts'
import type { PopulationData } from './PopulationData.ts'
import {
  type PopulationDataSpecies,
  type PopulationDataSpeciesEntry,
  type PopulationFactoryOptions,
  toPopulationDataSpecies,
} from './PopulationFactoryOptions.ts'
import type { PopulationOptions } from './PopulationOptions.ts'
import type { Reproducer } from './reproducer/Reproducer.ts'
import type { ReproducerFactory } from './reproducer/ReproducerFactory.ts'
import {
  addScore,
  createSkillEstimate,
  followUsualScore,
  hasLuck,
  type ScoreRecord,
  type UsualScore,
} from './ScoreRecord.ts'
import { Species } from './Species.ts'
import type { SpeciesFactoryOptions } from './SpeciesFactoryOptions.ts'

const FIRST_SPECIATION_THRESHOLD = 0.8
const SPECIATION_THRESHOLD_STEP = 0.05

/** A network that stayed because of all its scores. */
export interface HeroOrganism<Ctx extends AlgorithmContext = AlgorithmContext> {
  organism: Organism<Ctx>
  record: ScoreRecord
  /** How good it is likely to be, without the luck in its scores. */
  skill: number
}

/** A population of an older checkpoint has only the last scores. */
const recordOf = ({
  record,
  fitness,
}: Pick<Organism, 'record' | 'fitness'>): ScoreRecord =>
  record ?? addScore(undefined, fitness ?? 0)

export class Population<Ctx extends AlgorithmContext = AlgorithmContext> {
  public readonly evaluator: Evaluator
  public readonly reproducer: Reproducer
  public readonly algorithm: Algorithm<Ctx>
  public readonly configProvider: ConfigTypeOf<Ctx>
  public readonly stateProvider: StateTypeOf<Ctx>

  public readonly species: Map<number, Species<Ctx>>

  public readonly extinctSpecies: Map<number, Species<Ctx>>

  private nextId: number

  public readonly populationOptions: Readonly<PopulationOptions>
  /** Genomes that differ by less than this share a species. It moves towards `speciesTarget`. */
  public speciationThreshold: number
  /** What new networks score, without the ups and downs of single generations. Only with `heroes`. */
  private usualScore: UsualScore | undefined
  public readonly genomeOptions: GenomeOptionsOf<Ctx>
  public readonly initConfig: InitConfig

  constructor(
    createReproducer: ReproducerFactory<Population<Ctx>>,
    evaluator: Evaluator,
    algorithm: Algorithm<Ctx>,
    configProvider: ConfigTypeOf<Ctx>,
    populationOptions: PopulationOptions,
    genomeOptions: GenomeOptionsOf<Ctx>,
    initConfig: InitConfig,
    populationFactoryOptions?: PopulationFactoryOptions<
      ConfigDataOf<Ctx>,
      StateDataOf<Ctx>,
      NodeHiddenDataOf<Ctx>,
      LinkDataOf<Ctx>,
      GenomeFactoryOptionsOf<Ctx>,
      GenomeOptionsOf<Ctx>
    >
  ) {
    this.evaluator = evaluator
    this.algorithm = algorithm
    this.configProvider = configProvider
    this.stateProvider = algorithm.createState(populationFactoryOptions?.state)

    this.species = new Map<number, Species<Ctx>>()

    this.extinctSpecies = new QuickLRU({ maxSize: 1000 })
    this.nextId = populationFactoryOptions?.nextId ?? 0

    this.populationOptions = { ...populationOptions }
    this.speciationThreshold =
      populationFactoryOptions?.speciationThreshold ??
      FIRST_SPECIATION_THRESHOLD
    this.usualScore = populationFactoryOptions?.usualScore
    this.genomeOptions = genomeOptions
    this.initConfig = initConfig

    if (populationFactoryOptions != null) {
      const hydrateOrganism = (
        genomeFactoryOptions: GenomeFactoryOptionsOf<Ctx>,
        organismFactoryOptions: OrganismFactoryOptions
      ): Organism<Ctx> => {
        const genome = algorithm.createGenome(
          configProvider,
          this.stateProvider,
          this.genomeOptions,
          initConfig,
          genomeFactoryOptions
        )
        const organism = new Organism<Ctx>(
          genome,
          organismFactoryOptions.generation,
          organismFactoryOptions
        )
        return organism
      }
      const hydrateSpecies = (
        speciesMap: Map<number, Species<Ctx>>,
        id: number,
        speciesData: PopulationDataSpecies<
          ConfigDataOf<Ctx>,
          StateDataOf<Ctx>,
          NodeHiddenDataOf<Ctx>,
          LinkDataOf<Ctx>,
          GenomeFactoryOptionsOf<Ctx>,
          GenomeOptionsOf<Ctx>
        >
      ) => {
        const organisms: Array<Organism<Ctx>> = []
        for (const {
          genome: genomeFactoryOptions,
          organismState: organismFactoryOptions,
        } of speciesData.organisms) {
          organisms.push(
            hydrateOrganism(genomeFactoryOptions, organismFactoryOptions)
          )
        }
        const speciesFactoryOptions: SpeciesFactoryOptions<Ctx> = {
          organisms,
          speciesState: speciesData.speciesState,
        }
        speciesMap.set(
          id,
          new Species(this.populationOptions, speciesFactoryOptions)
        )
      }
      for (const [id, speciesData] of populationFactoryOptions.species) {
        hydrateSpecies(this.species, id, speciesData)
      }
      for (const [id, speciesData] of populationFactoryOptions.extinctSpecies) {
        hydrateSpecies(this.extinctSpecies, id, speciesData)
      }
    } else {
      for (let i = 0; i < this.populationOptions.populationSize; i++) {
        const genome = algorithm.createGenome(
          configProvider,
          this.stateProvider,
          this.genomeOptions,
          this.initConfig
        )
        this.push(new Organism<Ctx>(genome), false)
      }
    }

    // Must be last
    this.reproducer = createReproducer(this)
  }

  /// Add organism to population
  push(organism: Organism<Ctx>, lockNew: boolean): void {
    let species = this.compatibleSpecies(organism)
    if (species != null) {
      species.push(organism)
    } else {
      // New organism is not compatible with any existing species, create a new one
      species = new Species<Ctx>(this.populationOptions)
      // During reproduction the species is locked so that the new organism avoids parent selection
      if (lockNew) {
        species.lock()
      }
      species.push(organism)
      this.species.set(this.nextId, species)
      this.nextId += 1
    }
  }

  /// Find first species compatible with organism
  compatibleSpecies(organism: Organism<Ctx>): Species<Ctx> | null {
    for (const species of this.species.values()) {
      if (species.isCompatible(organism, this.speciationThreshold)) {
        return species
      }
    }
    return null
  }

  /// Evolve the population
  async evolve(rng: RNG): Promise<void> {
    // Adjust fitnesses based on age, stagnation and apply fitness sharing
    // Also sorts organisms by descending fitness
    for (const species of this.species.values()) {
      species.adjustFitness()
    }

    let sumAdjustedFitness = 0
    for (const { adjustedFitness } of this.organismValues()) {
      if (adjustedFitness == null) {
        throw new Error('Adjusted fitness is null')
      }
      sumAdjustedFitness += adjustedFitness
    }
    const avgFitness =
      sumAdjustedFitness / this.populationOptions.populationSize

    // Calculate number of new offsprings to produce within each new species
    for (const species of this.species.values()) {
      species.calculateOffsprings(avgFitness)
    }

    // The total size of the next population before making up for floating point precision
    let newPopulationSize = 0
    for (const species of this.species.values()) {
      newPopulationSize += Math.floor(species.offsprings)
    }

    const speciesIds = Array.from(this.species.keys())

    // Sort species based on closeness to additional offspring (lowest first)
    speciesIds.sort((a, b) => {
      const speciesA = this.species.get(a) as Species<Ctx>
      const speciesB = this.species.get(b) as Species<Ctx>
      const aValue = 1.0 - (speciesA.offsprings % 1.0)
      const bValue = 1.0 - (speciesB.offsprings % 1.0)
      const compare = aValue < bValue ? -1 : aValue > bValue ? 1 : 0
      return compare
    })

    // Distribute missing offsprings amongst species
    // in order of floating distance from additional offspring
    while (newPopulationSize < this.populationOptions.populationSize) {
      for (const speciesId of speciesIds) {
        const species = this.species.get(speciesId) as Species<Ctx>
        species.offsprings = Math.floor(species.offsprings) + 1
        newPopulationSize++

        if (newPopulationSize === this.populationOptions.populationSize) {
          break
        }
      }
    }

    // Sort species based on bestFitness (best first)
    speciesIds.sort((a, b) => {
      const speciesA = this.species.get(a) as Species<Ctx>
      const speciesB = this.species.get(b) as Species<Ctx>
      const aValue = speciesA.bestFitness ?? -Infinity
      const bValue = speciesB.bestFitness ?? -Infinity
      const compare = aValue < bValue ? 1 : aValue > bValue ? -1 : 0
      return compare
    })
    this.reserveElites(speciesIds)

    // Kill individuals of low performance, not allowed to reproduce
    for (const species of this.species.values()) {
      species.retainBest()
    }

    // Increase the age of and lock all species, making current organisms old
    for (const species of this.species.values()) {
      species.age()
    }

    // Perform copyElites and reproduce simultaneously.
    // Both methods return organisms without pushing to the population.
    const [newElites, newOffspring] = await Promise.all([
      this.reproducer.copyElites(speciesIds),
      this.reproducer.reproduce(speciesIds, rng),
    ])

    // Push in deterministic order: all elites first, then all offspring.
    // This ensures species assignment is independent of worker completion timing.
    for (const organism of newElites) {
      this.push(organism as unknown as Organism<Ctx>, true)
    }
    for (const organism of newOffspring) {
      this.push(organism as unknown as Organism<Ctx>, true)
    }

    // Kill old population
    for (const species of this.species.values()) {
      species.removeOld()
    }

    // Remove extinct species
    for (const i of speciesIds) {
      const species = this.species.get(i) as Species<Ctx>
      if (species.extinct) {
        this.species.delete(i)
        this.extinctSpecies.set(i, species)
      }
    }

    // Verify correct number of individuals in new population
    if (this.size !== this.populationOptions.populationSize) {
      throw new Error(
        `Wrong number of individuals in population; expected ${this.populationOptions.populationSize}, got ${this.size}`
      )
    }

    this.moveSpeciationThreshold()
  }

  /** Set aside the children that are plain copies. The best species comes first in `speciesIds`. */
  private reserveElites(speciesIds: number[]): void {
    const { elites, heroes } = this.populationOptions
    const all = speciesIds.map((id) => this.species.get(id) as Species<Ctx>)
    if (heroes > 0 && hasLuck(Array.from(this.organismValues(), recordOf))) {
      this.reserveHeroes(all, heroes)
      return
    }
    // Without a copy, nobody would ever see that the same network gets another score.
    const copies = heroes > 0 ? Math.max(1, elites) : elites
    const [best] = all
    // The best network of all always stays, even when its species no longer improves.
    if (best != null && copies > 0 && Math.floor(best.offsprings) === 0) {
      const largest = all.reduce((a, b) =>
        b.offsprings > a.offsprings ? b : a
      )
      largest.offsprings--
      best.offsprings = 1
    }
    for (const species of all) {
      const count = Math.min(
        copies,
        Math.floor(species.offsprings),
        species.size
      )
      species.keep(species.organisms.slice(0, count))
    }
  }

  /** The same for the best networks of the whole population, by all their scores. */
  private reserveHeroes(all: Array<Species<Ctx>>, count: number): void {
    const chosen = new Set(
      this.bySkill()
        .slice(0, count)
        .map(({ organism }) => organism)
    )
    const plans = all.map((species) => ({
      species,
      heroes: species.organisms.filter((organism) => chosen.has(organism)),
    }))
    const spare = ({ species, heroes }: (typeof plans)[number]) =>
      Math.floor(species.offsprings) - heroes.length
    for (const plan of plans) {
      // A hero stays, even when its species would get no children.
      while (spare(plan) < 0) {
        const most = plans.reduce((a, b) => (spare(b) > spare(a) ? b : a))
        most.species.offsprings--
        plan.species.offsprings++
      }
    }
    for (const { species, heroes } of plans) species.keep(heroes)
  }

  /** All organisms, the best one first, by all their scores. */
  private bySkill(): Array<HeroOrganism<Ctx>> {
    const all = Array.from(this.organismValues(), (organism) => ({
      organism,
      record: recordOf(organism),
    }))
    const estimate = createSkillEstimate(
      all.map(({ record }) => record),
      this.usualScore
    )
    return all
      .map((one) => ({ ...one, skill: estimate(one.record) }))
      .sort((a, b) => b.skill - a.skill)
  }

  /** Remember what a generation scored, to tell skill from luck. */
  private recordScores(): void {
    for (const organism of this.organismValues()) {
      if (organism.fitness == null) continue
      organism.record = addScore(organism.record, organism.fitness)
    }
    this.usualScore = followUsualScore(
      this.usualScore,
      Array.from(this.organismValues(), recordOf)
    )
  }

  private moveSpeciationThreshold(): void {
    const missing = this.populationOptions.speciesTarget - this.species.size
    this.speciationThreshold = Math.max(
      this.speciationThreshold - Math.sign(missing) * SPECIATION_THRESHOLD_STEP,
      0
    )
  }

  /**
   * Make a new population ready for its first evaluation. Every network gets random links, and then
   * `initialMutations` mutations. `onRound` is called between the rounds.
   */
  async start(rng: RNG, onRound?: () => Promise<void>): Promise<void> {
    let i = 0
    for (const { genome } of this.organismValues()) {
      await genome.connect(rng.derive(`connect:${i}`))
      i++
    }
    const { initialMutations } = this.configProvider.neat()
    for (let round = 0; round < initialMutations; round++) {
      await onRound?.()
      await this.mutate(rng.derive(`round:${round}`))
    }
  }

  /** Nothing was scored yet, so `start()` comes before `evolve()`. */
  get isNew(): boolean {
    for (const { fitness } of this.organismValues()) {
      if (fitness != null) return false
    }
    return true
  }

  async mutate(rng: RNG) {
    const promises: Array<Promise<void>> = []
    let i = 0
    for (const organism of this.organismValues()) {
      promises.push(organism.mutate(rng.derive(`organism:${i}`)))
      i++
    }
    await Promise.all(promises)
  }

  /// Get random organism from population
  randomOrganism(rng: RNG): Organism<Ctx> | null {
    const len = this.size

    if (len === 0) {
      return null
    } else {
      const randomIndex = rng.genIntRange(0, len)
      let i = 0
      for (const organism of this.organismValues()) {
        if (i === randomIndex) {
          return organism
        }
        i++
      }
    }
    return null
  }

  /// Use tournament selection to select an organism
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

  /// Update fitness of all organisms
  async evaluate(rng: RNG) {
    const genomeEntries = Array.from(this.genomeEntries())
    const expected = new Map<
      string,
      {
        speciesIndex: number
        organismIndex: number
        organism: Organism<Ctx>
      }
    >()
    for (const [speciesIndex, organismIndex] of genomeEntries) {
      const species = this.species.get(speciesIndex)
      const organism = species?.organisms[organismIndex]
      if (organism == null) {
        throw new Error(
          `Population entry missing for species ${speciesIndex}, organism ${organismIndex}`
        )
      }
      expected.set(`${speciesIndex}:${organismIndex}`, {
        speciesIndex,
        organismIndex,
        organism,
      })
    }

    const transaction = this.evaluator.evaluate(genomeEntries, rng)
    const results = new Map<string, number>()
    try {
      for await (const result of transaction) {
        const [speciesIndex, organismIndex, fitness] = result
        const key = `${speciesIndex}:${organismIndex}`
        if (!expected.has(key)) {
          throw new Error(
            `Unknown evaluation result for species ${speciesIndex}, organism ${organismIndex}`
          )
        }
        if (results.has(key)) {
          throw new Error(
            `Duplicate evaluation result for species ${speciesIndex}, organism ${organismIndex}`
          )
        }
        if (!Number.isFinite(fitness)) {
          throw new Error(
            `Fitness must be finite for species ${speciesIndex}, organism ${organismIndex}`
          )
        }
        results.set(key, fitness)
      }

      for (const [key, entry] of expected) {
        const fitness = results.get(key)
        if (fitness === undefined) {
          throw new Error(
            `Missing evaluation result for species ${entry.speciesIndex}, organism ${entry.organismIndex}`
          )
        }
      }

      transaction.commit()
      for (const [key, fitness] of results) {
        const entry = expected.get(key)
        if (entry == null) {
          throw new Error(`Unexpected evaluation result key ${key}`)
        }
        entry.organism.fitness = fitness
      }
      if (this.populationOptions.heroes > 0) this.recordScores()
    } catch (error) {
      if (transaction.state !== 'committed') {
        transaction.abort()
      }
      throw error
    }
  }

  /// Number of organisms. Adheres to lock.
  public get size(): number {
    let size = 0
    for (const species of this.species.values()) {
      size += species.size
    }
    return size
  }

  /// Iterate organisms. Adheres to lock.
  *organismValues(): IterableIterator<Organism<Ctx>> {
    for (const species of this.species.values()) {
      yield* species.organismValues()
    }
  }

  /// Enumerate genomes. Adheres to lock.
  *genomeEntries(): IterableIterator<GenomeEntry> {
    for (const [speciesIndex, species] of this.species.entries()) {
      for (const [organismIndex, { genome }] of species.organismEntries()) {
        yield [speciesIndex, organismIndex, genome] as GenomeEntry
      }
    }
  }

  /**
   * The networks that stayed for more than one generation because of all their scores, the best one
   * first. There are none without the option `heroes`.
   */
  heroes(): Array<HeroOrganism<Ctx>> {
    const { heroes } = this.populationOptions
    if (heroes === 0) return []
    return this.bySkill()
      .filter(({ record }) => record.count > 1)
      .slice(0, heroes)
  }

  best(): Organism<Ctx> | null {
    let best = null
    for (const organism of this.organismValues()) {
      if (best == null) {
        best = organism
      } else if ((organism.fitness as number) > (best.fitness as number)) {
        best = organism
      }
    }
    return best
  }

  toJSON(): PopulationData<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  > {
    return {
      algorithmId: this.algorithm.id,
      config: this.configProvider.toJSON(),
      genomeOptions: this.genomeOptions,
      populationOptions: this.populationOptions,
      factoryOptions: this.toFactoryOptions(),
    }
  }

  toFactoryOptions(): PopulationFactoryOptions<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  > {
    const speciesData: Array<
      PopulationDataSpeciesEntry<
        ConfigDataOf<Ctx>,
        StateDataOf<Ctx>,
        NodeHiddenDataOf<Ctx>,
        LinkDataOf<Ctx>,
        GenomeFactoryOptionsOf<Ctx>,
        GenomeOptionsOf<Ctx>
      >
    > = []
    for (const [id, species] of this.species.entries()) {
      speciesData.push([id, toPopulationDataSpecies(species)])
    }
    const extinctSpeciesData: Array<
      PopulationDataSpeciesEntry<
        ConfigDataOf<Ctx>,
        StateDataOf<Ctx>,
        NodeHiddenDataOf<Ctx>,
        LinkDataOf<Ctx>,
        GenomeFactoryOptionsOf<Ctx>,
        GenomeOptionsOf<Ctx>
      >
    > = []
    for (const [id, species] of this.extinctSpecies.entries()) {
      extinctSpeciesData.push([id, toPopulationDataSpecies(species)])
    }
    return {
      state: this.stateProvider.toJSON(),
      species: speciesData,
      extinctSpecies: extinctSpeciesData,
      nextId: this.nextId,
      speciationThreshold: this.speciationThreshold,
      ...(this.usualScore != null ? { usualScore: this.usualScore } : {}),
    }
  }
}
