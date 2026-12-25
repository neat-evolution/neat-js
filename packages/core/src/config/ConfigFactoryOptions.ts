import type { NEATConfigOptions } from '../NEATConfigOptions.ts'

/** What an algorithm needs to make its settings. Everything that is left out has a default. */
export interface ConfigFactoryOptions {
  neat?: Partial<NEATConfigOptions>
}
