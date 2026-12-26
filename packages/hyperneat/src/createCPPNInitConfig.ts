import type { InitConfig } from '@neat-evolution/core'

import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'
import { getLayerPairs } from './substrate/createSubstrate.ts'

/**
 * The inputs and outputs of the CPPN. It reads where a link starts, where it ends and how long it is.
 * It writes one weight for each pair of layers that have links between them, and then the bias of the
 * node where the link ends.
 */
export const createCPPNInitConfig = ({
  hiddenLayers,
  hiddenLayerSizes,
}: Pick<
  HyperNEATGenomeOptions,
  'hiddenLayers' | 'hiddenLayerSizes'
>): InitConfig => ({
  inputs: 5,
  outputs:
    getLayerPairs((hiddenLayers ?? hiddenLayerSizes).length + 2).length + 1,
})
