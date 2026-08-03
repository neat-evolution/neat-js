import type {
  AnyErasedAlgorithm,
  AnyErasedGenome,
  Genome,
  Link,
  LinkKey,
  Node,
  NodeKey,
} from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'
import type { CompositeContext } from './CompositeContext.js'
import type {
  CompositeGenomeData,
  CompositeGenomeFactoryOptions,
  CompositeGenomeOptions,
} from './CompositeGenomeTypes.js'
import { compositeSchemaSignature } from './CompositeGenomeTypes.js'
import type {
  CompositeConfigProvider,
  CompositeStateProvider,
} from './CompositeProviders.js'

export interface CompositeGenomeComponent {
  key: string
  algorithm: AnyErasedAlgorithm
  genome: AnyErasedGenome
}

/** One jointly selected genotype containing an ordered tuple of genomes. */
export class CompositeGenome implements Genome<CompositeContext> {
  readonly components: readonly CompositeGenomeComponent[]
  readonly genomes: readonly AnyErasedGenome[]
  readonly config: CompositeConfigProvider
  readonly state: CompositeStateProvider
  readonly genomeOptions: CompositeGenomeOptions
  readonly initConfig
  private compositeRevision: number

  constructor(options: {
    components: readonly CompositeGenomeComponent[]
    config: CompositeConfigProvider
    state: CompositeStateProvider
    genomeOptions: CompositeGenomeOptions
    compositeRevision?: number
  }) {
    const signature = compositeSchemaSignature(options.genomeOptions.components)
    if (options.components.length !== options.genomeOptions.components.length) {
      throw new Error('Composite genome components do not match its options')
    }
    for (let index = 0; index < options.components.length; index++) {
      const component = options.components[index]
      const configured = options.genomeOptions.components[index]
      if (
        component == null ||
        configured == null ||
        component.key !== configured.key ||
        component.algorithm.id !== configured.algorithmId
      ) {
        throw new Error(
          `Composite genome component ${index} does not match schema`
        )
      }
    }
    if (signature.length === 0) {
      throw new Error('Composite genome schema signature cannot be empty')
    }
    this.components = [...options.components]
    this.genomes = this.components.map(({ genome }) => genome)
    this.config = options.config
    this.state = options.state
    this.genomeOptions = options.genomeOptions
    this.initConfig = this.primary.initConfig
    this.compositeRevision = options.compositeRevision ?? 0
  }

  get primary(): AnyErasedGenome {
    const primary = this.genomes[0]
    if (primary == null) throw new Error('Composite genome is missing primary')
    return primary
  }

  get revision(): number {
    return this.compositeRevision
  }

  get inputs(): Map<NodeKey, Node<CompositeContext>> {
    return this.primary.inputs as unknown as Map<
      NodeKey,
      Node<CompositeContext>
    >
  }

  get hiddenNodes(): Map<NodeKey, Node<CompositeContext>> {
    return this.primary.hiddenNodes as unknown as Map<
      NodeKey,
      Node<CompositeContext>
    >
  }

  get outputs(): Map<NodeKey, Node<CompositeContext>> {
    return this.primary.outputs as unknown as Map<
      NodeKey,
      Node<CompositeContext>
    >
  }

  get links(): Map<LinkKey, Link<CompositeContext>> {
    return this.primary.links as unknown as Map<LinkKey, Link<CompositeContext>>
  }

  component(key: string): AnyErasedGenome {
    const component = this.components.find((candidate) => candidate.key === key)
    if (component == null) {
      throw new Error(`Unknown composite genome component: ${key}`)
    }
    return component.genome
  }

  clone(): CompositeGenome {
    return this.withGenomes(this.components.map(({ genome }) => genome.clone()))
  }

  crossover(
    other: CompositeGenome,
    fitness: number,
    otherFitness: number,
    rng: RNG
  ): CompositeGenome {
    this.assertCompatible(other)
    const single = this.components.length === 1
    const children = this.components.map((component, index) => {
      const otherComponent = other.components[index]
      if (otherComponent == null) {
        throw new Error(`Composite crossover is missing component ${index}`)
      }
      return component.genome.crossover(
        otherComponent.genome,
        fitness,
        otherFitness,
        single ? rng : rng.derive(`component:${component.key}`)
      )
    })
    return this.withGenomes(children, Math.max(this.revision, other.revision))
  }

  async mutate(rng: RNG): Promise<void> {
    for (const component of this.components) {
      await component.genome.mutate(
        this.components.length === 1
          ? rng
          : rng.derive(`component:${component.key}`)
      )
    }
    this.compositeRevision++
  }

  distance(other: CompositeGenome): number {
    this.assertCompatible(other)
    let distance = 0
    for (let index = 0; index < this.components.length; index++) {
      const component = this.components[index]
      const otherComponent = other.components[index]
      if (component == null || otherComponent == null) {
        throw new Error(`Composite distance is missing component ${index}`)
      }
      distance += component.genome.distance(otherComponent.genome)
    }
    return distance / this.components.length
  }

  commitUpdateRevision(
    sourceRevision: number,
    successorRevision: number
  ): void {
    if (sourceRevision !== this.compositeRevision) {
      throw new Error(
        `Stale composite genome revision ${sourceRevision}; expected ${this.compositeRevision}`
      )
    }
    if (successorRevision !== sourceRevision + 1) {
      throw new Error(
        'Composite genome update must advance exactly one revision'
      )
    }
    this.compositeRevision = successorRevision
  }

  insertLink(link: Link<CompositeContext>, isSafe?: boolean): void {
    this.primary.insertLink(link as never, isSafe)
  }

  toFactoryOptions(): CompositeGenomeFactoryOptions {
    const primary = this.primary.toFactoryOptions()
    return {
      ...primary,
      version: 1,
      schemaSignature: compositeSchemaSignature(this.genomeOptions.components),
      compositeRevision: this.compositeRevision,
      components: this.components.map((component) => ({
        key: component.key,
        algorithmId: component.algorithm.id,
        factoryOptions: component.genome.toFactoryOptions(),
      })),
    }
  }

  toJSON(): CompositeGenomeData {
    return {
      config: this.config.toJSON() as never,
      state: this.state.toJSON() as never,
      genomeOptions: structuredClone(this.genomeOptions),
      factoryOptions: this.toFactoryOptions(),
      components: this.components.map((component) => {
        const data = component.genome.toJSON()
        return {
          key: component.key,
          algorithmId: component.algorithm.id,
          config: data.config,
          state: data.state,
          genomeOptions: data.genomeOptions,
          factoryOptions: data.factoryOptions,
        }
      }),
    }
  }

  private assertCompatible(other: CompositeGenome): void {
    const left = compositeSchemaSignature(this.genomeOptions.components)
    const right = compositeSchemaSignature(other.genomeOptions.components)
    if (left !== right) {
      throw new Error(
        `Composite genome schema mismatch: ${left} versus ${right}`
      )
    }
  }

  private withGenomes(
    genomes: readonly AnyErasedGenome[],
    compositeRevision = this.compositeRevision
  ): CompositeGenome {
    return new CompositeGenome({
      components: this.components.map((component, index) => {
        const genome = genomes[index]
        if (genome == null) {
          throw new Error(`Composite clone is missing component ${index}`)
        }
        return { ...component, genome }
      }),
      config: this.config as CompositeConfigProvider,
      state: this.state as CompositeStateProvider,
      genomeOptions: this.genomeOptions,
      compositeRevision,
    })
  }
}
