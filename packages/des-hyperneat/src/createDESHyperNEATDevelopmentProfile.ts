import type {
  DESHyperNEATGenomeOptions,
  IOConfig,
} from './DESHyperNEATGenomeOptions.js'

export interface DESHyperNEATDevelopmentProfile {
  inputCount: number
  outputCount: number
  inputLayout: string
  outputLayout: string
  initialResolution: number
  maxResolution: number
  iterationLevel: number
  maxDiscoveries: number
  maxOutgoing: number
  varianceThreshold: number
  divisionThreshold: number
  bandThreshold: number
  singleCPPNState: boolean
  mutateAllComponents: boolean
  enableIdentityMapping: boolean
  staticSubstrateDepth: number
  maxInputSubstrateDepth: number
  maxHiddenSubstrateDepth: number
  maxOutputSubstrateDepth: number
  useBias: boolean
  biasComposition: 'topology-scalar-plus-node-cppn-output'
  linkComposition: 'topology-scalar-times-link-cppn-output'
  hash: string
}

/** Stable identity for one complete DES development and ownership policy. */
export function createDESHyperNEATDevelopmentProfile(
  inputs: number,
  outputs: number,
  options: DESHyperNEATGenomeOptions
): DESHyperNEATDevelopmentProfile {
  const inputLayout = describeLayout(options.inputConfig)
  const outputLayout = describeLayout(options.outputConfig)
  const biasComposition = 'topology-scalar-plus-node-cppn-output' as const
  const linkComposition = 'topology-scalar-times-link-cppn-output' as const
  const parts = [
    `inputs:${inputs}`,
    `outputs:${outputs}`,
    `input-layout:${inputLayout}`,
    `output-layout:${outputLayout}`,
    `initial-resolution:${options.initialResolution}`,
    `max-resolution:${options.maxResolution}`,
    `iteration-level:${options.iterationLevel}`,
    `resolution:${options.resolution}`,
    `max-discoveries:${options.maxDiscoveries}`,
    `max-outgoing:${options.maxOutgoing}`,
    `variance-threshold:${options.varianceThreshold}`,
    `division-threshold:${options.divisionThreshold}`,
    `band-threshold:${options.bandThreshold}`,
    `max-variance:${options.maxVariance}`,
    `relative-variance:${options.relativeVariance}`,
    `median-variance:${options.medianVariance}`,
    `only-leaf-variance:${options.onlyLeafVariance}`,
    `single-cppn-state:${options.singleCPPNState}`,
    `mutate-all-components:${options.mutateAllComponents}`,
    `identity-mapping:${options.enableIdentityMapping}`,
    `static-depth:${options.staticSubstrateDepth}`,
    `max-input-depth:${options.maxInputSubstrateDepth}`,
    `max-hidden-depth:${options.maxHiddenSubstrateDepth}`,
    `max-output-depth:${options.maxOutputSubstrateDepth}`,
    `use-bias:${options.useBias === true}`,
    `bias-composition:${biasComposition}`,
    `link-composition:${linkComposition}`,
  ]
  return {
    inputCount: inputs,
    outputCount: outputs,
    inputLayout,
    outputLayout,
    initialResolution: options.initialResolution,
    maxResolution: options.maxResolution,
    iterationLevel: options.iterationLevel,
    maxDiscoveries: options.maxDiscoveries,
    maxOutgoing: options.maxOutgoing,
    varianceThreshold: options.varianceThreshold,
    divisionThreshold: options.divisionThreshold,
    bandThreshold: options.bandThreshold,
    singleCPPNState: options.singleCPPNState,
    mutateAllComponents: options.mutateAllComponents,
    enableIdentityMapping: options.enableIdentityMapping,
    staticSubstrateDepth: options.staticSubstrateDepth,
    maxInputSubstrateDepth: options.maxInputSubstrateDepth,
    maxHiddenSubstrateDepth: options.maxHiddenSubstrateDepth,
    maxOutputSubstrateDepth: options.maxOutputSubstrateDepth,
    useBias: options.useBias === true,
    biasComposition,
    linkComposition,
    hash: hashParts(parts),
  }
}

function describeLayout(layout: IOConfig): string {
  if (typeof layout === 'string') return layout
  return layout
    .map((layer) => layer.map(([x, y]) => `${x},${y}`).join(';'))
    .join('|')
}

function hashParts(parts: readonly string[]): string {
  let hash = 0x811c9dc5
  for (const part of parts) {
    for (let index = 0; index < part.length; index++) {
      hash ^= part.charCodeAt(index)
      hash = Math.imul(hash, 0x01000193)
    }
    hash ^= 0xff
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
