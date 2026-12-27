/**
 * Sort indices in descending order of fitness (highest fitness at index 0).
 */
export function sortIndicesDescending(fitnesses: ArrayLike<number>): number[] {
  const n = fitnesses.length
  const indices = new Array<number>(n)
  for (let i = 0; i < n; i++) indices[i] = i
  indices.sort((a, b) => (fitnesses[b] ?? 0) - (fitnesses[a] ?? 0))
  return indices
}

/**
 * Compute centered ranks mapped linearly to `[-0.5, 0.5]`, highest fitness = `+0.5`.
 * Ties receive the average rank of their tied positions.
 */
export function centeredRanks(fitnesses: ArrayLike<number>): Float64Array {
  const n = fitnesses.length
  const ranks = new Float64Array(n)
  if (n <= 1) return ranks

  const order = sortIndicesDescending(fitnesses)
  let i = 0
  while (i < n) {
    const startIdx = order[i] ?? 0
    const value = fitnesses[startIdx]
    let j = i + 1
    while (j < n && fitnesses[order[j] ?? 0] === value) j++
    // Average 0-based descending position in [i, j - 1]
    const avgPos = (i + j - 1) / 2
    // Map position 0 (best) -> +0.5, position n - 1 (worst) -> -0.5
    const score = 0.5 - avgPos / (n - 1)
    for (let k = i; k < j; k++) {
      const idx = order[k] ?? 0
      ranks[idx] = score
    }
    i = j
  }
  return ranks
}

/**
 * Compute standard NES / SNES utility weights (Wierstra et al., 2014).
 * Weights sum to 0, with the best half receiving positive utility and ties averaged.
 */
export function nesUtilities(fitnesses: ArrayLike<number>): Float64Array {
  const n = fitnesses.length
  const utilities = new Float64Array(n)
  if (n <= 1) return utilities

  const raw = new Float64Array(n)
  let sum = 0
  for (let rank = 0; rank < n; rank++) {
    const w = Math.max(0, Math.log(n / 2 + 1) - Math.log(rank + 1))
    raw[rank] = w
    sum += w
  }
  const invSum = sum > 0 ? 1 / sum : 0
  const baseline = 1 / n

  const order = sortIndicesDescending(fitnesses)
  let i = 0
  while (i < n) {
    const startIdx = order[i] ?? 0
    const value = fitnesses[startIdx]
    let j = i + 1
    while (j < n && fitnesses[order[j] ?? 0] === value) j++
    let avg = 0
    for (let k = i; k < j; k++) {
      avg += (raw[k] ?? 0) * invSum - baseline
    }
    avg /= j - i
    for (let k = i; k < j; k++) {
      utilities[order[k] ?? 0] = avg
    }
    i = j
  }
  return utilities
}
