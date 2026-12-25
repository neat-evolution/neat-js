import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'

import { createRNG, shuffle } from '@neat-evolution/utils'

import type { Dataset, DatasetPreparation } from './Dataset.js'
import type { DatasetOptions } from './DatasetOptions.js'

interface SplitIndices {
  training: number[]
  validation: number[]
  test: number[]
}

export const loadDataset = async (config: DatasetOptions): Promise<Dataset> => {
  try {
    validateFractions(config)
    const fileContent = await fs.readFile(config.dataset, 'utf-8')
    const lines = fileContent.split('\n').map((line) => line.trim())

    const isClassification = lines[0] === 'true'
    const oneHotOutput = lines[1] === 'true'

    const inputs: number[][] = []
    const targets: number[][] = []
    let readTargets = false

    for (let index = 3; index < lines.length; index++) {
      const line = lines[index] as string
      if (line === '') {
        readTargets = !readTargets
        continue
      }
      const data = line
        .split(',')
        .map((value) => Number.parseFloat(value.trim()))
      if (data.some((value) => !Number.isFinite(value))) {
        throw new Error(`Dataset row ${index} contains a non-finite value`)
      }
      if (readTargets) targets.push(data)
      else inputs.push(data)
    }

    if (inputs.length !== targets.length || inputs.length === 0) {
      throw new Error(
        'Data mismatch between inputs and targets or data is empty.'
      )
    }

    const rng = createRNG(config.seed)
    const split =
      config.stratify === true && isClassification
        ? createStratifiedSplit(targets, config, rng)
        : createRandomSplit(inputs.length, config, rng)

    let trainingInputs = selectRows(inputs, split.training)
    let validationInputs = selectRows(inputs, split.validation)
    let testInputs = selectRows(inputs, split.test)
    const trainingTargets = selectRows(targets, split.training)
    const validationTargets = selectRows(targets, split.validation)
    const testTargets = selectRows(targets, split.test)

    let normalization: DatasetPreparation['inputNormalization']
    if (config.standardizeInputs === true) {
      normalization = computeZScore(trainingInputs)
      trainingInputs = standardizeRows(trainingInputs, normalization)
      validationInputs = standardizeRows(validationInputs, normalization)
      testInputs = standardizeRows(testInputs, normalization)
    }

    if (config.addBiasInput) {
      trainingInputs = appendBias(trainingInputs)
      validationInputs = appendBias(validationInputs)
      testInputs = appendBias(testInputs)
    }

    const trainingCount = trainingInputs.length
    const validationCount = validationInputs.length
    const testCount = testInputs.length
    const preparation: DatasetPreparation = {
      sourceDigest: digest(fileContent),
      splitDigest: digest(
        JSON.stringify([split.training, split.validation, split.test])
      ),
      splitSeed: config.seed,
      stratified: config.stratify === true && isClassification,
      trainingIndices: split.training,
      validationIndices: split.validation,
      testIndices: split.test,
      ...(isClassification
        ? {
            classCounts: {
              training: countClasses(trainingTargets),
              validation: countClasses(validationTargets),
              test: countClasses(testTargets),
            },
          }
        : {}),
      ...(normalization == null ? {} : { inputNormalization: normalization }),
    }

    return {
      dimensions: {
        inputs: (trainingInputs[0] as number[]).length,
        outputs: (trainingTargets[0] as number[]).length,
      },
      isClassification,
      oneHotOutput,
      trainingInputs,
      trainingTargets,
      validationInputs,
      validationTargets,
      testInputs,
      testTargets,
      totalCount: inputs.length,
      trainingCount,
      validationCount,
      testCount,
      ...(config.stratify === true || config.standardizeInputs === true
        ? { preparation }
        : {}),
    }
  } catch (_error) {
    throw new Error(`Unable to load dataset from file ${config.dataset}`)
  }
}

function validateFractions(config: DatasetOptions): void {
  for (const [label, value] of [
    ['validationFraction', config.validationFraction],
    ['testFraction', config.testFraction],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new RangeError(`${label} must be between 0 and 1`)
    }
  }
  if (config.validationFraction + config.testFraction >= 1) {
    throw new RangeError(
      'validationFraction plus testFraction must be less than 1'
    )
  }
}

