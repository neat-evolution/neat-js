import type { ConfigFactory } from './config/ConfigFactory.ts'
import type { AlgorithmContext } from './contexts/AlgorithmContext.ts'
import type { GenomeOptionsOf, GenomeTypeOf } from './contexts/helpers.ts'
import type { GenomeFactory } from './genome/GenomeFactory.ts'
import type { PhenotypeFactory } from './phenotype/PhenotypeFactory.ts'
import type { StateFactory } from './state/StateFactory.ts'

export interface Algorithm<Ctx extends AlgorithmContext> {
  /** Stable lowercase identifier for configuration and persistence. */
  id: string
  /** Human-readable display name. */
  name: string
  defaultOptions: GenomeOptionsOf<Ctx>
  createConfig: ConfigFactory<Ctx>
  createGenome: GenomeFactory<Ctx>
  createPhenotype: PhenotypeFactory<GenomeTypeOf<Ctx>, Ctx>
  createState: StateFactory<Ctx>

  /** Whether worker-reproducer needs custom state for this algorithm.
   *  Only DES-HyperNEAT: true. All others: false. */
  enableCustomState: boolean
}
