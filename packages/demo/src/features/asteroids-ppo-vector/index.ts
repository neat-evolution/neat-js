import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET } from '../asteroids/AsteroidsPPOResearchProfile.js'
import { runAsteroidsVectorPPO } from '../asteroids/AsteroidsVectorPPO.js'

interface Args {
  totalDecisions: number
  modelSeed: string
  trainingSeed: string
  validationSeed: string
  heldOutSeed: string
  validationEpisodes: number
  heldOutEpisodes: number
  evaluationMaxEpisodeSteps: number
  reportPath?: string
}

const args = parseArgs(process.argv.slice(2))
console.log('Asteroids eight-stream PPO reference')
console.log(
  `  decisions=${args.totalDecisions} streams=8 rollout=8×128 batch=1024`
)
const report = await runAsteroidsVectorPPO(args)
console.log(
  `  pre=${report.preTrainingValidation.meanReturn.toFixed(1)} post=${report.postTrainingValidation.meanReturn.toFixed(1)} held-out=${report.heldOut.meanReturn.toFixed(1)}`
)
console.log(
  `  rollouts=${report.diagnostics.rollouts} transitions=${report.diagnostics.transitions} updates=${report.diagnostics.optimizerUpdates} accepted/rejected=${report.diagnostics.acceptedMinibatches}/${report.diagnostics.rejectedMinibatches} frames=${report.training.emulatorFrames} elapsed=${(report.elapsedMs / 1000).toFixed(2)}s`
)

if (args.reportPath != null) {
  const path = resolve(
    process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
    args.reportPath
  )
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(`report=${path}`)
}

function parseArgs(argv: readonly string[]): Args {
  const full = argv.includes('--full')
  const args: Args = {
    totalDecisions: full ? ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET : 1_024,
    modelSeed: 'asteroids:vector:model',
    trainingSeed: 'asteroids:vector:training',
    validationSeed: 'asteroids:vector:validation',
    heldOutSeed: 'asteroids:vector:held-out',
    validationEpisodes: full ? 10 : 1,
    heldOutEpisodes: full ? 30 : 1,
    evaluationMaxEpisodeSteps: full ? 27_000 : 128,
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--full') continue
    if (arg === '--decisions' && next != null) {
      args.totalDecisions = positiveInteger(next, 'decisions')
      index++
    } else if (arg === '--model-seed' && next != null) {
      args.modelSeed = next
      index++
    } else if (arg === '--training-seed' && next != null) {
      args.trainingSeed = next
      index++
    } else if (arg === '--validation-seed' && next != null) {
      args.validationSeed = next
      index++
    } else if (arg === '--held-out-seed' && next != null) {
      args.heldOutSeed = next
      index++
    } else if (arg === '--validation-episodes' && next != null) {
      args.validationEpisodes = positiveInteger(next, 'validation episodes')
      index++
    } else if (arg === '--held-out-episodes' && next != null) {
      args.heldOutEpisodes = positiveInteger(next, 'held-out episodes')
      index++
    } else if (arg === '--evaluation-steps' && next != null) {
      args.evaluationMaxEpisodeSteps = positiveInteger(next, 'evaluation steps')
      index++
    } else if (arg === '--report' && next != null) {
      args.reportPath = next
      index++
    } else {
      throw new Error(`Unknown Asteroids vector PPO argument: ${arg}`)
    }
  }
  return args
}

function positiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer`)
  }
  return parsed
}
