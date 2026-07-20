import type {
  PPOImportanceSamplingConfig,
  PPOImportanceSamplingMetrics,
} from './types.js'

export interface StratifiedImportanceProposal {
  labels: string[]
  probabilities: Float64Array
  weights: Float64Array
  populationByStratum: ReadonlyMap<string, readonly number[]>
  proposalMassByStratum: ReadonlyMap<string, number>
}

export interface StratifiedImportanceSchedule {
  indices: Uint32Array
  weights: Float64Array
  metrics: PPOImportanceSamplingMetrics
}

/** Resolve the exact proposal and uniform-target importance weight for each item. */
export function createStratifiedImportanceProposal(
  sourceLabels: readonly string[],
  config: PPOImportanceSamplingConfig
): StratifiedImportanceProposal {
  if (sourceLabels.length === 0) {
    throw new Error('Importance sampling requires a non-empty population')
  }
  if (
    config.kind !== 'stratified-with-replacement' ||
    config.strata.length === 0
  ) {
    throw new Error('Invalid stratified importance-sampling configuration')
  }
  const keys = new Set<string>()
  for (const { key, targetMass } of config.strata) {
    if (
      key.length === 0 ||
      keys.has(key) ||
      !Number.isFinite(targetMass) ||
      targetMass <= 0
    ) {
      throw new Error('Invalid importance-sampling stratum')
    }
    keys.add(key)
  }
  const configured = new Map(
    config.strata.map((stratum) => [stratum.key, stratum.targetMass])
  )
  if (!configured.has(config.fallbackStratum)) {
    throw new Error('Importance-sampling fallback must name a stratum')
  }
  const labels = sourceLabels.map((label) =>
    configured.has(label) ? label : config.fallbackStratum
  )
  const mutablePopulation = new Map<string, number[]>()
  for (let index = 0; index < labels.length; index++) {
    const label = labels[index]
    if (label == null) continue
    const members = mutablePopulation.get(label) ?? []
    members.push(index)
    mutablePopulation.set(label, members)
  }
  let availableMass = 0
  for (const [key, members] of mutablePopulation) {
    if (members.length > 0) availableMass += configured.get(key) ?? 0
  }
  if (!(availableMass > 0)) {
    throw new Error('Importance sampling has no available proposal mass')
  }
  const proposalMassByStratum = new Map<string, number>()
  const probabilities = new Float64Array(labels.length)
  const weights = new Float64Array(labels.length)
  for (const [key, members] of mutablePopulation) {
    const proposalMass = (configured.get(key) ?? 0) / availableMass
    proposalMassByStratum.set(key, proposalMass)
    const probability = proposalMass / members.length
    for (const index of members) {
      probabilities[index] = probability
      weights[index] = 1 / (labels.length * probability)
    }
  }
  return {
    labels,
    probabilities,
    weights,
    populationByStratum: mutablePopulation,
    proposalMassByStratum,
  }
}

/** Draw a deterministic-RNG schedule with replacement from the proposal. */
export function createStratifiedImportanceSchedule(
  labels: readonly string[],
  config: PPOImportanceSamplingConfig,
  epoch: number,
  random: () => number
): StratifiedImportanceSchedule {
  const proposal = createStratifiedImportanceProposal(labels, config)
  const draws = labels.length
  const present = config.strata.flatMap(({ key, targetMass }) => {
    const members = proposal.populationByStratum.get(key)
    return members == null || members.length === 0
      ? []
      : [{ key, members, targetMass }]
  })
  const quotas = allocateQuotas(
    present.map(({ targetMass }) => targetMass),
    draws
  )
  const indices = new Uint32Array(draws)
  const weights = new Float64Array(draws)
  const selectedByStratum = new Map<string, number>()
  const uniqueByStratum = new Map<string, Set<number>>()
  let weightSum = 0
  let weightSquaredSum = 0
  let maximumImportanceWeight = 0
  let draw = 0
  for (let stratumIndex = 0; stratumIndex < present.length; stratumIndex++) {
    const selected = present[stratumIndex]
    const quota = quotas[stratumIndex] ?? 0
    if (selected == null || quota <= 0) continue
    const proposalMass = quota / draws
    const memberProbability = proposalMass / selected.members.length
    const weight = 1 / (labels.length * memberProbability)
    for (let localDraw = 0; localDraw < quota; localDraw++) {
      const memberPosition = Math.min(
        selected.members.length - 1,
        Math.floor(random() * selected.members.length)
      )
      const index = selected.members[memberPosition]
      if (index == null) {
        throw new Error('Importance sampling selected no member')
      }
      indices[draw] = index
      weights[draw] = weight
      draw++
      weightSum += weight
      weightSquaredSum += weight * weight
      maximumImportanceWeight = Math.max(maximumImportanceWeight, weight)
      selectedByStratum.set(
        selected.key,
        (selectedByStratum.get(selected.key) ?? 0) + 1
      )
      const unique = uniqueByStratum.get(selected.key) ?? new Set<number>()
      unique.add(index)
      uniqueByStratum.set(selected.key, unique)
    }
  }
  shuffleSchedule(indices, weights, random)
  const uniqueSelected = new Set(indices).size
  return {
    indices,
    weights,
    metrics: {
      version: 1,
      kind: config.kind,
      epoch,
      population: labels.length,
      draws,
      uniqueSelected,
      effectiveSampleSize:
        weightSquaredSum === 0 ? 0 : (weightSum * weightSum) / weightSquaredSum,
      meanImportanceWeight: draws === 0 ? 0 : weightSum / draws,
      maximumImportanceWeight,
      strata: config.strata.map(({ key, targetMass }) => {
        const population = proposal.populationByStratum.get(key)?.length ?? 0
        const selectedDraws = selectedByStratum.get(key) ?? 0
        const proposalMass = selectedDraws / draws
        const probability = population === 0 ? 0 : proposalMass / population
        return {
          key,
          population,
          targetMass,
          proposalMass,
          drawProbabilityPerMember: probability,
          inclusionProbabilityPerMember:
            population === 0 ? 0 : 1 - (1 - 1 / population) ** selectedDraws,
          selectedDraws,
          uniqueSelected: uniqueByStratum.get(key)?.size ?? 0,
        }
      }),
    },
  }
}

function allocateQuotas(
  targetMasses: readonly number[],
  draws: number
): number[] {
  const quotas = new Array<number>(targetMasses.length).fill(1)
  const remaining = draws - targetMasses.length
  if (remaining === 0) return quotas
  const massSum = targetMasses.reduce((sum, mass) => sum + mass, 0)
  const remainders: Array<{ index: number; remainder: number }> = []
  let allocated = 0
  for (let index = 0; index < targetMasses.length; index++) {
    const exact = ((targetMasses[index] ?? 0) / massSum) * remaining
    const whole = Math.floor(exact)
    quotas[index] = (quotas[index] ?? 0) + whole
    allocated += whole
    remainders.push({ index, remainder: exact - whole })
  }
  remainders.sort(
    (left, right) =>
      right.remainder - left.remainder || left.index - right.index
  )
  for (let index = 0; index < remaining - allocated; index++) {
    const target = remainders[index]
    if (target != null) quotas[target.index] = (quotas[target.index] ?? 0) + 1
  }
  return quotas
}

function shuffleSchedule(
  indices: Uint32Array,
  weights: Float64Array,
  random: () => number
): void {
  for (let index = indices.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    const selectedIndex = indices[index] as number
    const selectedWeight = weights[index] as number
    indices[index] = indices[other] as number
    weights[index] = weights[other] as number
    indices[other] = selectedIndex
    weights[other] = selectedWeight
  }
}
