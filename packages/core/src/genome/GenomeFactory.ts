import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigTypeOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  GenomeTypeOf,
  StateTypeOf,
} from '../contexts/helpers.ts'
import type { InitConfig } from './InitConfig.ts'

export type GenomeFactory<Ctx extends AlgorithmContext = AlgorithmContext> = (
  configProvider: ConfigTypeOf<Ctx>,
  stateProvider: StateTypeOf<Ctx>,
  genomeOptions: GenomeOptionsOf<Ctx>,
  initConfig: InitConfig,
  genomeFactoryOptions?: GenomeFactoryOptionsOf<Ctx>
) => GenomeTypeOf<Ctx>
