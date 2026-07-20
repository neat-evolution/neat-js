import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { runAsteroidsStandalonePPO } from '../asteroids/AsteroidsStandalonePPO.js'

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
console.log('Asteroids standalone PPO reference')
console.log(
  `  decisions=${args.totalDecisions} model-seed=${args.modelSeed} training-seed=${args.trainingSeed}`
)
console.log(
  `  validation=${args.validationEpisodes}×${args.evaluationMaxEpisodeSteps} held-out=${args.heldOutEpisodes}×${args.evaluationMaxEpisodeSteps}`
)
const report = await runAsteroidsStandalonePPO(args)
console.log(
  `  pre=${report.preTrainingValidation.meanReturn.toFixed(1)} post=${report.postTrainingValidation.meanReturn.toFixed(1)} held-out=${report.heldOut.meanReturn.toFixed(1)}`
)
console.log(
  `  rollouts=${report.diagnostics.rollouts} transitions=${report.diagnostics.transitions} updates=${report.diagnostics.optimizerUpdates} accepted/rejected=${report.diagnostics.acceptedMinibatches}/${report.diagnostics.rejectedMinibatches} elapsed=${(report.elapsedMs / 1000).toFixed(2)}s`
)

if (args.reportPath != null) {
  const path = resolve(
    process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
    args.reportPath
  )
  await mkdir(dirname(path), { recursive: true })
  const { checkpoint, ...boundedReport } = report
  await writeFile(
    path,
    `${JSON.stringify(
      {
        ...boundedReport,
        checkpoint: {
          version: checkpoint.version,
          decisions: checkpoint.decisions,
          emulatorFrames: checkpoint.emulatorFrames,
          nextEpisodeIndex: checkpoint.nextEpisodeIndex,
          continuation: checkpoint.continuation,
          learnerVersion: checkpoint.learner.version,
          optimizerUpdateStep: checkpoint.learner.optimizer.updateStep,
        },
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  console.log(`report=${path}`)
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    totalDecisions: 128,
    modelSeed: 'asteroids:standalone:model',
    trainingSeed: 'asteroids:standalone:training',
    validationSeed: 'asteroids:standalone:validation',
    heldOutSeed: 'asteroids:standalone:held-out',
    validationEpisodes: 1,
    heldOutEpisodes: 1,
    evaluationMaxEpisodeSteps: 128,
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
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
      throw new Error(`Unknown Asteroids standalone PPO argument: ${arg}`)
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
