import { Activation, type OutputActivationSpec } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
  oneHotAccuracy,
} from '@neat-evolution/dataset-environment'
import type {
  Environment,
  EnvironmentSubstrate,
} from '@neat-evolution/environment'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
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
  evaluate: (executor: StaticExecutor, rng: RNG) => number,
  substrate?: EnvironmentSubstrate
): Environment<null> => ({
  description: {
    inputs,
    outputs,
    ...(substrate != null ? { substrate } : {}),
  },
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

/** Dark and light stripes in the shape of a V, so the picture is mirrored and repeats. */
const isDark = (x: number, y: number): boolean =>
  Math.cos(9 * Math.abs(x) + 4 * y) > 0

/** The middles of `side` by `side` fields on the square from -1 to 1. */
const createGrid = (side: number): Point[] =>
  Array.from({ length: side ** 2 }, (_, i) => [
    ((i % side) + 0.5) * (2 / side) - 1,
    (Math.floor(i / side) + 0.5) * (2 / side) - 1,
  ])

/** A picture to learn from 256 points. The test asks for other points. Chance is 0.5. */
function createStripes(): Task {
  const training = createGrid(16)
  const tests = createGrid(37)
  return {
    outputActivation: Activation.Sigmoid,
    environment: createTaskEnvironment(2, 1, (executor) => {
      let error = 0
      for (const [x, y] of training) {
        const expected = isDark(x, y) ? 1 : 0
        error += ((executor.forward([x, y])[0] ?? 0) - expected) ** 2
      }
      return 1 - error / training.length
    }),
    test: (executor) =>
      tests.filter(
        ([x, y]) => (executor.forward([x, y])[0] ?? 0) > 0.5 === isDark(x, y)
      ).length / tests.length,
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

/** Points on a circle, in the middle of `count` equal parts. */
const circle = (count: number): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * (i + 0.5)) / count
    return [Math.cos(angle), Math.sin(angle)]
  })

/** Which eighth of a circle of sensors sees the most? Chance is 0.125. */
function createSectors(seed: string, sensors: number): Task {
  const size = sensors / 8
  const createExamples = (label: string, count: number) => {
    const rng = createRNG(label)
    return Array.from({ length: count }, () => {
      const input = Array.from({ length: sensors }, () =>
        rng.gen() < 0.5 ? rng.gen() : 0
      )
      const sums = Array.from({ length: 8 }, (_, sector) =>
        input
          .slice(sector * size, (sector + 1) * size)
          .reduce((sum, value) => sum + value, 0)
      )
      return { input, expected: indexOfMax(sums) }
    })
  }
  const training = createExamples(`${seed}:training`, 160)
  const tests = createExamples('sectors:test', 800)
  return {
    outputActivation: [[8, Activation.Softmax]],
    environment: createTaskEnvironment(
      sensors,
      8,
      (executor) => {
        let logLikelihood = 0
        for (const { input, expected } of training) {
          const chance = executor.forward(input)[expected] ?? 0
          logLikelihood += Math.log(Math.max(1e-9, chance))
        }
        return Math.exp(logLikelihood / training.length)
      },
      { inputs: circle(sensors), outputs: circle(8) }
    ),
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
  // The player sees a window of the field, with its own row at the bottom. A move is a step to the
  // left, none, or one to the right, so its place is that column of the bottom row. It is a little above
  // the input there, because ES-HyperNEAT has one plane for all nodes.
  const inputs: Point[] = []
  for (let row = 0; row < ROWS; row++) {
    for (let dx = -VIEW; dx <= VIEW; dx++) {
      inputs.push([dx / VIEW, -1 + (2 * row) / (ROWS - 1)])
    }
  }
  return {
    outputActivation: [[3, Activation.Softmax]],
    environment: createTaskEnvironment(
      (2 * VIEW + 1) * ROWS,
      3,
      (executor, rng) => play(executor, rng, 12),
      {
        inputs,
        outputs: [-1, 0, 1].map((dx): Point => [dx / VIEW, -0.98]),
      }
    ),
    test: (executor) => play(executor, createRNG('dodge:test'), 300),
  }
}

export const tasks = {
  xor: createXor,
  stripes: createStripes,
  iris: createIris,
  sectors: (seed) => createSectors(seed, 48),
  sectors192: (seed) => createSectors(seed, 192),
  dodge: createDodge,
} satisfies Record<string, (seed: string) => Task | Promise<Task>>

export type TaskName = keyof typeof tasks
