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
  /** How many more copies the species with the best networks get. */
  globalElites: number
  /** How many of its best networks each species copies unchanged, out of its own share. */
  elitesFromOffspring: number
}

export const defaultPopulationOptions: PopulationOptions = {
  ...defaultSpeciesOptions,
  populationSize: 100,
  speciesTarget: 3,
  asexualReproductionProbability: 0.25,
  interspeciesReproductionProbability: 0.001,
  tournamentSize: 2,
  globalElites: 1,
  elitesFromOffspring: 1,
}
