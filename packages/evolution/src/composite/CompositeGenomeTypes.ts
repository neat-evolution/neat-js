import type {
  ConfigData,
  GenomeFactoryOptions,
  GenomeOptions,
  InitConfig,
  StateData,
} from '@neat-evolution/core'

export interface CompositeComponentConfigData {
  key: string
  algorithmId: string
  configData: ConfigData
}

export interface CompositeConfigData extends ConfigData {
  version: 1
  components: CompositeComponentConfigData[]
}

export interface CompositeComponentStateData {
  key: string
  algorithmId: string
  stateData: StateData
}

export interface CompositeStateData extends StateData {
  version: 1
  components: CompositeComponentStateData[]
}

export interface CompositeComponentGenomeOptions {
  key: string
  algorithmId: string
  genomeOptions: GenomeOptions
  initConfig?: InitConfig
}

export interface CompositeGenomeOptions extends GenomeOptions {
  version: 1
  components: CompositeComponentGenomeOptions[]
}

export interface CompositeComponentFactoryOptions {
  key: string
  algorithmId: string
  factoryOptions: GenomeFactoryOptions
}

/**
 * The primary fields remain present for compatibility with the existing
 * GenomeFactoryOptions constraint. They must match components[0].
 */
export interface CompositeGenomeFactoryOptions extends GenomeFactoryOptions {
  version: 1
  schemaSignature: string
  compositeRevision: number
  components: CompositeComponentFactoryOptions[]
}

export interface CompositeComponentData {
  key: string
  algorithmId: string
  config: ConfigData
  state: StateData
  genomeOptions: GenomeOptions
  factoryOptions: GenomeFactoryOptions
}

export interface CompositeGenomeData {
  config: CompositeConfigData
  state: CompositeStateData
  genomeOptions: CompositeGenomeOptions
  factoryOptions: CompositeGenomeFactoryOptions
  components: CompositeComponentData[]
}

export function compositeSchemaSignature(
  components: readonly Pick<
    CompositeComponentGenomeOptions,
    'key' | 'algorithmId'
  >[]
): string {
  if (components.length === 0) {
    throw new Error('Composite genome requires at least one component')
  }
  const keys = new Set<string>()
  const parts: string[] = []
  for (const component of components) {
    if (component.key.length === 0) {
      throw new Error('Composite genome component key cannot be empty')
    }
    if (keys.has(component.key)) {
      throw new Error(
        `Duplicate composite genome component key: ${component.key}`
      )
    }
    if (component.algorithmId.length === 0) {
      throw new Error(
        `Composite genome component ${component.key} requires an algorithm id`
      )
    }
    keys.add(component.key)
    parts.push(`${component.key}:${component.algorithmId}`)
  }
  return `composite-genome/v1:${parts.join('|')}`
}
