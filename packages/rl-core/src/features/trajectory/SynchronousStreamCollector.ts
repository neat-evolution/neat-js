import type { BaseStepTransition } from '../step-agent/core/StepTypes.js'

export const SYNCHRONOUS_STREAM_COLLECTOR_STATE_VERSION = 1 as const

export interface SynchronousStreamCollectorConfig {
  streamCount: number
  rolloutLength: number
}

export interface SynchronousStreamBatch<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  trajectories: TTransition[][]
  transitions: TTransition[]
}

export interface SynchronousStreamCollectorState<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  version: typeof SYNCHRONOUS_STREAM_COLLECTOR_STATE_VERSION
  config: SynchronousStreamCollectorConfig
  trajectories: TTransition[][]
}

/**
 * Collect one chronological trajectory per independent environment stream.
 * A batch is released only when every stream reaches the same rollout horizon.
 */
export class SynchronousStreamCollector<
  TTransition extends BaseStepTransition = BaseStepTransition,
> {
  private readonly trajectories: TTransition[][]
  private readonly streamCount: number
  private readonly rolloutLength: number

  constructor(
    config: SynchronousStreamCollectorConfig,
    state?: SynchronousStreamCollectorState<TTransition>
  ) {
    if (!Number.isSafeInteger(config.streamCount) || config.streamCount <= 0) {
      throw new Error('Synchronous collector stream count must be positive')
    }
    if (
      !Number.isSafeInteger(config.rolloutLength) ||
      config.rolloutLength <= 0
    ) {
      throw new Error('Synchronous collector rollout length must be positive')
    }
    this.streamCount = config.streamCount
    this.rolloutLength = config.rolloutLength
    this.trajectories = Array.from({ length: config.streamCount }, () => [])
    if (state != null) this.restore(state)
  }

  push(
    streamIndex: number,
    transition: TTransition
  ): SynchronousStreamBatch<TTransition> | null {
    const trajectory = this.requireStream(streamIndex)
    if (trajectory.length >= this.rolloutLength) {
      throw new Error(
        `Synchronous collector stream ${streamIndex} is already at its rollout horizon`
      )
    }
    trajectory.push(transition)
    if (
      !this.trajectories.every((item) => item.length === this.rolloutLength)
    ) {
      return null
    }
    const trajectories = this.trajectories.map((item) => item.splice(0))
    return {
      trajectories,
      transitions: trajectories.flat(),
    }
  }

  length(streamIndex: number): number {
    return this.requireStream(streamIndex).length
  }

  isEmpty(): boolean {
    return this.trajectories.every((trajectory) => trajectory.length === 0)
  }

  toJSON(): SynchronousStreamCollectorState<TTransition> {
    return {
      version: SYNCHRONOUS_STREAM_COLLECTOR_STATE_VERSION,
      config: {
        streamCount: this.streamCount,
        rolloutLength: this.rolloutLength,
      },
      trajectories: structuredClone(this.trajectories),
    }
  }

  private requireStream(streamIndex: number): TTransition[] {
    if (
      !Number.isSafeInteger(streamIndex) ||
      streamIndex < 0 ||
      streamIndex >= this.streamCount
    ) {
      throw new Error(`Invalid synchronous collector stream ${streamIndex}`)
    }
    const trajectory = this.trajectories[streamIndex]
    if (trajectory == null) {
      throw new Error(`Missing synchronous collector stream ${streamIndex}`)
    }
    return trajectory
  }

  private restore(state: SynchronousStreamCollectorState<TTransition>): void {
    if (state.version !== SYNCHRONOUS_STREAM_COLLECTOR_STATE_VERSION) {
      throw new Error(
        `Unsupported synchronous collector state version ${state.version}`
      )
    }
    if (
      state.config.streamCount !== this.streamCount ||
      state.config.rolloutLength !== this.rolloutLength ||
      state.trajectories.length !== this.streamCount
    ) {
      throw new Error('Synchronous collector state configuration mismatch')
    }
    for (let index = 0; index < this.streamCount; index++) {
      const source = state.trajectories[index]
      if (source == null || source.length > this.rolloutLength) {
        throw new Error(`Invalid synchronous collector stream state ${index}`)
      }
      this.trajectories[index]?.push(...structuredClone(source))
    }
  }
}
