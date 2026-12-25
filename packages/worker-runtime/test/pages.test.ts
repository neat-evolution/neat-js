import { describe, expect, it } from 'vite-plus/test'

import {
  chooseWorkerPageSize,
  createWorkerPages,
  DEFAULT_MAX_WORKER_PAGE_SIZE,
} from '../src/index.js'

describe('worker pages', () => {
  it('sizes for two scheduling rounds and caps worker-side memory', () => {
    expect(chooseWorkerPageSize(24, 3)).toBe(4)
    expect(chooseWorkerPageSize(100, 8)).toBe(7)
    expect(chooseWorkerPageSize(100, 2)).toBe(16)
    expect(chooseWorkerPageSize(0, 8)).toBe(1)
    expect(DEFAULT_MAX_WORKER_PAGE_SIZE).toBe(16)
  })

  it('creates stable bounded pages for the chosen size', () => {
    const items = Array.from({ length: 19 }, (_, index) => ({ index }))
    const pages = createWorkerPages(
      items,
      chooseWorkerPageSize(items.length, 3)
    )

    expect(pages.map(({ length }) => length)).toEqual([4, 4, 4, 4, 3])
    expect(pages.flat()).toEqual(items)
    expect(pages[0]?.[0]).toBe(items[0])
  })

  it('rejects an unusable page size', () => {
    expect(() => createWorkerPages([1], 0)).toThrow(
      'pageSize must be a positive integer'
    )
    expect(() => chooseWorkerPageSize(1, 0)).toThrow(
      'workerCount must be a positive integer'
    )
  })
})
