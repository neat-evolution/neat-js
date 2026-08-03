import type {
  ConfigProvider,
  InnovationKey,
  NEATState,
  NodeKey,
  StateProvider,
} from '@neat-evolution/core'

import type {
  CompositeConfigData,
  CompositeStateData,
} from './CompositeGenomeTypes.js'

export class CompositeConfigProvider implements ConfigProvider {
  readonly providers: readonly ConfigProvider[]
  readonly data: CompositeConfigData

  constructor(providers: readonly ConfigProvider[], data: CompositeConfigData) {
    if (providers.length === 0 || providers.length !== data.components.length) {
      throw new Error('Composite config providers must match component data')
    }
    this.providers = providers
    this.data = data
  }

  neat() {
    return this.primary().neat()
  }

  node() {
    return this.primary().node()
  }

  link() {
    return this.primary().link()
  }

  toJSON(): CompositeConfigData {
    return {
      neat: structuredClone(this.primary().neat()),
      version: 1,
      components: this.data.components.map((component, index) => ({
        ...component,
        configData: this.requiredProvider(index).toJSON(),
      })),
    }
  }

  private primary(): ConfigProvider {
    return this.requiredProvider(0)
  }

  private requiredProvider(index: number): ConfigProvider {
    const provider = this.providers[index]
    if (provider == null) {
      throw new Error(`Composite config is missing component ${index}`)
    }
    return provider
  }
}

export class CompositeStateProvider implements StateProvider, NEATState {
  readonly providers: readonly StateProvider[]
  readonly data: CompositeStateData

  constructor(providers: readonly StateProvider[], data: CompositeStateData) {
    if (providers.length === 0 || providers.length !== data.components.length) {
      throw new Error('Composite state providers must match component data')
    }
    this.providers = providers
    this.data = data
  }

  neat(): NEATState {
    return this
  }

  getSplitInnovation(from: NodeKey, to: NodeKey): NodeKey | Promise<NodeKey> {
    return this.primary().neat().getSplitInnovation(from, to)
  }

  getConnectInnovation(
    from: NodeKey,
    to: NodeKey
  ): InnovationKey | Promise<InnovationKey> {
    return this.primary().neat().getConnectInnovation(from, to)
  }

  node() {
    return this.primary().node()
  }

  link() {
    return this.primary().link()
  }

  toJSON(): CompositeStateData {
    return {
      neat: null,
      version: 1,
      components: this.data.components.map((component, index) => ({
        ...component,
        stateData: this.requiredProvider(index).toJSON(),
      })),
    }
  }

  private primary(): StateProvider {
    return this.requiredProvider(0)
  }

  private requiredProvider(index: number): StateProvider {
    const provider = this.providers[index]
    if (provider == null) {
      throw new Error(`Composite state is missing component ${index}`)
    }
    return provider
  }
}
