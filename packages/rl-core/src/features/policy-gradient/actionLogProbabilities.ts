export function computeActionLogProbability(
  action: Float64Array,
  actionProbabilities: Float64Array
): number {
  if (action.length === actionProbabilities.length) {
    let chosenCount = 0
    let logProbability = 0
    for (let i = 0; i < action.length; i++) {
      if (action[i] === 1) {
        chosenCount += 1
        logProbability += Math.log(
          Math.max(actionProbabilities[i] as number, 1e-10)
        )
      }
    }

    if (chosenCount === 0) {
      throw new Error('Action must contain a chosen index')
    }

    return logProbability
  }

  if (actionProbabilities.length === 2 * action.length) {
    let logProbability = 0
    for (let factorIndex = 0; factorIndex < action.length; factorIndex++) {
      const chosenIndex =
        action[factorIndex] === 1 ? 2 * factorIndex : 2 * factorIndex + 1
      logProbability += Math.log(
        Math.max(actionProbabilities[chosenIndex] as number, 1e-10)
      )
    }
    return logProbability
  }

  throw new Error(
    'Action and action probabilities must have compatible lengths'
  )
}

export function computeActionLogProbabilityFromLogs(
  action: Float64Array,
  logProbabilities: Float64Array
): number {
  if (action.length !== logProbabilities.length) {
    throw new Error('Action and log probabilities must have the same length')
  }
  let chosenCount = 0
  let logProbability = 0
  for (let index = 0; index < action.length; index++) {
    if (action[index] !== 1) continue
    const value = logProbabilities[index]
    if (value == null || !Number.isFinite(value)) {
      throw new Error(`Chosen action log probability ${index} must be finite`)
    }
    chosenCount++
    logProbability += value
  }
  if (chosenCount === 0) throw new Error('Action must contain a chosen index')
  return logProbability
}
