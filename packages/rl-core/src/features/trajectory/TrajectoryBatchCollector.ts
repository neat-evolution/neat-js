import type { BaseStepTransition } from '../step-agent/core/StepTypes.js'

export interface TrajectoryBatchCollectorConfig {
  rolloutLength: number | 'episode'
  batchTransitions: number
  minRolloutLength?: number
}

export interface TrajectoryBatch<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  transitions: TTransition[]
  episodeIndices: number[]
  completedBy: 'length' | 'episode' | 'batch'
}

export const TRAJECTORY_BATCH_COLLECTOR_STATE_VERSION = 1 as const

export interface TrajectoryBatchCollectorState<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  version: typeof TRAJECTORY_BATCH_COLLECTOR_STATE_VERSION
  config: Required<TrajectoryBatchCollectorConfig>
  currentEpisodeIndex: number
  currentEpisodeTransitions: TTransition[]
  batchTransitions: TTransition[]
  batchEpisodeIndices: number[]
}

export class TrajectoryBatchCollector<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  private readonly currentEpisodeTransitions: TTransition[] = []
  private readonly batchTransitions: TTransition[] = []
  private readonly batchEpisodeIndices: number[] = []
  private readonly minRolloutLength: number
  private readonly rolloutLength: number | 'episode'
  private readonly targetBatchTransitions: number
  private currentEpisodeIndex = 0

  constructor(
    config: TrajectoryBatchCollectorConfig,
    state?: TrajectoryBatchCollectorState<TTransition>
  ) {
    if (
      config.rolloutLength !== 'episode' &&
      (!Number.isInteger(config.rolloutLength) || config.rolloutLength <= 0)
    ) {
      throw new Error('Trajectory rollout length must be a positive integer')
    }
    if (
      !Number.isInteger(config.batchTransitions) ||
      config.batchTransitions <= 0
    ) {
      throw new Error('Trajectory batch transitions must be a positive integer')
    }
    if (
      config.minRolloutLength !== undefined &&
      (!Number.isInteger(config.minRolloutLength) ||
        config.minRolloutLength <= 0)
    ) {
      throw new Error(
        'Trajectory minimum rollout length must be a positive integer'
      )
    }
    if (
      config.rolloutLength !== 'episode' &&
      config.minRolloutLength !== undefined &&
      config.minRolloutLength > config.rolloutLength
    ) {
      throw new Error(
        'Trajectory minimum rollout length cannot exceed rollout length'
      )
    }
    this.rolloutLength = config.rolloutLength
    this.targetBatchTransitions = config.batchTransitions
    this.minRolloutLength = config.minRolloutLength ?? 1
    if (state != null) this.restore(state)
  }

  toJSON(): TrajectoryBatchCollectorState<TTransition> {
    return {
      version: TRAJECTORY_BATCH_COLLECTOR_STATE_VERSION,
      config: {
        rolloutLength: this.rolloutLength,
        batchTransitions: this.targetBatchTransitions,
        minRolloutLength: this.minRolloutLength,
      },
      currentEpisodeIndex: this.currentEpisodeIndex,
      currentEpisodeTransitions: structuredClone(
        this.currentEpisodeTransitions
      ),
      batchTransitions: structuredClone(this.batchTransitions),
      batchEpisodeIndices: [...this.batchEpisodeIndices],
    }
  }

  startEpisode(episodeIndex: number): void {
    this.currentEpisodeIndex = episodeIndex
    this.currentEpisodeTransitions.length = 0
  }

  push(transition: TTransition): TrajectoryBatch<TTransition> | null {
    this.currentEpisodeTransitions.push(transition)
    if (
      this.rolloutLength !== 'episode' &&
      this.currentEpisodeTransitions.length >= this.rolloutLength
    ) {
      this.appendCurrentEpisodeChunk()
      return this.captureIfReady('length')
    }
    return null
  }

  endEpisode(): TrajectoryBatch<TTransition> | null {
    this.appendCurrentEpisodeChunk()
    return this.captureIfReady('episode')
  }

  flush(): TrajectoryBatch<TTransition> | null {
    this.appendCurrentEpisodeChunk()
    if (this.batchTransitions.length < this.minRolloutLength) {
      return null
    }
    return this.capture('batch')
  }

  private appendCurrentEpisodeChunk(): void {
    if (this.currentEpisodeTransitions.length < this.minRolloutLength) {
      this.currentEpisodeTransitions.length = 0
      return
    }
    this.batchTransitions.push(...this.currentEpisodeTransitions)
    this.batchEpisodeIndices.push(this.currentEpisodeIndex)
    this.currentEpisodeTransitions.length = 0
  }

  private captureIfReady(
    completedBy: TrajectoryBatch<TTransition>['completedBy']
  ): TrajectoryBatch<TTransition> | null {
    if (this.batchTransitions.length < this.targetBatchTransitions) {
      return null
    }
    return this.capture(completedBy)
  }

  private capture(
    completedBy: TrajectoryBatch<TTransition>['completedBy']
  ): TrajectoryBatch<TTransition> {
    const batch: TrajectoryBatch<TTransition> = {
      transitions: this.batchTransitions.slice(),
      episodeIndices: this.batchEpisodeIndices.slice(),
      completedBy,
    }
    this.batchTransitions.length = 0
    this.batchEpisodeIndices.length = 0
    return batch
  }

  private restore(state: TrajectoryBatchCollectorState<TTransition>): void {
    if (state.version !== TRAJECTORY_BATCH_COLLECTOR_STATE_VERSION) {
      throw new Error(
        `Unsupported trajectory collector state version ${state.version}`
      )
    }
    if (
      state.config.rolloutLength !== this.rolloutLength ||
      state.config.batchTransitions !== this.targetBatchTransitions ||
      state.config.minRolloutLength !== this.minRolloutLength
    ) {
      throw new Error('Trajectory collector state configuration mismatch')
    }
    if (!Number.isSafeInteger(state.currentEpisodeIndex)) {
      throw new Error('Trajectory collector episode index must be an integer')
    }
    for (const episodeIndex of state.batchEpisodeIndices) {
      if (!Number.isSafeInteger(episodeIndex)) {
        throw new Error(
          'Trajectory collector batch episode indices must be integers'
        )
      }
    }
    this.currentEpisodeIndex = state.currentEpisodeIndex
    this.currentEpisodeTransitions.push(
      ...structuredClone(state.currentEpisodeTransitions)
    )
    this.batchTransitions.push(...structuredClone(state.batchTransitions))
    this.batchEpisodeIndices.push(...state.batchEpisodeIndices)
  }
}
