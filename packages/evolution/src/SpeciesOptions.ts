/** Who of a species may have children, and when it gets fewer of them. */
export interface SpeciesOptions {
  /** The share of a species that may have children. At least two networks always may. */
  survivalRatio: number
  /** A species that did not improve for this many generations gets a fifth of its children. */
  dropoffAge: number
}

export const defaultSpeciesOptions: SpeciesOptions = {
  survivalRatio: 0.2,
  dropoffAge: 20,
}
