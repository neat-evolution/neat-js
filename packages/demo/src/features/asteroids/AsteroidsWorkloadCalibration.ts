export interface AsteroidsWorkloadCandidate {
  episodeReturns: readonly number[]
}

export interface AsteroidsWorkloadCalibrationPoint {
  episodes: number
  referenceEpisodes: number
  candidates: number
  topCount: number
  spearmanRankCorrelation: number
  topOverlap: number
  championAgreement: boolean
  meanScoreStandardError: number
}

export interface AsteroidsWorkloadCalibration {
  referenceEpisodes: number
  candidates: number
  points: AsteroidsWorkloadCalibrationPoint[]
}

const DEFAULT_EPISODE_COUNTS = [4, 8, 16, 32] as const

/** Compare prefix game-pack rankings against the largest available shared pack. */
export function createAsteroidsWorkloadCalibration(
  candidates: readonly AsteroidsWorkloadCandidate[],
  requestedEpisodeCounts: readonly number[] = DEFAULT_EPISODE_COUNTS
): AsteroidsWorkloadCalibration | undefined {
  if (candidates.length < 2) return undefined
  const maximumSharedEpisodes = Math.min(
    ...candidates.map(({ episodeReturns }) => episodeReturns.length)
  )
  const episodeCounts = [...new Set(requestedEpisodeCounts)]
    .filter(
      (count) =>
        Number.isInteger(count) && count > 0 && count <= maximumSharedEpisodes
    )
    .sort((left, right) => left - right)
  const referenceEpisodes = episodeCounts.at(-1)
  if (referenceEpisodes == null) return undefined

  const referenceScores = candidates.map(({ episodeReturns }) =>
    mean(episodeReturns.slice(0, referenceEpisodes))
  )
  const topCount = Math.min(10, Math.max(1, Math.ceil(candidates.length * 0.1)))
  return {
    referenceEpisodes,
    candidates: candidates.length,
    points: episodeCounts.map((episodes) => {
      const scores = candidates.map(({ episodeReturns }) =>
        mean(episodeReturns.slice(0, episodes))
      )
      return {
        episodes,
        referenceEpisodes,
        candidates: candidates.length,
        topCount,
        spearmanRankCorrelation: spearman(scores, referenceScores),
        topOverlap: topOverlap(scores, referenceScores, topCount),
        championAgreement:
          highestIndex(scores) === highestIndex(referenceScores),
        meanScoreStandardError: mean(
          candidates.map(({ episodeReturns }) =>
            standardError(episodeReturns.slice(0, episodes))
          )
        ),
      }
    }),
  }
}

function topOverlap(
  values: readonly number[],
  reference: readonly number[],
  count: number
): number {
  const selected = new Set(topIndices(values, count))
  const matches = topIndices(reference, count).filter((index) =>
    selected.has(index)
  ).length
  return count === 0 ? 1 : matches / count
}

function topIndices(values: readonly number[], count: number): number[] {
  return values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => right.value - left.value || left.index - right.index)
    .slice(0, count)
    .map(({ index }) => index)
}

function highestIndex(values: readonly number[]): number {
  return topIndices(values, 1)[0] ?? -1
}

function spearman(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length || left.length < 2) return 0
  return pearson(ranks(left), ranks(right))
}

function ranks(values: readonly number[]): number[] {
  const sorted = values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => left.value - right.value || left.index - right.index)
  const result = new Array<number>(values.length)
  let start = 0
  while (start < sorted.length) {
    let end = start + 1
    while (end < sorted.length && sorted[end]?.value === sorted[start]?.value) {
      end++
    }
    const rank = (start + end - 1) / 2
    for (let index = start; index < end; index++) {
      const item = sorted[index]
      if (item != null) result[item.index] = rank
    }
    start = end
  }
  return result.map((value) => value ?? 0)
}

function pearson(left: readonly number[], right: readonly number[]): number {
  const leftMean = mean(left)
  const rightMean = mean(right)
  let numerator = 0
  let leftSquares = 0
  let rightSquares = 0
  for (let index = 0; index < left.length; index++) {
    const leftDelta = (left[index] ?? 0) - leftMean
    const rightDelta = (right[index] ?? 0) - rightMean
    numerator += leftDelta * rightDelta
    leftSquares += leftDelta * leftDelta
    rightSquares += rightDelta * rightDelta
  }
  const denominator = Math.sqrt(leftSquares * rightSquares)
  if (denominator === 0) {
    return arraysEqual(left, right) ? 1 : 0
  }
  return numerator / denominator
}

function arraysEqual(
  left: readonly number[],
  right: readonly number[]
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  )
}

function standardError(values: readonly number[]): number {
  if (values.length < 2) return 0
  const average = mean(values)
  const sumSquares = values.reduce(
    (sum, value) => sum + (value - average) ** 2,
    0
  )
  return Math.sqrt(sumSquares / (values.length - 1)) / Math.sqrt(values.length)
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
