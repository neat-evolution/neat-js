import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { ASTEROIDS_DEFAULT_POLICY_ENCODING } from '../asteroids/AsteroidsPolicyObservation.js'
import {
  ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET,
  createAsteroidsPPOVectorResearchProfile,
  enableAsteroidsContextImportanceSampling,
} from '../asteroids/AsteroidsPPOResearchProfile.js'
import {
  type AsteroidsVectorPPOReport,
  runAsteroidsVectorPPO,
} from '../asteroids/AsteroidsVectorPPO.js'
import {
  ASTEROIDS_EVOLUTION_PPO_ALGORITHMS,
  type AsteroidsEvolutionPPOSampler,
  type AsteroidsEvolutionPPOStudyRun,
  createAsteroidsEvolutionPPOStudySummary,
} from '../asteroids/asteroidsEvolutionPPOStudy.js'
import {
  type AsteroidsMode,
  type AsteroidsOracleResult,
  createAsteroidsPPOLearningBudget,
  createAsteroidsPPOStepAgentConfig,
  runAsteroidsOracleCase,
} from '../asteroids/asteroidsOracle.js'

interface Args {
  phase: 'development' | 'confirmation'
  runs: number
  full: boolean
  seed: string
  outputPath: string
  frozenConfigHash?: string
}

interface EvolutionArm {
  mode: AsteroidsMode
  sampler: AsteroidsEvolutionPPOSampler
}

const EVOLUTION_ARMS: readonly EvolutionArm[] = [
  { mode: 'vanilla', sampler: 'not-applicable' },
  { mode: 'ppo-no-update', sampler: 'uniform' },
  { mode: 'ppo-baldwinian', sampler: 'uniform' },
  { mode: 'ppo-baldwinian', sampler: 'importance-corrected' },
  { mode: 'ppo-lamarckian', sampler: 'uniform' },
  { mode: 'ppo-lamarckian', sampler: 'importance-corrected' },
]
const BOOTSTRAP_SAMPLES = 2_000

const args = parseArgs(process.argv.slice(2))
const evolutionRuns: AsteroidsEvolutionPPOStudyRun[] = []
const standalone: Array<{
  run: number
  seed: string
  sampler: 'uniform' | 'importance-corrected'
  report: AsteroidsVectorPPOReport
}> = []
const evolutionProfile = args.full
  ? {
      iterations: 50,
      populationSize: 32,
      initialMutations: 100,
      episodes: 16,
      validationEpisodes: 10,
      testEpisodes: 30,
      maxEpisodeSteps: 27_000,
      scoreProfile: 'standard' as const,
    }
  : {
      iterations: 0,
      populationSize: 2,
      initialMutations: 10,
      episodes: 1,
      validationEpisodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 128,
      scoreProfile: 'smoke' as const,
    }
const standaloneDecisions = args.full
  ? ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET
  : 1_024
const evolutionaryBudget = createAsteroidsPPOLearningBudget(
  {
    algorithm: 'NEAT',
    mode: 'ppo-lamarckian',
    episodes: evolutionProfile.episodes,
    maxEpisodeSteps: evolutionProfile.maxEpisodeSteps,
  },
  evolutionProfile.episodes,
  evolutionProfile.maxEpisodeSteps
)
const standaloneProfile = createAsteroidsPPOVectorResearchProfile({
  totalDecisions: standaloneDecisions,
})
const protocol = {
  standaloneDecisions,
  evolutionProfile,
  algorithms: ASTEROIDS_EVOLUTION_PPO_ALGORITHMS,
  arms: EVOLUTION_ARMS,
  lifecycle: {
    numericRefresh: 'optimizer-update',
    fullTopologyRedevelopment: 'evaluation-finalization',
    ppoPeriodicRedevelopment: 'unsupported-rollout-invalidating',
  },
  standaloneProfiles: {
    uniform: standaloneProfile,
    importanceCorrected:
      enableAsteroidsContextImportanceSampling(standaloneProfile),
  },
  evolutionaryPPO: {
    uniform: createAsteroidsPPOStepAgentConfig(evolutionaryBudget, {}),
    importanceCorrected: createAsteroidsPPOStepAgentConfig(
      { ...evolutionaryBudget, contextSampling: true },
      {}
    ),
  },
  analysis: {
    pairedBootstrapSamples: BOOTSTRAP_SAMPLES,
    confidenceLevel: 0.95,
  },
}
const configHash = `sha256:${createHash('sha256')
  .update(JSON.stringify(protocol))
  .digest('hex')}`
