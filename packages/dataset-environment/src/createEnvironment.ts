import type { EnvironmentFactory } from '@neat-evolution/environment'
import { DatasetEnvironment } from './DatasetEnvironment.js'
import { datasetFromSharedBuffer } from './datasetFromSharedBuffer.js'

export const createEnvironment: EnvironmentFactory<SharedArrayBuffer | null> = (
  environmentData,
  runtimeOptions
) => {
  if (environmentData == null) {
    throw new Error('Environment data must be provided')
  }
  const metadata = new Int32Array(environmentData, 0, 9)
  const dataset = datasetFromSharedBuffer(environmentData)
  const environment = new DatasetEnvironment(dataset, runtimeOptions, {
    selectionSplit: metadata[8] === 1 ? 'validation' : 'training',
  })
  return environment
}
