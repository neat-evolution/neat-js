import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigFactoryOptionsOf,
  ConfigTypeOf,
} from '../contexts/helpers.ts'

export type ConfigFactory<Ctx extends AlgorithmContext = AlgorithmContext> = (
  factoryOptions?: ConfigFactoryOptionsOf<Ctx>
) => ConfigTypeOf<Ctx>
