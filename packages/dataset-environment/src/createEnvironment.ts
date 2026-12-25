import type { EnvironmentFactory } from '@neat-evolution/environment'
import { DatasetEnvironment } from './DatasetEnvironment.ts'
import { datasetFromSharedBuffer } from './datasetFromSharedBuffer.ts'

export const createEnvironment: EnvironmentFactory<SharedArrayBuffer | null> = (
  environmentData
) => {
  if (environmentData == null) {
    throw new Error('Environment data must be provided')
  }
  const metadata = new Int32Array(environmentData, 0, 9)
  const dataset = datasetFromSharedBuffer(environmentData)
  const environment = new DatasetEnvironment(dataset, {
    selectionSplit: metadata[8] === 1 ? 'validation' : 'training',
  })
  return environment
}
