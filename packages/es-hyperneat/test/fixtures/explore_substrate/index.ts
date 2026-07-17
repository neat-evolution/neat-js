import fs from 'node:fs/promises'

import {
  type Activation,
  type Connection,
  defaultNEATConfigOptions,
  directPhenotypeParameterOwnership,
  type InitConfig,
  NodeType,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  toNodeKey,
} from '@neat-evolution/core'
import {
  type CPPNGenome,
  type CPPNGenomeFactoryOptions,
  type CPPNGenomeOptions,
  type CPPNNodeData,
  createGenome,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'
import { createExecutor, type StaticExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import {
  createConfig,
  createState,
  type NEATLinkData,
} from '@neat-evolution/neat'

import {
  defaultESHyperNEATGenomeOptions,
  type ESHyperNEATGenomeOptions,
} from '../../../src/ESHyperNEATGenomeOptions.js'

async function readJSONFile(
  filePath: string
): Promise<[filePath: string, data: ExploreSubstrateData]> {
  const data = await fs.readFile(filePath, 'utf-8')
  return [filePath, JSON.parse(data)]
}

const jsonDir = new URL('.', import.meta.url).pathname

const files = await fs.readdir(jsonDir)

const jsonFiles = files.filter((file) => file.endsWith('.json'))

interface NodeRefJSONData {
  node_ref: string
}

interface CPPNNodeJSONData {
  neat: NodeRefJSONData
  activation: Activation
  bias: number
}

interface LinkJSONData {
  from: string
  to: string
  weight: number
  innovation: number
}

interface CPPNGenomeJSONData {
  neat: {
    inputs: Record<string, CPPNNodeJSONData>
    hidden_nodes: Record<string, CPPNNodeJSONData>
    outputs: Record<string, CPPNNodeJSONData>
    links: Record<string, LinkJSONData>
  }
}

interface ConnectionJSONData {
  from: Point
  to: Point
  edge: number
}

interface ActivationActionJSONData {
  [PhenotypeActionType.Activation]: [
    node: number,
    bias: number,
    activation: Activation,
  ]
}

interface LinkActionJSONData {
  [PhenotypeActionType.Link]: [from: number, to: number, weight: number]
}

type ActionJSONData = ActivationActionJSONData | LinkActionJSONData

interface PhenotypeJSONData {
  length: number
  inputs: number[]
  outputs: number[]
  actions: ActionJSONData[]
}

interface ExploreSubstrateData {
  inputs: Point[]
  outputs: Point[]
  cppn_genome: CPPNGenomeJSONData
  phenotype: PhenotypeJSONData
  depth: number
  reverse: boolean
  allow_connections_to_input: boolean
  nodes: Point[][]
  connections: ConnectionJSONData[]
}

const jsonNodeRefToNodeId = (jsonNodeRef: string): number => {
  const nodeId = jsonNodeRef.slice(1)
  return Number(nodeId)
}

const jsonNodeRefToNodeKey = (jsonNodeRef: string): number => {
  const type = jsonNodeRef.charAt(0)
  const id = jsonNodeRefToNodeId(jsonNodeRef)

  switch (type) {
    case 'I':
      return toNodeKey(NodeType.Input, id)
    case 'H':
      return toNodeKey(NodeType.Hidden, id)
    case 'O':
      return toNodeKey(NodeType.Output, id)
    default:
      throw new Error(`Unknown node ref: ${jsonNodeRef}`)
  }
}

const toCPPNFactoryOptions = (genome: CPPNGenomeJSONData) => {
  const hiddenNodes: CPPNNodeData[] = []
  const outputs: CPPNNodeData[] = []
  const links: NEATLinkData[] = []
  for (const [id, node] of Object.entries(genome.neat.hidden_nodes)) {
    hiddenNodes.push([jsonNodeRefToNodeId(id), node.bias, node.activation])
  }
  for (const [id, node] of Object.entries(genome.neat.outputs)) {
    outputs.push([jsonNodeRefToNodeId(id), node.bias, node.activation])
  }
  for (const link of Object.values(genome.neat.links)) {
    links.push([
      jsonNodeRefToNodeKey(link.from),
      jsonNodeRefToNodeKey(link.to),
      link.weight,
      link.innovation,
    ])
  }
  return {
    hiddenNodes,
    outputs,
    links,
  }
}

const createCPPNGenome = (
  genome: CPPNGenomeJSONData
): CPPNGenome<CPPNGenomeOptions> => {
  const configProvider = createConfig({
    neat: defaultNEATConfigOptions,
  })
  const stateProvider = createState()
  const genomeOptions = defaultCPPNGenomeOptions

  const initConfig: InitConfig = { inputs: 4, outputs: 2 }

  const genomeFactoryOptions: CPPNGenomeFactoryOptions =
    toCPPNFactoryOptions(genome)

  return createGenome(
    configProvider,
    stateProvider,
    genomeOptions,
    initConfig,
    genomeFactoryOptions
  )
}

const isActivationAction = (
  action: ActionJSONData
): action is ActivationActionJSONData => {
  return PhenotypeActionType.Activation in action
}

export const createActions = (actions: ActionJSONData[]): PhenotypeAction[] => {
  return actions.map((action) => {
    if (isActivationAction(action)) {
      const [node, bias, activation] = action[PhenotypeActionType.Activation]
      return [PhenotypeActionType.Activation, node, bias, activation]
    } else {
      const [from, to, weight] = action[PhenotypeActionType.Link]
      return [PhenotypeActionType.Link, from, to, weight]
    }
  })
}

const rawTestCases = await Promise.all(
  jsonFiles.map((file) =>
    readJSONFile(new URL(`${jsonDir}/${file}`, import.meta.url).pathname)
  )
)

export interface TestCase {
  filePath: string
  args: [
    inputs: Point[],
    outputs: Point[],
    cppn: StaticExecutor,
    depth: number,
    reverse: boolean,
    allowConnectionsToInput: boolean,
    options: ESHyperNEATGenomeOptions,
    keyOf: (point: Point) => number,
  ]
  genome: CPPNGenome<CPPNGenomeOptions>
  factoryOptions: CPPNGenomeFactoryOptions
  phenotype: Phenotype
  nodes: Point[][]
  connections: Array<Connection<number, number>>
}

export const testCases: TestCase[] = rawTestCases.map(
  ([filePath, testCase]): TestCase => {
    const {
      inputs,
      outputs,
      cppn_genome: genomeData,
      phenotype: phenotypeData,
      depth,
      reverse,
      allow_connections_to_input: allowConnectionsToInput,
      nodes,
      connections,
    } = testCase
    const genome = createCPPNGenome(genomeData)
    const factoryOptions = toCPPNFactoryOptions(genomeData)
    const phenotype: Phenotype = {
      length: phenotypeData.length,
      inputs: phenotypeData.inputs,
      outputs: phenotypeData.outputs,
      actions: createActions(phenotypeData.actions),
      parameterOwnership: directPhenotypeParameterOwnership,
    }
    const cppn = createExecutor(phenotype)
    const pointIdByX = new Map<number, Map<number, number>>()
    let nextPointId = 0
    const getPointId = (point: Point): number => {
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
      return id
    }
    return {
      filePath,
      args: [
        inputs,
        outputs,
        cppn,
        depth,
        reverse,
        allowConnectionsToInput,
        defaultESHyperNEATGenomeOptions,
        getPointId,
      ],
      genome,
      factoryOptions,
      phenotype,
      nodes,
      connections: connections.map((connection) => [
        getPointId(connection.from),
        getPointId(connection.to),
        connection.edge,
      ]),
    }
  }
)
