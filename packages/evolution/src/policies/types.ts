/** Mutable structural mutation rates that policies such as Phased Search may adjust. */
export interface PolicyMutationRates {
  addLinkProbability: number
  addNodeProbability: number
  removeLinkProbability: number
  removeNodeProbability: number
}

/** Per-generation population summary passed to evolution policy hooks. */
export interface PolicyGenerationContext {
  readonly generation: number
  /** Mean link count across all organisms in the population. */
  readonly meanLinks: number
  /** Mean hidden node count across all organisms in the population. */
  readonly meanNodes?: number
  /** Mean raw fitness across the population. */
  readonly meanFitness?: number
  /** Best raw fitness observed in this generation. */
  readonly bestFitness?: number
  /** Optional mutable mutation rates to update in place (used by Phased Search). */
  readonly mutationRates?: PolicyMutationRates
}

/** Minimal composable interface for NEAT evolution policies. */
export interface EvolutionPolicy<TGenome = unknown> {
  readonly name: string
  /** Called once per generation with population metrics. */
  onGeneration?(context: PolicyGenerationContext): void
  /** Optionally adjusts an organism's fitness score prior to selection. */
  adjustFitness?(organism: {
    fitness: number | null
    genome: TGenome
    behavior?: readonly number[]
  }): number | null
}
