import { describe, expect, test } from 'vite-plus/test'

import { defaultDatasetOptions } from '../src/DatasetOptions.ts'
import { loadDataset } from '../src/loadDataset.ts'

describe('loadDataset', () => {
  test('should load a iris dataset from a file', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL(
      './fixtures/iris-truncated',
      import.meta.url
    ).pathname
    const data = await loadDataset(options)
    expect(data.dimensions.inputs).toBe(4)
    expect(data.dimensions.outputs).toBe(3)
    expect(data.isClassification).toBe(true)
    expect(data.oneHotOutput).toBe(true)
    expect(data.trainingInputs.length).toBe(8)
    expect(data.trainingTargets.length).toBe(8)
    expect(data.validationInputs.length).toBe(1)
    expect(data.validationTargets.length).toBe(1)
    expect(data.testInputs.length).toBe(1)
    expect(data.testTargets.length).toBe(1)
    expect(data.totalCount).toBe(10)
    expect(data.trainingCount).toBe(8)
    expect(data.validationCount).toBe(1)
    expect(data.testCount).toBe(1)
  })

  test('should load a mnist dataset from a file', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL(
      './fixtures/mnist-truncated',
      import.meta.url
    ).pathname
    const data = await loadDataset(options)
    expect(data.dimensions.inputs).toBe(64)
    expect(data.dimensions.outputs).toBe(10)
    expect(data.isClassification).toBe(true)
    expect(data.oneHotOutput).toBe(true)
    expect(data.trainingInputs.length).toBe(8)
    expect(data.trainingTargets.length).toBe(8)
    expect(data.validationInputs.length).toBe(1)
    expect(data.validationTargets.length).toBe(1)
    expect(data.testInputs.length).toBe(1)
    expect(data.testTargets.length).toBe(1)
    expect(data.totalCount).toBe(10)
    expect(data.trainingCount).toBe(8)
    expect(data.validationCount).toBe(1)
    expect(data.testCount).toBe(1)
  })
  test('should load a retina dataset from a file', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL(
      './fixtures/retina-truncated',
      import.meta.url
    ).pathname
    const data = await loadDataset(options)
    expect(data.dimensions.inputs).toBe(8)
    expect(data.dimensions.outputs).toBe(2)
    expect(data.isClassification).toBe(true)
    expect(data.oneHotOutput).toBe(false)
    expect(data.trainingInputs.length).toBe(8)
    expect(data.trainingTargets.length).toBe(8)
    expect(data.validationInputs.length).toBe(1)
    expect(data.validationTargets.length).toBe(1)
    expect(data.testInputs.length).toBe(1)
    expect(data.testTargets.length).toBe(1)
    expect(data.totalCount).toBe(10)
    expect(data.trainingCount).toBe(8)
    expect(data.validationCount).toBe(1)
    expect(data.testCount).toBe(1)
  })
  test('should load a wine dataset from a file', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL(
      './fixtures/wine-truncated',
      import.meta.url
    ).pathname
    const data = await loadDataset(options)
    expect(data.dimensions.inputs).toBe(13)
    expect(data.dimensions.outputs).toBe(3)
    expect(data.isClassification).toBe(true)
    expect(data.oneHotOutput).toBe(true)
    expect(data.trainingInputs.length).toBe(8)
    expect(data.trainingTargets.length).toBe(8)
    expect(data.validationInputs.length).toBe(1)
    expect(data.validationTargets.length).toBe(1)
    expect(data.testInputs.length).toBe(1)
    expect(data.testTargets.length).toBe(1)
    expect(data.totalCount).toBe(10)
    expect(data.trainingCount).toBe(8)
    expect(data.validationCount).toBe(1)
    expect(data.testCount).toBe(1)
  })
  test('should fail to load a mismatched dataset from a file', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL('./fixtures/mismatched', import.meta.url).pathname
    let error: unknown
    try {
      await loadDataset(options)
    } catch (err) {
      error = err
    }
    expect(error).toBeInstanceOf(Error)
    expect(
      (error as Error).message.startsWith('Unable to load dataset from file')
    ).toBe(true)
  })

  test('should add bias input', async () => {
    const options = { ...defaultDatasetOptions }
    options.dataset = new URL(
      './fixtures/mnist-truncated',
      import.meta.url
    ).pathname
    options.addBiasInput = true
    const data = await loadDataset(options)
    expect(data.dimensions.inputs).toBe(65)
  })

  test('standardizes from the stratified training split only', async () => {
    const data = await loadDataset({
      ...defaultDatasetOptions,
      dataset: new URL('./fixtures/iris-truncated', import.meta.url).pathname,
      stratify: true,
      standardizeInputs: true,
    })

    expect(data.preparation?.stratified).toBe(true)
    expect(data.preparation?.sourceDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(data.preparation?.splitDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(data.preparation?.trainingIndices).toHaveLength(data.trainingCount)
    expect(data.preparation?.inputNormalization?.means).toHaveLength(4)
    expect(
      data.preparation?.classCounts?.training.reduce(
        (sum, count) => sum + count,
        0
      )
    ).toBe(data.trainingCount)
    for (let feature = 0; feature < data.dimensions.inputs; feature++) {
      const values = data.trainingInputs.map((row) => row[feature] as number)
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length
      const variance =
        values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
        values.length
      expect(mean).toBeCloseTo(0, 12)
      expect(variance).toBeCloseTo(1, 12)
    }
  })
})
