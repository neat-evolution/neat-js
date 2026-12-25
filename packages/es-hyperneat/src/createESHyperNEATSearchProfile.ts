import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.js'

export interface ESHyperNEATSearchProfile {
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
  hash: string
}

/** Stable identity for the ES discovery settings used by one experiment. */
export function createESHyperNEATSearchProfile(
  inputs: number,
  outputs: number,
  options: ESHyperNEATGenomeOptions
): ESHyperNEATSearchProfile {
  const inputLayout = describeLayout(options.inputConfig)
  const outputLayout = describeLayout(options.outputConfig)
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
    hash: hashParts(parts),
  }
}

function describeLayout(
  layout: ESHyperNEATGenomeOptions['inputConfig']
): string {
  if (typeof layout === 'string') return layout
  return layout.map(([x, y]) => `${x},${y}`).join(';')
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
