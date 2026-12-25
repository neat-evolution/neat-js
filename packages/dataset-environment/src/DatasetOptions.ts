export interface DatasetOptions {
  dataset: string
  seed: string
  validationFraction: number
  testFraction: number
  addBiasInput: boolean
  /** Preserve classification label proportions in every split. */
  stratify?: boolean
  /** Z-score inputs using statistics computed only from the training split. */
  standardizeInputs?: boolean
}

export const defaultDatasetOptions: DatasetOptions = {
  dataset: './generated/iris',
  seed: '10',
  validationFraction: 0.1,
  testFraction: 0.1,
  addBiasInput: false,
  stratify: false,
  standardizeInputs: false,
}
