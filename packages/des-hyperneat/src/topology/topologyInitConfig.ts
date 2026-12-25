import type { InitConfig } from '@neat-evolution/core'

import type { DESHyperNEATGenomeOptions } from '../DESHyperNEATGenomeOptions.ts'

import { parseNumSubstrates } from './parseNumSubstrates.ts'

export const topologyInitConfig = (
  /** The real initConfig extracted from the environment */
  initConfig: InitConfig,
  options: DESHyperNEATGenomeOptions
): InitConfig => {
  const inputs = parseNumSubstrates(options.inputConfig, initConfig.inputs)
  const outputs = parseNumSubstrates(options.outputConfig, initConfig.outputs)
  return { inputs, outputs }
}
