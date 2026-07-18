import type { HyperNEATGenomeOptions } from '../HyperNEATGenomeOptions.js'
import { isSubstrateLinkAction } from '../SubstrateAction.js'
import { load } from './load.js'

export interface SubstrateCoordinateProfile {
  inputCount: number
  hiddenCount: number
  outputCount: number
  nodeQueryCount: number
  linkQueryCount: number
  hash: string
}

/** Stable geometry/query identity for one fixed layered HyperNEAT substrate. */
export function createSubstrateCoordinateProfile(
  inputs: number,
  outputs: number,
  options: HyperNEATGenomeOptions
): SubstrateCoordinateProfile {
  const substrate = load(inputs, outputs, options)
  const parts: string[] = []
  let nodeQueryCount = 0
  let linkQueryCount = 0
  for (const action of substrate.actions) {
    if (isSubstrateLinkAction(action)) {
      linkQueryCount++
      parts.push(
        `link:${action.from}>${action.to}:${action.x0}:${action.y0}:${action.x1}:${action.y1}`
      )
    } else {
      if (!substrate.inputs.includes(action.node)) {
        nodeQueryCount++
        parts.push(`node:${action.node}:${action.x}:${action.y}`)
      }
    }
  }
  return {
    inputCount: substrate.inputs.length,
    hiddenCount:
      substrate.length - substrate.inputs.length - substrate.outputs.length,
    outputCount: substrate.outputs.length,
    nodeQueryCount,
    linkQueryCount,
    hash: hashParts(parts),
  }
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
