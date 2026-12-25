import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'

const mocks = vi.hoisted(() => {
  const historicalBest = { id: 'historical-best' }
  const currentBest = { id: 'current-best' }
  const population = {
    best: vi.fn(() => currentBest),
  }
  return {
    currentBest,
    historicalBest,
    population,
    createPopulation: vi.fn(() => population),
    evolve: vi.fn(async () => historicalBest),
  }
})

vi.mock('../src/createPopulation.ts', () => ({
  createPopulation: mocks.createPopulation,
}))

vi.mock('@neat-evolution/evolution', async (importOriginal) => ({
  ...(await importOriginal()),
  evolve: mocks.evolve,
}))

import { neat } from '../src/neat.ts'

describe('neat', () => {
  beforeEach(() => {
    mocks.createPopulation.mockClear()
    mocks.evolve.mockClear()
    mocks.population.best.mockClear()
  })

  test('returns the historical best from evolve when the final population regresses', async () => {
    const result = await neat(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never
    )

    expect(mocks.evolve).toHaveBeenCalledWith(mocks.population, undefined)
    expect(result).toBe(mocks.historicalBest)
    expect(result).not.toBe(mocks.currentBest)
    expect(mocks.population.best).not.toHaveBeenCalled()
  })
})
