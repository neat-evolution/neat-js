import type {
  ConfigFactoryOptions,
  NEATConfigOptions,
} from '@neat-evolution/core'

export interface DESHyperNEATConfigFactoryOptions extends ConfigFactoryOptions {
  /** For the small networks inside a genome that paint its weights. */
  cppn?: Partial<NEATConfigOptions>
}
