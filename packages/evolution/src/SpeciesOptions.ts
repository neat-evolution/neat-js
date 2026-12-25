/** How a species ages and who of it may have children. */
export interface SpeciesOptions {
  /** A species that did not improve for this many generations gets fewer children. */
  dropoffAge: number
  /** Such a species counts with this share of its fitness. */
  stagnantSpeciesFitnessMultiplier: number
  /** A species is young until this many generations. */
  youngAgeLimit: number
  /** A young species counts with this many times its fitness. */
  youngSpeciesFitnessMultiplier: number
  /** The share of a species that may have children. At least two networks always may. */
  survivalRatio: number
  /** How many extra copies of its best networks each species gets. */
  guaranteedElites: number
}

export const defaultSpeciesOptions: SpeciesOptions = {
  dropoffAge: 20,
  stagnantSpeciesFitnessMultiplier: 0.2,
  youngAgeLimit: 20,
  youngSpeciesFitnessMultiplier: 1.01,
  survivalRatio: 0.2,
  guaranteedElites: 0,
}
