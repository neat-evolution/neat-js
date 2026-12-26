/** All the scores of one network. A copy in the next generation goes on with it. */
export interface ScoreRecord {
  /** How many scores there are, one for each generation that the network lived. */
  count: number
  mean: number
  /** The sum of the squared distances to the mean. */
  squares: number
}

export function addScore(
  record: ScoreRecord | undefined,
  score: number
): ScoreRecord {
  if (record == null) return { count: 1, mean: score, squares: 0 }
  const count = record.count + 1
  const distance = score - record.mean
  const mean = record.mean + distance / count
  return {
    count,
    mean,
    squares: record.squares + distance * (score - mean),
  }
}

/** What new networks scored in the last generations. */
export interface UsualScore {
  /** Follows the mean of each generation. It stays behind while the networks get better. */
  average: number
  /** Follows `average`, so it stays behind twice as far. */
  slowAverage: number
  /** The average squared distance to the mean of their generation. */
  variance: number
}

/** The usual score follows the last 10 to 20 generations. */
const USUAL_SCORE_STEP = 0.1

const follow = (value: number, next: number): number =>
  value + (next - value) * USUAL_SCORE_STEP

/**
 * What new networks score now, without the ups and downs of single generations. An average alone
 * would stay behind, and the old networks would look better than the new ones.
 */
export const usualMean = ({ average, slowAverage }: UsualScore): number =>
  2 * average - slowAverage

/** The scores of the networks that were scored for the first time, as one record. */
export function scoresOfNew(
  records: Iterable<ScoreRecord>
): ScoreRecord | undefined {
  let all: ScoreRecord | undefined
  for (const { count, mean } of records) {
    if (count === 1) all = addScore(all, mean)
  }
  return all
}

/** Adds a generation to the usual score. */
export function followUsualScore(
  usual: UsualScore | undefined,
  records: Iterable<ScoreRecord>
): UsualScore | undefined {
  const fresh = scoresOfNew(records)
  if (fresh == null || fresh.count < 2) return usual
  const { mean } = fresh
  const variance = fresh.squares / (fresh.count - 1)
  if (usual == null) return { average: mean, slowAverage: mean, variance }
  const average = follow(usual.average, mean)
  return {
    average,
    slowAverage: follow(usual.slowAverage, average),
    variance: follow(usual.variance, variance),
  }
}

/**
 * The most of the difference between two scores that is taken for luck. One score counts for a
 * hundredth then, and the average of a network counts for half after about 100 of them. Our runs were
 * as good with 30 as with 1,000.
 */
const MOST_LUCK = 0.99

/**
 * Tells good networks from lucky ones. It says how good a network with this record is likely to be: a
 * number between its own mean and the usual score of new networks. The more scores it has, the nearer
 * it is to its own mean.
 *
 * How much one score says follows from the scores. A network that lives on gets other scores by luck
 * alone, and new networks differ by luck and by skill. When nothing is luck, one score is enough, and
 * this returns the mean.
 * @param {readonly ScoreRecord[]} records - Of all networks of a generation
 * @param {UsualScore | undefined} usual - What new networks scored in the last generations. The games
 * of one generation can be easy or hard for everybody.
 * @returns {Function} The likely skill for a record
 */
export function createSkillEstimate(
  records: readonly ScoreRecord[],
  usual: UsualScore | undefined
): (record: ScoreRecord) => number {
  if (usual == null || !hasLuck(records)) return ({ mean }) => mean
  const squares = records.reduce((sum, record) => sum + record.squares, 0)
  const repeats = records.reduce((sum, { count }) => sum + count - 1, 0)
  const share = Math.min(MOST_LUCK, squares / repeats / usual.variance)
  const enough = share / (1 - share)
  const typical = usualMean(usual)
  const now = scoresOfNew(records)?.mean ?? typical
  return ({ count, mean }) =>
    typical +
    ((mean - (count === 1 ? now : typical)) * count) / (count + enough)
}

/** Some network got two different scores. */
export const hasLuck = (records: readonly ScoreRecord[]): boolean =>
  records.some(({ squares }) => squares > 0)
