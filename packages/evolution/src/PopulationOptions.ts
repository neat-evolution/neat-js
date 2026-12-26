import { defaultSpeciesOptions, type SpeciesOptions } from './SpeciesOptions.ts'

/** How many networks there are, how they are grouped, and who has children. */
export interface PopulationOptions extends SpeciesOptions {
  /** How many networks a generation has. */
  populationSize: number
  /** How many species the population is sorted into. 1 lets every network mate with every other. */
  speciesTarget: number
  /** The chance that a child has one parent instead of two. */
  asexualReproductionProbability: number
  /** The chance that one of the parents comes from any species. */
  interspeciesReproductionProbability: number
  /** A parent is the best of this many random survivors. Higher is stricter. */
  tournamentSize: number
  /** How many of its best networks each species copies unchanged, out of its own children. */
  elites: number
  /**
   * How many networks the population copies unchanged because of all the scores that they ever got.
   * For tasks with luck in the score. It replaces `elites`, which looks only at the last score. 0
   * switches it off.
   */
  heroes: number
}

export const defaultPopulationOptions: PopulationOptions = {
  ...defaultSpeciesOptions,
  populationSize: 100,
  speciesTarget: 1,
  asexualReproductionProbability: 0.25,
  interspeciesReproductionProbability: 0.001,
  tournamentSize: 2,
  elites: 1,
  heroes: 0,
}
