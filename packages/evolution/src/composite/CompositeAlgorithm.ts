import type {
  Algorithm,
  AnyErasedAlgorithm,
  GenomeUpdate,
} from '@neat-evolution/core'
import { isCompositeGenomeUpdate } from '@neat-evolution/core'

import { Population } from '../Population.js'
import type { PopulationCreator } from '../PopulationCreator.js'
import type { CompositeContext } from './CompositeContext.js'
import { CompositeGenome } from './CompositeGenome.js'
import type {
  CompositeConfigData,
  CompositeGenomeFactoryOptions,
  CompositeGenomeOptions,
  CompositeStateData,
} from './CompositeGenomeTypes.js'
import { compositeSchemaSignature } from './CompositeGenomeTypes.js'
import {
  CompositeConfigProvider,
  CompositeStateProvider,
} from './CompositeProviders.js'

export interface CompositeAlgorithmComponent {
  key: string
  algorithm: AnyErasedAlgorithm
}

export interface CompositeAlgorithmDefinition {
  id: string
  name: string
  /** A configured module exporting this returned algorithm's factory functions. */
  moduleSpecifier: string
  components: readonly CompositeAlgorithmComponent[]
  defaultConfig: CompositeConfigData
  defaultOptions: CompositeGenomeOptions
}

export type CompositeAlgorithm = Algorithm<CompositeContext> &
  PopulationCreator<CompositeContext>

/**
 * Build one algorithm whose selectable organism is an ordered tuple of genomes.
 * A configured module is deliberately required so worker hydration stays static.
 */
export function createCompositeAlgorithm(
  definition: CompositeAlgorithmDefinition
): CompositeAlgorithm {
  assertDefinition(definition)

  const createConfig: CompositeAlgorithm['createConfig'] = (data) => {
    assertConfiguredData(definition, data.components, 'config')
    const providers = definition.components.map((component, index) => {
      const configured = data.components[index]
      if (configured == null) {
        throw new Error(`Composite config is missing component ${index}`)
      }
      return component.algorithm.createConfig(configured.configData as never)
    })
    return new CompositeConfigProvider(providers, structuredClone(data))
  }

  const createState: CompositeAlgorithm['createState'] = (data) => {
    const resolved = data ?? createDefaultStateData(definition)
    assertConfiguredData(definition, resolved.components, 'state')
    const providers = definition.components.map((component, index) => {
      const configured = resolved.components[index]
      if (configured == null) {
        throw new Error(`Composite state is missing component ${index}`)
      }
      return component.algorithm.createState(configured.stateData as never)
    })
    return new CompositeStateProvider(providers, structuredClone(resolved))
  }

  const createGenome: CompositeAlgorithm['createGenome'] = (
    config,
    state,
    options,
    initConfig,
    factoryOptions
  ) => {
    assertConfiguredData(definition, options.components, 'options')
    assertConfiguredData(definition, config.data.components, 'config provider')
    const compositeState =
      state instanceof CompositeStateProvider ? state : undefined
    if (compositeState != null) {
      assertConfiguredData(
        definition,
        compositeState.data.components,
        'state provider'
      )
    }
    if (factoryOptions != null) {
      assertFactoryOptions(options, factoryOptions)
    }
    const components = definition.components.map((component, index) => {
      const configured = options.components[index]
      const componentFactory = factoryOptions?.components[index]
      if (configured == null) {
        throw new Error(`Composite options are missing component ${index}`)
      }
      if (factoryOptions != null && componentFactory == null) {
        throw new Error(`Composite factory is missing component ${index}`)
      }
      if (
        componentFactory != null &&
        (componentFactory.key !== component.key ||
          componentFactory.algorithmId !== component.algorithm.id)
      ) {
        throw new Error(
          `Composite factory component ${index} does not match schema`
        )
      }
      const componentConfig = config.providers[index]
      const componentState = compositeState?.providers[index] ?? state
      if (componentConfig == null || componentState == null) {
        throw new Error(`Composite providers are missing component ${index}`)
      }
      const genome = component.algorithm.createGenome(
        componentConfig as never,
        componentState as never,
        configured.genomeOptions as never,
        configured.initConfig ?? initConfig,
        componentFactory?.factoryOptions as never
      )
      return {
        key: component.key,
        algorithm: component.algorithm,
        genome,
      }
    })
    return new CompositeGenome({
      components,
      config,
      state,
      genomeOptions: options,
      ...(factoryOptions == null
        ? {}
        : { compositeRevision: factoryOptions.compositeRevision }),
    })
  }

  const createPhenotype: CompositeAlgorithm['createPhenotype'] = (genome) => {
    const components = genome.components.map((component) => ({
      key: component.key,
      algorithmId: component.algorithm.id,
      phenotype: component.algorithm.createPhenotype(component.genome),
    }))
    const primary = components[0]
    if (primary == null) {
      throw new Error('Composite phenotype is missing primary')
    }
    return {
      ...primary.phenotype,
      composite: {
        version: 1,
        algorithmId: algorithm.id,
        revision: genome.revision,
        schemaSignature: compositeSchemaSignature(
          genome.genomeOptions.components
        ),
        components,
      },
    }
  }

  const algorithm: CompositeAlgorithm = {
    id: definition.id,
    name: definition.name,
    moduleSpecifier: definition.moduleSpecifier,
    defaultOptions: structuredClone(definition.defaultOptions),
    usesCPPNActivations: definition.components.some(
      ({ algorithm: component }) => component.usesCPPNActivations
    ),
    enableCustomState: definition.components.some(
      ({ algorithm: component }) => component.enableCustomState
    ),
    createConfig,
    createState,
    createGenome,
    createPhenotype,
    applyGenomeUpdate(genome, update) {
      if (isCompositeGenomeUpdate(update)) {
        const schema = compositeSchemaSignature(genome.genomeOptions.components)
        if (update.algorithm !== algorithm.id) {
          throw new Error(
            `Composite update targets ${update.algorithm}, not ${algorithm.id}`
          )
        }
        if (update.schemaSignature !== schema) {
          throw new Error('Composite update schema does not match its genome')
        }
        if (update.sourceRevision !== genome.revision) {
          throw new Error(
            `Stale composite genome update revision ${update.sourceRevision}; expected ${genome.revision}`
          )
        }
        if (update.successorRevision !== update.sourceRevision + 1) {
          throw new Error(
            'Composite genome update must advance exactly one revision'
          )
        }
        if (update.parameters.length !== 0) {
          throw new Error(
            'Composite update envelope cannot contain unkeyed parameters'
          )
        }
        applyCompositeGenomeUpdates(genome, update.components)
        return
      }
      if (genome.components.length !== 1) {
        throw new Error(
          'A multi-component genome requires keyed atomic component updates'
        )
      }
      const primary = genome.components[0]
      if (primary == null)
        throw new Error('Composite genome is missing primary')
      primary.algorithm.applyGenomeUpdate(primary.genome, update)
      genome.commitUpdateRevision(genome.revision, genome.revision + 1)
    },
    createPopulation(
      createReproducer,
      evaluator,
      configData,
      populationOptions,
      genomeOptions,
      populationFactoryOptions
    ) {
      const config = createConfig(configData ?? definition.defaultConfig)
      return new Population<CompositeContext>(
        createReproducer,
        evaluator,
        algorithm,
        config,
        populationOptions,
        genomeOptions,
        evaluator.environment.description,
        populationFactoryOptions
      )
    },
  }
  return algorithm
}

