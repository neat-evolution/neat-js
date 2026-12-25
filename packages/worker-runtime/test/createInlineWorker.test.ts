import { describe, expect, it } from 'vite-plus/test'

import { createInlineWorker, Dispatcher, WorkerPool } from '../src/node.ts'

describe('createInlineWorker', () => {
  it('answers calls in this thread, with copies of the messages', async () => {
    const received: unknown[] = []
    const dispatcher = new Dispatcher(
      new WorkerPool({
        createWorker: () =>
          createInlineWorker((handler) => {
            handler.register<{ value: number }, number>(
              'ADD_ONE',
              (payload) => {
                received.push(payload)
                return payload.value + 1
              }
            )
            handler.register('FAIL', () => {
              throw new TypeError('no')
            })
            handler.ready()
          }),
        threadCount: 1,
      })
    )
    const payload = { value: 1 }

    await expect(dispatcher.call({ type: 'ADD_ONE', payload })).resolves.toBe(2)
    expect(received).toEqual([payload])
    expect(received[0]).not.toBe(payload)
    await expect(
      dispatcher.call({ type: 'FAIL', payload: null })
    ).rejects.toThrow('no')

    await dispatcher.terminate()
    await expect(dispatcher.call({ type: 'ADD_ONE', payload })).rejects.toThrow(
      'closed'
    )
  })
})
