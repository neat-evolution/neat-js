export interface StepEpisodeInfo {
  episodeIndex: number
  type?: string
  phase?: string
  metadata?: Record<string, unknown>
}

export interface StepEpisodeResult {
  fitness: number
  episodeReturn: number
  totalSteps: number
  terminated: boolean
  truncated?: boolean
  metadata?: Record<string, unknown>
}

export interface StepOutcome<Info = unknown> {
  reward: number
  nextState: Float64Array
  terminated: boolean
  truncated: boolean
  info?: Info
}

/** Lifecycle that a step-based environment drives while it scores a phenotype. */
export interface StepAgent {
  act(observation: Float64Array): Float64Array
  completeStep(outcome: StepOutcome): void
  startEpisode(info: StepEpisodeInfo): void
  endEpisode(result: StepEpisodeResult): void
  /** Called once, after the last episode of an evaluation. */
  finalize(): void
}
