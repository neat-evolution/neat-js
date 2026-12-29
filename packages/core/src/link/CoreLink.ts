import type { RNG } from '@neat-evolution/utils'
import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigLinkOptionsOf,
  LinkFactoryOptionsOf,
  LinkTypeOf,
  StateLinkDataOf,
  StateLinkOf,
} from '../contexts/helpers.ts'
import type { NodeKey } from '../node/nodeRefToKey.ts'
import type { InnovationKey } from '../state/hashInnovationKey.ts'

import type { Link } from './Link.ts'
import type { LinkData } from './LinkData.ts'
import type { LinkFactory } from './LinkFactory.ts'
import type { LinkFactoryOptions } from './LinkFactoryOptions.ts'
import { toLinkKey } from './linkRefToKey.ts'

export class CoreLink<Ctx extends AlgorithmContext> implements Link<Ctx> {
  public from: NodeKey
  public to: NodeKey

  // Link
  public weight: number
  public innovation: InnovationKey
  public recurrent?: boolean

  // LinkExtension
  public readonly config: ConfigLinkOptionsOf<Ctx>
  public readonly state: StateLinkOf<Ctx>

  // LinkFactory
  public readonly createLink: LinkFactory<Ctx>

  constructor(
    factoryOptions: LinkFactoryOptionsOf<Ctx>,
    config: ConfigLinkOptionsOf<Ctx>,
    state: StateLinkOf<Ctx>,
    createLink: LinkFactory<Ctx>
  ) {
    this.from = factoryOptions.from
    this.to = factoryOptions.to
    this.weight = factoryOptions.weight
    this.innovation = factoryOptions.innovation
    if (factoryOptions.recurrent === true) {
      this.recurrent = true
    }

    this.config = config
    this.state = state
    this.createLink = createLink
  }

  /**
   * Creates a new link; Only async in des-hyperneat
   */
  public identity(
    linkFactoryOptions: LinkFactoryOptions,
    _rng?: RNG
  ): LinkTypeOf<Ctx> | Promise<LinkTypeOf<Ctx>> {
    return this.createLink(linkFactoryOptions, this.config, this.state)
  }

  public cloneWith(linkFactoryOptions: LinkFactoryOptions): LinkTypeOf<Ctx> {
    return this.createLink(linkFactoryOptions, this.config, this.state)
  }

  public clone(): LinkTypeOf<Ctx> {
    return this.createLink(this.toFactoryOptions(), this.config, this.state)
  }

  crossover(
    other: LinkTypeOf<Ctx>,
    _fitness: number,
    _otherFitness: number,
    _rng: RNG
  ): LinkTypeOf<Ctx> {
    if (
      this.from !== other.from ||
      this.to !== other.to ||
      this.innovation !== other.innovation
    ) {
      throw new Error('Mismatch in crossover')
    }
    const factoryOptions = this.toFactoryOptions()
    factoryOptions.weight = (this.weight + other.weight) / 2
    return this.createLink(factoryOptions, this.config, this.state)
  }

  distance(other: LinkTypeOf<Ctx>): number {
    return Math.tanh(Math.abs(this.weight - other.weight))
  }

  toString(): string {
    return String(toLinkKey(this.from, this.to))
  }

  toJSON(): LinkData<
    LinkFactoryOptionsOf<Ctx>,
    ConfigLinkOptionsOf<Ctx>,
    StateLinkDataOf<Ctx>
  > {
    return {
      config: this.config,
      state: this.state?.toJSON() ?? null,
      factoryOptions: this.toFactoryOptions(),
    } as LinkData<
      LinkFactoryOptionsOf<Ctx>,
      ConfigLinkOptionsOf<Ctx>,
      StateLinkDataOf<Ctx>
    >
  }

  toFactoryOptions(): LinkFactoryOptionsOf<Ctx> {
    const options: LinkFactoryOptions = {
      from: this.from,
      to: this.to,
      weight: this.weight,
      innovation: this.innovation,
    }
    if (this.recurrent === true) {
      options.recurrent = true
    }
    return options as LinkFactoryOptionsOf<Ctx>
  }
}
