import {
  Activation,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type {
  CPPNGenome,
  CPPNGenomeOptions,
  CPPNNode,
} from '@neat-evolution/cppn'

/** Input index for link length in HyperNEAT, ES-HyperNEAT, and DES-HyperNEAT CPPNs. */
const LENGTH_INPUT_INDEX = 4

/**
 * Default weight on the link-length input for the initial locality-biased LEO output.
 * With `OffsetGaussian(x) = 2 * exp(-6.25 * x^2) - 1`, a weight of `0.25` makes
 * `leo > 0` for links shorter than ~1.33 in normalized substrate coordinates and
 * `leo <= 0` for longer links.
 */
export const DEFAULT_LEO_LOCALITY_WEIGHT = 0.25

/**
 * Seeds a CPPN's LEO output with a geometric locality bias (Verbancsics & Stanley, GECCO 2011).
 *
 * Sets the LEO output node to `OffsetGaussian` with bias `0` and ensures a link from the
 * length input (`4`) to the LEO output with `weight`. Local connections express initially
 * while long-range connections require CPPN activation to overcome the locality bias.
 */
export const seedLeoLocalityBias = async <GO extends CPPNGenomeOptions>(
  genome: CPPNGenome<GO>,
  leoOutputId: number,
  weight: number = DEFAULT_LEO_LOCALITY_WEIGHT
): Promise<void> => {
  const leoKey = toNodeKey(NodeType.Output, leoOutputId)
  const leoNode = genome.outputs.get(leoKey) as CPPNNode | undefined
  if (leoNode === undefined) return

  leoNode.activation = Activation.OffsetGaussian
  leoNode.bias = 0

  const lengthKey = toNodeKey(NodeType.Input, LENGTH_INPUT_INDEX)
  if (!genome.inputs.has(lengthKey)) return

  const linkKey = toLinkKey(lengthKey, leoKey)
  const existing = genome.links.get(linkKey)
  if (existing !== undefined) {
    existing.weight = weight
    genome.connections.setEdge(lengthKey, leoKey, weight)
    return
  }

  const innovation = await genome.state.getConnectInnovation(lengthKey, leoKey)
  const link = genome.createLink(
    { from: lengthKey, to: leoKey, weight, innovation },
    null,
    null
  )
  genome.insertLink(link)
}
