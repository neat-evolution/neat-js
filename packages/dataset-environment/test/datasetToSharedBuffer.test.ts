import { beforeEach, describe, expect, test } from 'vite-plus/test'

import { datasetFromSharedBuffer } from '../src/datasetFromSharedBuffer.ts'
import { datasetToSharedBuffer } from '../src/datasetToSharedBuffer.ts'
import {
  type Dataset,
  defaultDatasetOptions,
  loadDataset,
} from '../src/index.ts'

const options = {
  ...defaultDatasetOptions,
  validationFraction: 0.1,
  testFraction: 0.1,
}
options.dataset = new URL('./fixtures/iris-truncated', import.meta.url).pathname

describe('datasetToSharedBuffer', () => {
  let dataset: Dataset
  beforeEach(async () => {
    dataset = await loadDataset(options)
  })

  test('should convert a dataset to a SharedArrayBuffer', () => {
    const sharedBuffer = datasetToSharedBuffer(dataset)
    const restoredDataset = datasetFromSharedBuffer(sharedBuffer)
    expect(restoredDataset).toEqual(dataset)
  })
})