export interface CompositeComponentUpdate {
  key: string
  update: GenomeUpdate
}

/** Validate every child update on clones before committing any child. */
export function applyCompositeGenomeUpdates(
  genome: CompositeGenome,
  updates: readonly CompositeComponentUpdate[]
): void {
  if (updates.length !== genome.components.length) {
    throw new Error('Composite update must include every genome component')
  }
  const candidates = genome.components.map((component) => ({
    component,
    candidate: component.genome.clone(),
  }))
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index]
    const update = updates[index]
    if (candidate == null || update == null) {
      throw new Error(`Composite update is missing component ${index}`)
    }
    if (update.key !== candidate.component.key) {
      throw new Error(
        `Composite update component ${index} does not match schema`
      )
    }
    candidate.component.algorithm.applyGenomeUpdate(
      candidate.candidate,
      update.update
    )
  }
  for (let index = 0; index < genome.components.length; index++) {
    const component = genome.components[index]
    const update = updates[index]
    if (component == null || update == null) {
      throw new Error(`Composite update is missing component ${index}`)
    }
    component.algorithm.applyGenomeUpdate(component.genome, update.update)
  }
  genome.commitUpdateRevision(genome.revision, genome.revision + 1)
}

function createDefaultStateData(
  definition: CompositeAlgorithmDefinition
): CompositeStateData {
  return {
    neat: null,
    version: 1,
    components: definition.components.map((component) => ({
      key: component.key,
      algorithmId: component.algorithm.id,
      stateData: component.algorithm.createState().toJSON(),
    })),
  }
}

function assertDefinition(definition: CompositeAlgorithmDefinition): void {
  if (definition.id.length === 0 || definition.name.length === 0) {
    throw new Error('Composite algorithm requires an id and name')
  }
  if (definition.moduleSpecifier.length === 0) {
    throw new Error('Composite algorithm requires a worker module specifier')
  }
  compositeSchemaSignature(definition.defaultOptions.components)
  assertConfiguredData(
    definition,
    definition.defaultConfig.components,
    'config'
  )
  assertConfiguredData(
    definition,
    definition.defaultOptions.components,
    'options'
  )
}

function assertConfiguredData(
  definition: CompositeAlgorithmDefinition,
  configured: readonly { key: string; algorithmId: string }[],
  name: string
): void {
  if (configured.length !== definition.components.length) {
    throw new Error(`Composite ${name} must match the algorithm components`)
  }
  for (let index = 0; index < definition.components.length; index++) {
    const component = definition.components[index]
    const value = configured[index]
    if (
      component == null ||
      value == null ||
      component.key !== value.key ||
      component.algorithm.id !== value.algorithmId
    ) {
      throw new Error(
        `Composite ${name} component ${index} does not match schema`
      )
    }
  }
}

function assertFactoryOptions(
  options: CompositeGenomeOptions,
  factory: CompositeGenomeFactoryOptions
): void {
  const signature = compositeSchemaSignature(options.components)
  if (signature !== factory.schemaSignature) {
    throw new Error('Composite factory schema does not match genome options')
  }
  if (factory.components.length !== options.components.length) {
    throw new Error('Composite factory components do not match genome options')
  }
}
