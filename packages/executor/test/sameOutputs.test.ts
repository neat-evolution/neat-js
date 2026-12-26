import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { createExecutor, type ExecutorFactory } from '../src/index.ts'

import { createStepByStepExecutor } from './reference/createStepByStepExecutor.ts'

const { Link, Activation: Activate } = PhenotypeActionType

/** Random numbers that are the same in every run. */
const createRandom = (seed: number) => {
  let state = seed
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const below = (limit: number) => Math.floor(random() * limit)
  const pick = <T>(choices: readonly T[]) => choices[below(choices.length)] as T
  return { random, below, pick }
}
type Random = ReturnType<typeof createRandom>

const activations = Object.values(Activation)

/** Mostly useful numbers, and now and then one that is hard to add up exactly. */
const pickNumber = ({ random, pick }: Random): number =>
  random() < 0.7
    ? random() * 4 - 2
    : pick([0, -0, 1, 1e-300, 1e16, -1e16, 1e100, 1e300, -1e300, 5e-324])

const pickInput = (random: Random): number =>
  random.random() < 0.05
    ? random.pick([Infinity, -Infinity, NaN, undefined as unknown as number])
    : pickNumber(random)

/** Steps in any order: loops, links into inputs, and nodes activated twice, too early or never. */
const createAnyPhenotype = (random: Random): Phenotype => {
  const { below, pick } = random
  const inputCount = 1 + below(4)
  const outputCount = 1 + below(4)
  const length = inputCount + outputCount + below(5)
  const actions = Array.from({ length: below(40) }, (): PhenotypeAction => {
    if (random.random() < 0.7) {
      return [Link, below(length), below(length), pickNumber(random)]
    }
    const activation = random.random() < 0.4 ? pick(['None', 'Softmax']) : ''
    return [
      Activate,
      below(length),
      random.random() < 0.5 ? 0 : pickNumber(random),
      activation === '' ? pick(activations) : (activation as Activation),
    ]
  })
  const outputs = Array.from({ length: outputCount }, (_, i) =>
    random.random() < 0.8 ? length - outputCount + i : below(length)
  )
  return {
    length,
    inputs: Array.from({ length: inputCount }, () => below(inputCount)),
    outputs,
    actions,
    ...(random.random() < 0.5 && {
      outputActivationGroups: [
        [outputCount, pick([Activation.Softmax, Activation.Tanh])] as const,
      ],
    }),
  }
}

/** The outputs of a few passes in a row, or the error. `toStrictEqual` tells 0 from -0. */
const runs = (
  create: ExecutorFactory,
  phenotype: Phenotype,
  batch: number[][]
) => {
  const executor = create(phenotype)
  return batch.map((inputs) => {
    try {
      return [...executor.forward(inputs)]
    } catch (error) {
      return String(error)
    }
  })
}

describe('the outputs are the same as step by step, to the last bit', () => {
  test('for steps in any order', () => {
    const random = createRandom(1)
    let passes = 0
    let different = 0
    let errors = 0
    for (let i = 0; i < 20_000; i++) {
      const phenotype = createAnyPhenotype(random)
      const batch = Array.from({ length: 3 }, () =>
        phenotype.inputs.map(() => pickInput(random))
      )
      const expected = runs(createStepByStepExecutor, phenotype, batch)
      expect(runs(createExecutor, phenotype, batch)).toStrictEqual(expected)
      for (const outputs of expected) {
        passes++
        if (typeof outputs === 'string') errors++
        else if (outputs.some((value) => value !== 0)) different++
      }
    }
    // Most networks have to do something, or the comparison means little.
    expect(different / passes).toBeGreaterThan(0.6)
    expect(errors).toBeGreaterThan(100)
  })
})
