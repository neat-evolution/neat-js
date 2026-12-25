import {
  binaryAccuracy as binaryVectorAccuracy,
  categoricalAccuracy,
} from '@neat-evolution/ml-core/metric'
import type { Matrix, Vector } from './types.ts'

export const oneHotAccuracy = (targets: Matrix, outputs: Matrix): number => {
  let correctMatches = 0

  for (let i = 0; i < targets.length; i++) {
    correctMatches += categoricalAccuracy(
      outputs[i] ?? [0],
      targets[i] as Vector
    )
  }

  return correctMatches / targets.length
}

export const roundedAccuracy = (targets: Matrix, outputs: Matrix): number => {
  let matchedRoundedVals = 0

  for (let i = 0; i < targets.length; i++) {
    const targetRow = targets[i] as Vector
    const outputRow = outputs[i] as Vector
    let matchedCounts = 0

    for (let j = 0; j < targetRow.length; j++) {
      if (
        Math.round(targetRow[j] as number) === Math.round(outputRow[j] ?? 0)
      ) {
        matchedCounts++
      }
    }

    matchedRoundedVals += matchedCounts / targetRow.length
  }

  return matchedRoundedVals / targets.length
}

export const binaryAccuracy = (targets: Matrix, outputs: Matrix): number => {
  let matchedBinaryVals = 0

  for (let i = 0; i < targets.length; i++) {
    const targetRow = targets[i] as Vector
    const outputRow = outputs[i] as Vector
    matchedBinaryVals += binaryVectorAccuracy(
      outputRow,
      targetRow,
      Number.MIN_VALUE
    )
  }

  return matchedBinaryVals / targets.length
}
