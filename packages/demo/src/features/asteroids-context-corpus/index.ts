import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { AsteroidsDecisionContextCorpusBuilder } from '../asteroids/AsteroidsDecisionContextCorpus.js'
import { createAsteroidsPPOVectorResearchProfile } from '../asteroids/AsteroidsPPOResearchProfile.js'
import { createAsteroidsVectorPPOSession } from '../asteroids/AsteroidsVectorPPO.js'

interface Args {
  decisions: number
  modelSeed: string
  trainingSeed: string
  outputPath: string
}

const args = parseArgs(process.argv.slice(2))
const profile = createAsteroidsPPOVectorResearchProfile({
  totalDecisions: args.decisions,
})
profile.ppo.updatesEnabled = false
const builder = new AsteroidsDecisionContextCorpusBuilder({
  maxRecords: args.decisions,
  source: {
    modelSeed: args.modelSeed,
    trainingSeed: args.trainingSeed,
    decisions: args.decisions,
    updatesEnabled: false,
  },
})
const session = createAsteroidsVectorPPOSession({
  profile,
  modelSeed: args.modelSeed,
  trainingSeed: args.trainingSeed,
  onRolloutAnalysis: (analysis) => builder.observe(analysis),
})
try {
  await session.train(args.decisions)
} finally {
  await session.finalize()
}
const corpus = builder.build()
const path = resolve(
  process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
  args.outputPath
)
await mkdir(dirname(path), { recursive: true })
await writeFile(path, `${JSON.stringify(corpus, null, 2)}\n`, 'utf8')
console.log(
  `Asteroids context corpus: ${corpus.summary.records} records, ${corpus.summary.unknownRecords} unknown, ${corpus.summary.violations.length} violations`
)
for (const [category, summary] of Object.entries(corpus.summary.categories)) {
  console.log(
    `  ${category}: ${summary.count} (${(summary.share * 100).toFixed(1)}%)`
  )
}
console.log(`corpus=${path}`)

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    decisions: 1_024,
    modelSeed: 'asteroids:context-corpus:model',
    trainingSeed: 'asteroids:context-corpus:training',
    outputPath: 'artifacts/asteroids-decision-context/corpus.json',
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--decisions' && next != null) {
      args.decisions = positiveInteger(next, 'decisions')
      index++
    } else if (arg === '--model-seed' && next != null) {
      args.modelSeed = next
      index++
    } else if (arg === '--training-seed' && next != null) {
      args.trainingSeed = next
      index++
    } else if (arg === '--output' && next != null) {
      args.outputPath = next
      index++
    } else {
      throw new Error(`Unknown Asteroids context-corpus argument: ${arg}`)
    }
  }
  if (args.decisions % 1_024 !== 0) {
    throw new Error('decisions must be divisible by the 1,024-transition batch')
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
