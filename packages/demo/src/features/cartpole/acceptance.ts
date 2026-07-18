import { runCartPoleAcceptance } from './cartPoleAcceptance.js'

const json = process.argv.slice(2).includes('--json')
const summary = await runCartPoleAcceptance()

if (json) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  console.log('CartPole-v1 canonical NEAT acceptance (6 deterministic seeds)')
  for (const result of summary.results) {
    if (result.status === 'completed') {
      console.log(
        `${result.seed.padEnd(25)} generation=${String(result.firstTargetGeneration ?? '-').padStart(3)} solve-time=${((result.timeToTargetMs ?? result.elapsedMs) / 1000).toFixed(2).padStart(6)}s test=${result.testFitness.toFixed(3)} survival=${result.testSurvivalReturn.toFixed(3)} v1=${result.testV1Return.toFixed(3)} random=${result.testRandomBaselineFitness.toFixed(3)} ${result.meetsModeObjective && result.testPolicySolved ? 'PASS' : 'MISS'}`
      )
    } else if (result.status === 'failed') {
      console.log(`${result.seed} failed: ${result.error}`)
    } else {
      console.log(`${result.seed} unsupported: ${result.reason}`)
    }
  }
  console.log(
    `summary test-mean=${summary.meanTestFitness.toFixed(3)} test-minimum=${summary.minimumTestFitness.toFixed(3)} survival-mean=${summary.meanTestSurvivalReturn.toFixed(3)} survival-minimum=${summary.minimumTestSurvivalReturn.toFixed(3)} v1-mean=${summary.meanTestV1Return.toFixed(3)} v1-minimum=${summary.minimumTestV1Return.toFixed(3)} random=${summary.meanTestRandomBaselineFitness.toFixed(3)} solved=${summary.solvedRuns}/${summary.results.length} mean-generation=${summary.meanSolvedGeneration.toFixed(1)} max-generation=${summary.maximumSolvedGeneration} mean-solve-time=${(summary.meanTimeToSolveMs / 1000).toFixed(2)}s total=${(summary.elapsedMs / 1000).toFixed(2)}s ${summary.passed ? 'PASS' : 'FAIL'}`
  )
}

if (!summary.passed) process.exitCode = 1
