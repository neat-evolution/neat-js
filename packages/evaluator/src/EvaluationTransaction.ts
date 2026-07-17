import type { FitnessData } from '@neat-evolution/core'

export type EvaluationTransactionState =
  | 'open'
  | 'ready'
  | 'committed'
  | 'aborted'

export interface EvaluationTransaction extends AsyncIterable<FitnessData> {
  readonly state: EvaluationTransactionState
  commit(): void
  abort(): void
}

export interface EvaluationTransactionOptions {
  results(): AsyncIterable<FitnessData>
  onCommit(): void
  onAbort?(): void
}

class DefaultEvaluationTransaction implements EvaluationTransaction {
  private currentState: EvaluationTransactionState = 'open'
  private iteratorStarted = false
  private readonly options: EvaluationTransactionOptions

  constructor(options: EvaluationTransactionOptions) {
    this.options = options
  }

  get state(): EvaluationTransactionState {
    return this.currentState
  }

  async *[Symbol.asyncIterator](): AsyncIterator<FitnessData> {
    if (this.iteratorStarted) {
      throw new Error('Evaluation transaction can only be iterated once')
    }
    if (this.currentState !== 'open') {
      throw new Error(`Evaluation transaction is ${this.currentState}`)
    }
    this.iteratorStarted = true
    let completed = false
    try {
      for await (const result of this.options.results()) {
        yield result
      }
      completed = true
      if (this.currentState === 'open') {
        this.currentState = 'ready'
      }
    } catch (error) {
      try {
        this.abort()
      } catch {
        // Preserve the evaluation failure rather than masking it with cleanup.
      }
      throw error
    } finally {
      if (!completed && this.currentState === 'open') {
        this.abort()
      }
    }
  }

  commit(): void {
    if (this.currentState === 'committed') {
      throw new Error('Evaluation transaction already committed')
    }
    if (this.currentState !== 'ready') {
      throw new Error(
        `Cannot commit evaluation transaction: ${this.currentState}`
      )
    }
    try {
      this.options.onCommit()
      this.currentState = 'committed'
    } catch (error) {
      this.currentState = 'aborted'
      this.options.onAbort?.()
      throw error
    }
  }

  abort(): void {
    if (this.currentState === 'committed') {
      throw new Error('Cannot abort a committed evaluation transaction')
    }
    if (this.currentState === 'aborted') return
    this.currentState = 'aborted'
    this.options.onAbort?.()
  }
}

export function createEvaluationTransaction(
  options: EvaluationTransactionOptions
): EvaluationTransaction {
  return new DefaultEvaluationTransaction(options)
}
