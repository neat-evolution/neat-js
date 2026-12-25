import type { FitnessData } from '@neat-evolution/core'
import { describe, expect, test, vi } from 'vite-plus/test'

import { createEvaluationTransaction } from '../src/EvaluationTransaction.ts'

async function collect(transaction: AsyncIterable<FitnessData>) {
  const results: FitnessData[] = []
  for await (const result of transaction) {
    results.push(result)
  }
  return results
}

describe('EvaluationTransaction', () => {
  test('requires full iteration and an explicit exactly-once commit', async () => {
    const onCommit = vi.fn()
    const onAbort = vi.fn()
    const transaction = createEvaluationTransaction({
      async *results() {
        yield [0, 0, 1]
        yield [0, 1, 2]
      },
      onCommit,
      onAbort,
    })

    expect(transaction.state).toBe('open')
    await expect(collect(transaction)).resolves.toEqual([
      [0, 0, 1],
      [0, 1, 2],
    ])
    expect(transaction.state).toBe('ready')
    expect(onCommit).not.toHaveBeenCalled()

    transaction.commit()
    expect(transaction.state).toBe('committed')
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(() => transaction.commit()).toThrow('already committed')
    expect(onAbort).not.toHaveBeenCalled()
  })

  test('aborts when a consumer returns early, including after the final yield', async () => {
    const onCommit = vi.fn()
    const onAbort = vi.fn()
    const transaction = createEvaluationTransaction({
      async *results() {
        yield [0, 0, 1]
      },
      onCommit,
      onAbort,
    })

    for await (const _result of transaction) {
      break
    }

    expect(transaction.state).toBe('aborted')
    expect(onAbort).toHaveBeenCalledTimes(1)
    expect(() => transaction.commit()).toThrow('aborted')
    expect(onCommit).not.toHaveBeenCalled()
  })

  test('aborts and preserves the original schedule failure', async () => {
    const failure = new Error('schedule failed')
    const onAbort = vi.fn()
    const transaction = createEvaluationTransaction({
      async *results() {
        yield [0, 0, 1]
        throw failure
      },
      onCommit: vi.fn(),
      onAbort,
    })

    await expect(collect(transaction)).rejects.toBe(failure)
    expect(transaction.state).toBe('aborted')
    expect(onAbort).toHaveBeenCalledTimes(1)
  })
})
