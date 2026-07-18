import type { LinkKey, NodeKey } from '@neat-evolution/core'
import {
  type GenomeUpdate,
  type InitConfig,
  normalizeOwnedParameterValues,
  type OwnedParameterValue,
  ownedParameterContentSignature,
  ownedParameterValuesFromActions,
  type Phenotype,
} from '@neat-evolution/core'
import {
  createPhenotype as createNEATPhenotype,
  NEATAlgorithm,
  type NEATGenome,
  type NEATLink,
  type NEATNode,
} from '@neat-evolution/neat'
import type { RNG } from '@neat-evolution/utils'
import type {
  ExperimentalNEATGenomeData,
  ExperimentalNEATGenomeFactoryOptions,
} from './ExperimentalNEATContext.js'
import { attachExperimentalOwner } from './phenotypeBridge.js'
import {
  crossoverExperimentalPPOStates,
  reconcileExperimentalPPOState,
  validateAndCloneExperimentalPPOState,
} from './state.js'
import type {
  ExperimentalLearningStateOwner,
  ExperimentalPPOState,
  ExperimentalReproductionPolicy,
} from './types.js'

interface PendingExperimentalPPOState {
  sourceRevision: number
  sourceParameterContentSignature: string
  state: ExperimentalPPOState | undefined
}

export class ExperimentalNEATGenome implements ExperimentalLearningStateOwner {
  private base: NEATGenome
  private experimentalPPOState: ExperimentalPPOState | undefined
  private pendingExperimentalPPOState: PendingExperimentalPPOState | undefined
  private readonly reproductionPolicy: ExperimentalReproductionPolicy

  constructor(
    base: NEATGenome,
    reproductionPolicy: ExperimentalReproductionPolicy,
    state?: ExperimentalPPOState,
    pending?: PendingExperimentalPPOState
  ) {
    this.base = base
    this.reproductionPolicy = { ...reproductionPolicy }
    this.experimentalPPOState =
      state == null ? undefined : validateAndCloneExperimentalPPOState(state)
    this.pendingExperimentalPPOState =
      pending == null ? undefined : structuredClone(pending)
  }

  get baseGenome(): NEATGenome {
    return this.base
  }

  get config(): NEATGenome['config'] {
    return this.base.config
  }

  get state(): NEATGenome['state'] {
    return this.base.state
  }

  get genomeOptions(): NEATGenome['genomeOptions'] {
    return this.base.genomeOptions
  }

  get initConfig(): InitConfig {
    return this.base.initConfig
  }

  get revision(): number {
    return this.base.revision
  }

  get inputs(): Map<NodeKey, NEATNode> {
    return this.base.inputs
  }

  get hiddenNodes(): Map<NodeKey, NEATNode> {
    return this.base.hiddenNodes
  }

  get outputs(): Map<NodeKey, NEATNode> {
    return this.base.outputs
  }

  get links(): Map<LinkKey, NEATLink> {
    return this.base.links
  }

  clone(): ExperimentalNEATGenome {
    return new ExperimentalNEATGenome(
      this.base.clone(),
      this.reproductionPolicy,
      this.experimentalPPOState,
      this.pendingExperimentalPPOState
    )
  }

  crossover(
    other: ExperimentalNEATGenome,
    fitness: number,
    otherFitness: number,
    rng: RNG
  ): ExperimentalNEATGenome {
    const child = this.base.crossover(other.base, fitness, otherFitness, rng)
    const parameters = ownedParametersForNEATGenome(child)
    const state = crossoverExperimentalPPOStates(
      this.experimentalPPOState,
      other.experimentalPPOState,
      parameters,
      this.reproductionPolicy,
      rng.derive('experimental-ppo-crossover')
    )
    return new ExperimentalNEATGenome(child, this.reproductionPolicy, state)
  }

  async mutate(rng: RNG): Promise<void> {
    await this.base.mutate(rng)
    this.experimentalPPOState = reconcileExperimentalPPOState(
      this.experimentalPPOState,
      ownedParametersForNEATGenome(this.base),
      this.reproductionPolicy
    )
    this.pendingExperimentalPPOState = undefined
  }

  commitUpdateRevision(
    sourceRevision: number,
    successorRevision: number
  ): void {
    this.base.commitUpdateRevision(sourceRevision, successorRevision)
  }

  distance(other: ExperimentalNEATGenome): number {
    return this.base.distance(other.base)
  }

  insertLink(link: NEATLink, isSafe?: boolean): void {
    this.base.insertLink(link, isSafe)
  }

  toJSON(): ExperimentalNEATGenomeData {
    return {
      config: this.base.config.toJSON(),
      state: this.base.state.toJSON(),
      genomeOptions: this.base.genomeOptions,
      factoryOptions: this.toFactoryOptions(),
    }
  }

  toFactoryOptions(): ExperimentalNEATGenomeFactoryOptions {
    return {
      ...this.base.toFactoryOptions(),
      ...(this.experimentalPPOState == null
        ? {}
        : {
            experimentalPPOState: validateAndCloneExperimentalPPOState(
              this.experimentalPPOState
            ),
          }),
    }
  }

  createExperimentalPhenotype(): Phenotype {
    return attachExperimentalOwner(createNEATPhenotype(this.base), this)
  }

  getExperimentalPPOState(): ExperimentalPPOState | undefined {
    return this.experimentalPPOState == null
      ? undefined
      : validateAndCloneExperimentalPPOState(this.experimentalPPOState)
  }

  stageExperimentalPPOState(
    sourceParameters: readonly OwnedParameterValue[],
    state: ExperimentalPPOState | undefined
  ): void {
    this.pendingExperimentalPPOState = {
      sourceRevision: this.revision,
      sourceParameterContentSignature:
        ownedParameterContentSignature(sourceParameters),
      state:
        state == null ? undefined : validateAndCloneExperimentalPPOState(state),
    }
  }

  applyExperimentalGenomeUpdate(update: GenomeUpdate): void {
    const pending = this.pendingExperimentalPPOState
    if (pending == null) {
      throw new Error('Experimental genome update is missing staged PPO state')
    }
    if (pending.sourceRevision !== update.sourceRevision) {
      throw new Error('Experimental PPO state source revision mismatch')
    }
    if (
      pending.sourceParameterContentSignature !==
      update.sourceParameterContentSignature
    ) {
      throw new Error('Experimental PPO state source content mismatch')
    }

    const successor = this.base.clone()
    NEATAlgorithm.applyGenomeUpdate(successor, update)
    const nextState = reconcileExperimentalPPOState(
      pending.state,
      update.parameters,
      { ...this.reproductionPolicy, optimizerMutation: 'retain' }
    )
    this.base = successor
    this.experimentalPPOState = nextState
    this.pendingExperimentalPPOState = undefined
  }
}

export function ownedParametersForNEATGenome(
  genome: NEATGenome
): OwnedParameterValue[] {
  const phenotype = createNEATPhenotype(genome)
  const ownership = phenotype.parameterOwnership
  if (ownership.kind !== 'direct') {
    throw new Error('Experimental NEAT phenotype must use direct ownership')
  }
  return normalizeOwnedParameterValues(
    ownedParameterValuesFromActions(
      phenotype.actions,
      ownership.ownerId,
      ownership.parameterIds
    )
  )
}
