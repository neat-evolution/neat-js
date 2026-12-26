import { afterEach, describe, expect, it } from 'vite-plus/test'

import {
  createInlineWorker,
  Dispatcher,
  type HandlerBase,
  WorkerPool,
} from '../src/node.ts'

let pool: WorkerPool | undefined

afterEach(() => pool?.terminate())

/** Workers that need a first message, `START`. `WAIT` answers when `finish` is called. */
function createPool(threadCount: number) {
  const started: string[] = []
  let finish: () => void = () => undefined
  const finished = new Promise<void>((resolve) => {
    finish = resolve
  })
  pool = new WorkerPool({
    threadCount,
    createWorker: () =>
      createInlineWorker((handler: HandlerBase) => {
        handler.register<string, null>('START', (name, { message }) => {
          if (name === 'broken') throw new Error('cannot start')
          started.push(name)
          const channel = handler.channel(message.meta?.channel ?? '')
          channel.register('NAME', () => name)
          channel.register('ASK', () => channel.call({ type: 'WHO' } as never))
          channel.register('WAIT', async () => {
            await finished
            return name
          })
          return null
        })
        handler.ready()
      }),
  })
  return { pool, started, finish }
}

function createDispatcher(shared: WorkerPool, name: string): Dispatcher {
  const dispatcher = new Dispatcher(shared)
  dispatcher.startWith({ type: 'START', payload: name })
  return dispatcher
}

const call = (dispatcher: Dispatcher, type: string) =>
  dispatcher.call({ type, payload: null })

describe('several dispatchers on one pool', () => {
  it('each get the answers to their own calls', async () => {
    const shared = createPool(2)
    const names = ['a', 'b', 'c']
    const dispatchers = names.map((name) => createDispatcher(shared.pool, name))
    const answers = await Promise.all(
      [...dispatchers, ...dispatchers].map((each) => call(each, 'NAME'))
    )
    expect(answers).toEqual([...names, ...names])
  })

  it('each answer only what their own part of a worker asks', async () => {
    const shared = createPool(1)
    const [a, b] = ['a', 'b'].map((name) => {
      const dispatcher = createDispatcher(shared.pool, name)
      dispatcher.addMessageHandler('WHO', () => `parent of ${name}`)
      return dispatcher
    }) as [Dispatcher, Dispatcher]
    await expect(call(a, 'ASK')).resolves.toBe('parent of a')
    await expect(call(b, 'ASK')).resolves.toBe('parent of b')
  })

  it('send the first message once to each worker, also when another one is busy', async () => {
    const shared = createPool(2)
    const a = createDispatcher(shared.pool, 'a')
    const waiting = call(a, 'WAIT')
    const b = createDispatcher(shared.pool, 'b')
    await call(b, 'NAME')
    await call(b, 'NAME')
    expect(shared.started).toEqual(['a', 'b'])

    shared.finish()
    await waiting
    await Promise.all([call(b, 'WAIT'), call(b, 'WAIT')])
    expect(shared.started).toEqual(['a', 'b', 'b'])
  })

  it('fail when their first message fails, and the others go on', async () => {
    const shared = createPool(1)
    const broken = createDispatcher(shared.pool, 'broken')
    const good = createDispatcher(shared.pool, 'good')
    await expect(call(broken, 'NAME')).rejects.toThrow('cannot start')
    await expect(call(broken, 'NAME')).rejects.toThrow('cannot start')
    await expect(call(good, 'NAME')).resolves.toBe('good')
  })
})

describe('leave', () => {
  it('fails every call at once, and keeps a busy worker until it is done', async () => {
    const shared = createPool(1)
    const a = createDispatcher(shared.pool, 'a')
    const b = createDispatcher(shared.pool, 'b')
    const running = call(a, 'WAIT')
    await expect.poll(() => a.pendingCallCount).toBe(1)
    const waiting = call(a, 'NAME')
    const next = call(b, 'NAME')

    const failed = Promise.allSettled([running, waiting])
    a.leave()
    for (const { status } of await failed) expect(status).toBe('rejected')
    expect(shared.pool.getAvailableWorkers()).toHaveLength(0)
    expect(shared.started).toEqual(['a'])

    shared.finish()
    await expect(next).resolves.toBe('b')
    await expect(call(a, 'NAME')).rejects.toThrow('closed')
    await expect(call(b, 'NAME')).resolves.toBe('b')
  })

  it('ends a call whose worker waits for an answer from this side', async () => {
    const shared = createPool(1)
    const a = createDispatcher(shared.pool, 'a')
    const b = createDispatcher(shared.pool, 'b')
    let answer: ((name: string) => void) | undefined
    a.addMessageHandler(
      'WHO',
      () =>
        new Promise((resolve) => {
          answer = resolve
        })
    )
    const asking = call(a, 'ASK').catch((error: unknown) => String(error))
    await expect.poll(() => answer).toBeDefined()
    const next = call(b, 'NAME')
    a.leave()
    answer?.('too late')
    expect(await asking).toContain('closed')
    await expect(next).resolves.toBe('b')
  })

  it('fails later calls at once, also when all workers are busy', async () => {
    const shared = createPool(1)
    const a = createDispatcher(shared.pool, 'a')
    const b = createDispatcher(shared.pool, 'b')
    const running = call(b, 'WAIT')
    await expect.poll(() => b.pendingCallCount).toBe(1)
    a.leave()
    await expect(call(a, 'NAME')).rejects.toThrow('closed')
    expect(b.pendingCallCount).toBe(1)
    shared.finish()
    await expect(running).resolves.toBe('b')
  })

  it('lets the workers forget the dispatcher', async () => {
    const shared = createPool(1)
    const a = createDispatcher(shared.pool, 'a')
    const b = createDispatcher(shared.pool, 'b')
    await Promise.all([call(a, 'NAME'), call(b, 'NAME')])

    // Let `b` speak for `a`, because `a` cannot ask any more after it left.
    Reflect.set(b, 'channel', Reflect.get(a, 'channel'))
    await expect(call(b, 'NAME')).resolves.toBe('a')
    a.leave()
    await expect(call(b, 'NAME')).rejects.toThrow('No worker handler')
  })
})