function createRandomSplit(
  totalCount: number,
  config: DatasetOptions,
  rng: ReturnType<typeof createRNG>
): SplitIndices {
  const indices = Array.from({ length: totalCount }, (_, index) => index)
  shuffle(indices, rng)
  return partitionIndices(indices, config)
}

function createStratifiedSplit(
  targets: readonly number[][],
  config: DatasetOptions,
  rng: ReturnType<typeof createRNG>
): SplitIndices {
  const groups = new Map<number, number[]>()
  for (let index = 0; index < targets.length; index++) {
    const target = targets[index]
    if (target == null || target.length === 0) {
      throw new Error(`Classification target ${index} is empty`)
    }
    let label = 0
    for (let output = 1; output < target.length; output++) {
      if ((target[output] as number) > (target[label] as number)) label = output
    }
    const group = groups.get(label)
    if (group == null) groups.set(label, [index])
    else group.push(index)
  }

  const result: SplitIndices = { training: [], validation: [], test: [] }
  const labels = [...groups.keys()].sort((left, right) => left - right)
  for (const label of labels) {
    const group = groups.get(label)
    if (group == null) continue
    shuffle(group, rng)
    const partition = partitionIndices(group, config)
    result.training.push(...partition.training)
    result.validation.push(...partition.validation)
    result.test.push(...partition.test)
  }
  shuffle(result.training, rng)
  shuffle(result.validation, rng)
  shuffle(result.test, rng)
  return result
}

function partitionIndices(
  indices: readonly number[],
  config: DatasetOptions
): SplitIndices {
  const validationCount = Math.round(indices.length * config.validationFraction)
  const testCount = Math.round(indices.length * config.testFraction)
  const trainingCount = indices.length - validationCount - testCount
  if (trainingCount <= 0) {
    throw new Error('Dataset split produced no training examples')
  }
  return {
    training: indices.slice(0, trainingCount),
    validation: indices.slice(trainingCount, trainingCount + validationCount),
    test: indices.slice(trainingCount + validationCount),
  }
}

function selectRows(
  rows: readonly number[][],
  indices: readonly number[]
): number[][] {
  return indices.map((index) => {
    const row = rows[index]
    if (row == null) throw new Error(`Dataset row ${index} is missing`)
    return [...row]
  })
}

function computeZScore(
  trainingInputs: readonly number[][]
): NonNullable<DatasetPreparation['inputNormalization']> {
  const width = trainingInputs[0]?.length ?? 0
  if (width === 0) throw new Error('Cannot standardize empty input rows')
  const means = new Array<number>(width).fill(0)
  for (const row of trainingInputs) {
    if (row.length !== width)
      throw new Error('Input rows have inconsistent widths')
    for (let index = 0; index < width; index++) {
      means[index] = (means[index] as number) + (row[index] as number)
    }
  }
  for (let index = 0; index < width; index++) {
    means[index] = (means[index] as number) / trainingInputs.length
  }

  const standardDeviations = new Array<number>(width).fill(0)
  for (const row of trainingInputs) {
    for (let index = 0; index < width; index++) {
      const difference = (row[index] as number) - (means[index] as number)
      standardDeviations[index] =
        (standardDeviations[index] as number) + difference * difference
    }
  }
  for (let index = 0; index < width; index++) {
    const deviation = Math.sqrt(
      (standardDeviations[index] as number) / trainingInputs.length
    )
    standardDeviations[index] = deviation === 0 ? 1 : deviation
  }
  return { kind: 'z-score', means, standardDeviations }
}

function standardizeRows(
  rows: readonly number[][],
  normalization: NonNullable<DatasetPreparation['inputNormalization']>
): number[][] {
  return rows.map((row) =>
    row.map(
      (value, index) =>
        (value - (normalization.means[index] as number)) /
        (normalization.standardDeviations[index] as number)
    )
  )
}

function appendBias(rows: readonly number[][]): number[][] {
  return rows.map((row) => [...row, 1])
}

function countClasses(targets: readonly number[][]): number[] {
  const classCount = targets.reduce(
    (maximum, target) => Math.max(maximum, target.length),
    0
  )
  const counts = new Array<number>(classCount).fill(0)
  for (const target of targets) {
    if (target.length === 0) continue
    let label = 0
    for (let output = 1; output < target.length; output++) {
      if ((target[output] as number) > (target[label] as number)) label = output
    }
    counts[label] = (counts[label] as number) + 1
  }
  return counts
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