if (args.phase === 'confirmation' && args.frozenConfigHash !== configHash) {
  throw new Error(`confirmation requires --frozen-config-hash ${configHash}`)
}

console.log(
  `Asteroids evolutionary PPO study: ${args.phase} ${args.runs} run(s) ${args.full ? 'full' : 'smoke'}`
)
console.log(
  '  topology cadence=numeric optimizer-update; full redevelopment evaluation-finalization; periodic PPO redevelopment unsupported'
)
console.log(`  config=${configHash}`)
for (let run = 0; run < args.runs; run++) {
  const seed = `${args.seed}:${args.phase}:run:${run}`
  for (const sampler of ['uniform', 'importance-corrected'] as const) {
    console.log(`  standalone/${sampler} run=${run + 1}/${args.runs}`)
    const report = await runAsteroidsVectorPPO({
      totalDecisions: standaloneDecisions,
      modelSeed: `${seed}:standalone:model`,
      trainingSeed: `${seed}:standalone:training`,
      validationSeed: `${seed}:validation`,
      heldOutSeed: `${seed}:held-out`,
      validationEpisodes: args.full ? 10 : 1,
      heldOutEpisodes: args.full ? 30 : 1,
      evaluationMaxEpisodeSteps: evolutionProfile.maxEpisodeSteps,
      contextSampling: sampler === 'importance-corrected',
    })
    standalone.push({ run, seed, sampler, report })
  }
  for (const algorithm of ASTEROIDS_EVOLUTION_PPO_ALGORITHMS) {
    for (const arm of EVOLUTION_ARMS) {
      console.log(
        `  ${algorithm}/${arm.mode}/${arm.sampler} run=${run + 1}/${args.runs}`
      )
      let result: AsteroidsOracleResult
      try {
        result = await runAsteroidsOracleCase({
          ...evolutionProfile,
          algorithm,
          mode: arm.mode,
          seed,
          ...(args.full ? {} : { threadCount: 2, taskCount: 2 }),
          stopOnTarget: false,
          contextSampling: arm.sampler === 'importance-corrected',
        })
      } catch (error) {
        result = {
          algorithm,
          mode: arm.mode,
          inputEncoding: ASTEROIDS_DEFAULT_POLICY_ENCODING,
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        }
      }
      evolutionRuns.push({ run, seed, sampler: arm.sampler, result })
    }
  }
}
const summary = createAsteroidsEvolutionPPOStudySummary(evolutionRuns, {
  phase: args.phase,
  requestedRuns: args.runs,
  seed: args.seed,
  bootstrapSamples: BOOTSTRAP_SAMPLES,
})
const report = {
  version: 1,
  generatedAt: new Date().toISOString(),
  phase: args.phase,
  full: args.full,
  seed: args.seed,
  runs: args.runs,
  configHash,
  protocol,
  summary,
  standalone,
  evolutionRuns,
}
const path = resolve(
  process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
  args.outputPath
)
await mkdir(dirname(path), { recursive: true })
await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
console.log(
  `  completed=${summary.arms.reduce((sum, arm) => sum + arm.completed, 0)} failures=${summary.failures} work-violations=${summary.workViolations.length} recommendation=${summary.recommendation}`
)
console.log(`report=${path}`)

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    phase: 'development',
    runs: 1,
    full: false,
    seed: 'asteroids:evolution-ppo-study',
    outputPath: 'artifacts/asteroids-evolution-ppo-study/report.json',
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--full') args.full = true
    else if (arg === '--phase' && next != null) {
      if (next !== 'development' && next !== 'confirmation') {
        throw new Error('phase must be development or confirmation')
      }
      args.phase = next
      index++
    } else if (arg === '--runs' && next != null) {
      args.runs = positiveInteger(next, 'runs')
      index++
    } else if (arg === '--seed' && next != null) {
      args.seed = next
      index++
    } else if (arg === '--output' && next != null) {
      args.outputPath = next
      index++
    } else if (arg === '--frozen-config-hash' && next != null) {
      args.frozenConfigHash = next
      index++
    } else {
      throw new Error(`Unknown evolutionary PPO study argument: ${arg}`)
    }
  }
  if (args.phase === 'confirmation' && (!args.full || args.runs < 20)) {
    throw new Error('confirmation requires --full and at least 20 runs')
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
