import type { ConfigFactory } from './config/ConfigFactory.js'
import type { AlgorithmContext } from './contexts/AlgorithmContext.js'
import type { GenomeOptionsOf, GenomeTypeOf } from './contexts/helpers.js'
import type { GenomeFactory } from './genome/GenomeFactory.js'
import type { PhenotypeFactory } from './phenotype/PhenotypeFactory.js'
import type { StateFactory } from './state/StateFactory.js'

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
