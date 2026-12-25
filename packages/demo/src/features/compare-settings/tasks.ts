import { Activation, type OutputActivationSpec } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
  oneHotAccuracy,
} from '@neat-evolution/dataset-environment'
import type { Environment } from '@neat-evolution/environment'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG, type RNG } from '@neat-evolution/utils'

/** A small task that says something about settings within seconds. */
export interface Task {
  outputActivation: OutputActivationSpec
  environment: Environment
  /** Score a champion on examples that it did not learn from, from 0 to 1. */
  test: (executor: StaticExecutor) => number
}

const createTaskEnvironment = (
  inputs: number,
  outputs: number,
  evaluate: (executor: StaticExecutor, rng: RNG) => number
): Environment<null> => ({
  description: { inputs, outputs },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor, context) => {
    if (context?.rng == null) throw new Error('The task needs an RNG')
    return evaluate(executor, context.rng)
  },
})

const indexOfMax = (values: ArrayLike<number>): number => {
  let best = 0
  for (let i = 1; i < values.length; i++) {
    if ((values[i] ?? 0) > (values[best] ?? 0)) best = i
  }
  return best
}

/** Two inputs. It needs a hidden node and a bias. */
function createXor(): Task {
  const cases = [
    [0, 0, 0],
    [0, 1, 1],
    [1, 0, 1],
    [1, 1, 0],
  ] as const
  const score = (executor: StaticExecutor): number => {
    let error = 0
    for (const [a, b, expected] of cases) {
      error += ((executor.forward([a, b])[0] ?? 0) - expected) ** 2
    }
    return 1 - error / cases.length
  }
  return {
    outputActivation: Activation.Sigmoid,
    environment: createTaskEnvironment(2, 1, score),
    test: score,
  }
}

/** Four inputs, three classes, and 90 flowers to learn from. The other 60 are the test. */
async function createIris(seed: string): Promise<Task> {
  const dataset = await loadDataset({
    ...defaultDatasetOptions,
    dataset: new URL('../../../generated/iris', import.meta.url).pathname,
    validationFraction: 0,
    testFraction: 0.4,
    stratify: true,
    standardizeInputs: true,
    seed,
  })
  return {
    outputActivation: [[3, Activation.Softmax]],
    environment: new DatasetEnvironment(dataset, {
      selectionSplit: 'training',
    }),
    test: (executor) =>
      oneHotAccuracy(
        dataset.testTargets,
        executor.forwardBatch(dataset.testInputs)
      ),
  }
}

/** 48 inputs, 8 classes. Which eighth of a circle of sensors sees the most? Chance is 0.125. */
function createSectors(seed: string): Task {
  const createExamples = (label: string, count: number) => {
    const rng = createRNG(label)
    return Array.from({ length: count }, () => {
      const input = Array.from({ length: 48 }, () =>
        rng.gen() < 0.5 ? rng.gen() : 0
      )
      const sums = Array.from({ length: 8 }, (_, sector) =>
        input
          .slice(sector * 6, sector * 6 + 6)
          .reduce((sum, value) => sum + value, 0)
      )
      return { input, expected: indexOfMax(sums) }
    })
  }
  const training = createExamples(`${seed}:training`, 160)
  const tests = createExamples('sectors:test', 800)
  return {
    outputActivation: [[8, Activation.Softmax]],
    environment: createTaskEnvironment(48, 8, (executor) => {
      let logLikelihood = 0
      for (const { input, expected } of training) {
        const chance = executor.forward(input)[expected] ?? 0
        logLikelihood += Math.log(Math.max(1e-9, chance))
      }
      return Math.exp(logLikelihood / training.length)
    }),
    test: (executor) =>
      tests.filter(
        ({ input, expected }) =>
          indexOfMax(executor.forward(input)) === expected
      ).length / tests.length,
  }
}

const COLUMNS = 11
const ROWS = 6
const VIEW = 3
const STEPS = 60

/** Rocks fall on a ring of columns. Returns the share of the steps that the player survived. */
function playDodge(executor: StaticExecutor, rng: RNG): number {
  const rows = Array.from({ length: ROWS }, () => new Uint8Array(COLUMNS))
  let player = 0
  for (let step = 0; step < STEPS; step++) {
    const input: number[] = []
    for (const row of rows) {
      for (let dx = -VIEW; dx <= VIEW; dx++) {
        input.push(row[(player + dx + COLUMNS) % COLUMNS] ?? 0)
      }
    }
    const move = indexOfMax(executor.forward(input)) - 1
    player = (player + move + COLUMNS) % COLUMNS
    rows.shift()
    const row = Uint8Array.from({ length: COLUMNS }, () =>
      rng.gen() < 0.3 ? 1 : 0
    )
    row[rng.genIntRange(0, COLUMNS)] = 0
    rows.push(row)
    if (rows[0]?.[player] === 1) return step / STEPS
  }
  return 1
}

/** 42 inputs, 3 moves. A game in which the rocks are different in every generation. */
function createDodge(): Task {
  const play = (executor: StaticExecutor, rng: RNG, games: number): number => {
    let sum = 0
    for (let game = 0; game < games; game++) {
      sum += playDodge(executor, rng.derive(`game:${game}`))
    }
    return sum / games
  }
  return {
    outputActivation: [[3, Activation.Softmax]],
    environment: createTaskEnvironment(
      (2 * VIEW + 1) * ROWS,
      3,
      (executor, rng) => play(executor, rng, 12)
    ),
    test: (executor) => play(executor, createRNG('dodge:test'), 300),
  }
}

export const tasks = {
  xor: createXor,
  iris: createIris,
  sectors: createSectors,
  dodge: createDodge,
} satisfies Record<string, (seed: string) => Task | Promise<Task>>

export type TaskName = keyof typeof tasks
