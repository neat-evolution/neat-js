import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type { Genome } from '../genome/Genome.ts'

import type { Phenotype } from './Phenotype.ts'

export type PhenotypeFactory<
  G extends Genome<Ctx>,
  Ctx extends AlgorithmContext,
> = (genome: G) => Phenotype
