import type { AlgorithmContext } from '@neat-evolution/core'

import type { Organism } from './Organism.ts'
import type { SpeciesState } from './SpeciesData.ts'

export interface SpeciesFactoryOptions<Ctx extends AlgorithmContext> {
  organisms: Array<Organism<Ctx>>
  speciesState: SpeciesState
}
