import {
  Connections,
  createDirectGenomeUpdate,
  indirectGenomeParameterOwnership,
  inferenceOnlyPhenotypeParameterOwnership,
  isActionEdge,
  type LinkCoord,
  type NodeCoord,
  ownedParameterContentSignature,
  ownedParameterValuesFromActions,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
} from '@neat-evolution/core'
import type {
  CPPNContext,
  CPPNGenome,
  CPPNGenomeOptions,
} from '@neat-evolution/cppn'
import {
  applyGenomeUpdate as applyCPPNGenomeUpdate,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import {
  type CPPNTrainingController,
  createCPPNTrainingController,
  createExecutor,
} from '@neat-evolution/executor'
import { type Point, parseNodes } from '@neat-evolution/hyperneat'

import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.js'
import { exploreSubstrate } from './search/exploreSubstrate.js'

export const createPhenotype: PhenotypeFactory<
  CPPNGenome<ESHyperNEATGenomeOptions>,
  CPPNContext<ESHyperNEATGenomeOptions>
> = (genome) => {
  const initConfig = genome.genomeOptions.initConfig
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }
  const inputNodes = parseNodes(
    genome.genomeOptions.inputConfig,
    genome.genomeOptions.resolution,
    initConfig.inputs,
    -1.0
  )
  const outputNodes = parseNodes(
    genome.genomeOptions.outputConfig,
    genome.genomeOptions.resolution,
    initConfig.outputs,
    1.0
  )
  const depth = genome.genomeOptions.iterationLevel + 1

  const cppnPhenotype = createCPPNPhenotype(
    genome as unknown as CPPNGenome<CPPNGenomeOptions>
  )
  const cppn = createExecutor(cppnPhenotype)

  const pointIdByX = new Map<number, Map<number, number>>()
  const pointById = new Map<number, Point>()
  let nextPointId = 0
  const getOrCreatePointId = (point: Point): number => {
    const [x, y] = point
    let yMap = pointIdByX.get(x)
    if (yMap == null) {
      yMap = new Map<number, number>()
      pointIdByX.set(x, yMap)
    }
    const existing = yMap.get(y)
    if (existing != null) return existing
    const id = nextPointId
    nextPointId++
    yMap.set(y, id)
    pointById.set(id, point)
    return id
  }

  const [layers, forwardConnections] = exploreSubstrate(
    inputNodes,
    outputNodes,
    cppn,
    depth,
    false,
    false,
    genome.genomeOptions,
    getOrCreatePointId
  )

  const [reverseLayers, reverseConnections] = exploreSubstrate(
    outputNodes,
    inputNodes,
    cppn,
    1,
    true,
    false,
    genome.genomeOptions,
    getOrCreatePointId
  )

  const connections = new Connections<number, number>(forwardConnections)
  connections.extend(new Connections<number, number>(reverseConnections))

  const inputNodeKeys = new Set<number>()
  const nodes = new Set<number>()
  for (const node of inputNodes) {
    const nodeKey = getOrCreatePointId(node)
    inputNodeKeys.add(nodeKey)
    nodes.add(nodeKey)
  }
  const outputNodeKeys = new Set<number>()
  for (const node of outputNodes) {
    outputNodeKeys.add(getOrCreatePointId(node))
  }

  const pruned = connections.prune(inputNodeKeys, outputNodeKeys, true)

  for (let i = 1; i < layers.length; i++) {
    const layer = layers[i] as Point[]
    for (const node of layer) {
      const nodeKey = getOrCreatePointId(node)
      if (!pruned.has(nodeKey)) {
        nodes.add(nodeKey)
      }
    }
  }

  for (const layer of reverseLayers) {
    for (const node of layer) {
      const nodeKey = getOrCreatePointId(node)
      if (!pruned.has(nodeKey)) {
        nodes.add(nodeKey)
      }
    }
  }

  for (const node of outputNodes) {
    nodes.add(getOrCreatePointId(node))
  }

  const firstOutputId = nodes.size - outputNodes.length
  const inputs = []
  for (let i = 0; i < inputNodes.length; i++) {
    inputs.push(i)
  }

  const outputs = []
  for (let i = firstOutputId; i < firstOutputId + outputNodes.length; i++) {
    outputs.push(i)
  }

  const nodeMapping = new Map<number, number>()
  let i = 0
  for (const node of nodes) {
    nodeMapping.set(node, i)
    i++
  }

  const enableBackprop = genome.genomeOptions.enableBackprop === true
  const cppnLearningRateScale = genome.genomeOptions.cppnLearningRate ?? 1
  if (!Number.isFinite(cppnLearningRateScale) || cppnLearningRateScale < 0) {
    throw new RangeError('cppnLearningRate must be finite and non-negative')
  }
  const resolution = genome.genomeOptions.resolution
  const actions: PhenotypeAction[] = []
  const linkCoords: LinkCoord[] | undefined = enableBackprop ? [] : undefined
  const nodeCoords: NodeCoord[] | undefined = enableBackprop ? [] : undefined
  let actionIndex = 0

  for (const action of connections.sortTopologically()) {
    if (isActionEdge(action)) {
      const fromIndex = nodeMapping.get(action[0]) as number
      const toIndex = nodeMapping.get(action[1]) as number
      // Coordinate tracking (backprop only)
      if (linkCoords != null) {
        const fromPoint = pointById.get(action[0])
        const toPoint = pointById.get(action[1])
        if (fromPoint !== undefined && toPoint !== undefined) {
          linkCoords.push({
            actionIndex,
            x0: fromPoint[0] / resolution,
            y0: fromPoint[1] / resolution,
            x1: toPoint[0] / resolution,
            y1: toPoint[1] / resolution,
          })
        }
      }
      actions.push([PhenotypeActionType.Link, fromIndex, toIndex, action[2]])
      actionIndex++
    } else {
      const nodeIndex = nodeMapping.get(action[0]) as number
      const point = pointById.get(action[0]) as Point
      const normalizedX = point[0] / resolution
      const normalizedY = point[1] / resolution
      const isInput = inputNodeKeys.has(action[0])
      const bias = isInput
        ? 0
        : (cppn.forward([0.0, 0.0, normalizedX, normalizedY])[1] as number)
      if (nodeCoords != null && !isInput) {
        nodeCoords.push({ actionIndex, x: normalizedX, y: normalizedY })
      }
      actions.push([
        PhenotypeActionType.Activation,
        nodeIndex,
        bias,
        nodeIndex < firstOutputId
          ? genome.genomeOptions.hiddenActivation
          : resolveOutputActivation(
              genome.genomeOptions.outputActivation,
              nodeIndex - firstOutputId
            ),
      ])
      actionIndex++
    }
  }

  const result: Phenotype = {
    length: nodes.size,
    inputs,
    outputs,
    actions,
    parameterOwnership: enableBackprop
      ? indirectGenomeParameterOwnership(
          '@neat-evolution/es-hyperneat',
          genome.revision
        )
      : inferenceOnlyPhenotypeParameterOwnership(
          'ES-HyperNEAT requires enableBackprop for generator ownership metadata'
        ),
    ...(typeof genome.genomeOptions.outputActivation === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            genome.genomeOptions.outputActivation,
            outputs.length
          ),
        }),
  }

  // Backprop infrastructure — only when enableBackprop is true
  if (enableBackprop && linkCoords != null && nodeCoords != null) {
    result.coordinateMap = { linkCoords, nodeCoords, cppnPhenotype }
    let controller: CPPNTrainingController | undefined
    const cppnOwnership = cppnPhenotype.parameterOwnership
    if (cppnOwnership.kind !== 'direct') {
      throw new Error('ES-HyperNEAT root CPPN does not expose parameter IDs')
    }
    const sourceParameterContentSignature = ownedParameterContentSignature(
      ownedParameterValuesFromActions(
        cppnPhenotype.actions,
        { kind: 'root-cppn' },
        cppnOwnership.parameterIds
      )
    )
    const createUpdate = (generatorActions: PhenotypeAction[]) =>
      createDirectGenomeUpdate(
        {
          length: cppnPhenotype.length,
          inputs: cppnPhenotype.inputs,
          outputs: cppnPhenotype.outputs,
          actions: generatorActions,
        },
        '@neat-evolution/es-hyperneat',
        genome.revision,
        { kind: 'root-cppn' },
        cppnOwnership.parameterIds,
        sourceParameterContentSignature
      )
    const getController = (): CPPNTrainingController => {
      controller ??= createCPPNTrainingController(
        cppnPhenotype,
        actions,
        linkCoords,
        nodeCoords
      )
      return controller
    }

    if (result.parameterOwnership.kind !== 'indirect') {
      throw new Error('Expected ES-HyperNEAT indirect parameter ownership')
    }
    result.parameterOwnership.adapter = {
      getOwnedParameters() {
        return ownedParameterValuesFromActions(
          controller?.getParameterActions() ?? cppnPhenotype.actions,
          { kind: 'root-cppn' },
          cppnOwnership.parameterIds
        )
      },
      reduceGradients(gradients) {
        return getController()
          .reduceGradients(gradients)
          .map(({ parameterId, value }) => ({
            ownerId: { kind: 'root-cppn' },
            parameterId,
            value,
          }))
      },
      applyOwnedGradients(gradients, learningRate) {
        return getController().applyOwnedGradients(
          gradients.map(({ ownerId, parameterId, value }) => {
            if (ownerId.kind !== 'root-cppn') {
              throw new Error(
                `ES-HyperNEAT cannot apply gradients owned by ${ownerId.kind}`
              )
            }
            return {
              ownerId: cppnOwnership.ownerId,
              parameterId,
              value,
            }
          }),
          learningRate * cppnLearningRateScale
        )
      },
      createGenomeUpdate() {
        return createUpdate(
          controller?.getParameterActions() ?? cppnPhenotype.actions
        )
      },
      createRedevelopedPhenotype() {
        const update = createUpdate(
          controller?.getParameterActions() ?? cppnPhenotype.actions
        )
        const candidate = genome.clone()
        applyCPPNGenomeUpdate(
          candidate as unknown as CPPNGenome<CPPNGenomeOptions>,
          update,
          '@neat-evolution/es-hyperneat',
          { kind: 'root-cppn' }
        )
        return { phenotype: createPhenotype(candidate), update }
      },
      getDevelopmentMetrics() {
        return (
          controller?.getDevelopmentMetrics() ?? {
            generatorVersion: 0,
            materializedVersion: 0,
            initialMaterializationCount: 1,
            numericRefreshCount: 0,
            numericRefreshCacheHitCount: 0,
            zeroGradientUpdateCount: 0,
            zeroDisplacementUpdateCount: 0,
          }
        )
      },
    }
  }

  return result
}
