import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { runAsteroidsVectorPPO } from '../asteroids/AsteroidsVectorPPO.js'

interface Args {
  decisions: number
  seed: string
  outputPath: string
}

const args = parseArgs(process.argv.slice(2))
const common = {
  totalDecisions: args.decisions,
  modelSeed: `${args.seed}:model`,
  trainingSeed: `${args.seed}:training`,
  validationSeed: `${args.seed}:validation`,
  heldOutSeed: `${args.seed}:held-out`,
  validationEpisodes: 1,
  heldOutEpisodes: 1,
  evaluationMaxEpisodeSteps: 1_024,
}
console.log(`Asteroids PPO context study: ${args.decisions} decisions per arm`)
const uniform = await runAsteroidsVectorPPO(common)
const importanceCorrected = await runAsteroidsVectorPPO({
  ...common,
  contextSampling: true,
})
const report = {
  version: 1,
  protocol: 'paired-equal-collection-work',
  seed: args.seed,
  decisionsPerArm: args.decisions,
  uniform,
  importanceCorrected,
}
const path = resolve(
  process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
  args.outputPath
)
await mkdir(dirname(path), { recursive: true })
await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
console.log(
  `  uniform=${uniform.heldOut.meanReturn.toFixed(1)} context=${importanceCorrected.heldOut.meanReturn.toFixed(1)}`
)
console.log(
  `  context ESS=${importanceCorrected.diagnostics.lastImportanceSampling?.effectiveSampleSize.toFixed(1) ?? 'n/a'}/${importanceCorrected.diagnostics.lastImportanceSampling?.draws ?? 0}`
)
console.log(`report=${path}`)

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    decisions: 1_024,
    seed: 'asteroids:context-study',
    outputPath: 'artifacts/asteroids-context-study/report.json',
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--decisions' && next != null) {
      args.decisions = positiveInteger(next, 'decisions')
      index++
    } else if (arg === '--seed' && next != null) {
      args.seed = next
      index++
    } else if (arg === '--output' && next != null) {
      args.outputPath = next
      index++
    } else {
      throw new Error(`Unknown Asteroids context-study argument: ${arg}`)
    }
  }
  if (args.decisions % 1_024 !== 0) {
    throw new Error('decisions must be divisible by 1,024')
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
