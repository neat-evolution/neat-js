import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ExperimentalPPOInheritanceArm } from '@neat-evolution/experimental-learning-state'
import {
  PPO_INHERITANCE_ARMS,
  PPO_INHERITANCE_STAGES,
  type PPOInheritanceStage,
  type PPOInheritanceStudyOptions,
  type PPOInheritanceStudyPhase,
  type PPOInheritanceTask,
  runPPOInheritanceStudy,
} from './runPPOInheritanceExperiment.js'

interface ParsedArgs {
  options: PPOInheritanceStudyOptions
  json: boolean
  reportPath?: string
}

const parsed = parseArgs(process.argv.slice(2))
if (parsed == null) process.exit(0)

const result = await runPPOInheritanceStudy(parsed.options)
if (parsed.reportPath != null) {
  const reportPath = resolve(
    process.env.INIT_CWD ?? process.cwd(),
    parsed.reportPath
  )
  await mkdir(dirname(reportPath), { recursive: true })
  await writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  console.log(`report=${reportPath}`)
}
if (parsed.json) {
  console.log(JSON.stringify(result, null, 2))
} else {
  printResult()
}

function printResult(): void {
  console.log(
    `Project 27 PPO inheritance study: ${result.phase} runs=${result.completedRuns}/${result.requestedRuns}`
  )
  console.log(
    `  seed=${result.baseSeed} parity=${result.parityPassed ? 'verified' : 'FAILED'} reproduction=${result.candidateReproductionPassed ? 'verified' : 'FAILED'} recommendation=${result.recommendation}${result.candidateArm == null ? '' : ` candidate=${result.candidateArm}`}`
  )
  for (const run of result.runs) {
    if (run.status === 'failed') {
      console.log(`\n  run=${run.index} seed=${run.seed} FAILED ${run.error}`)
      continue
    }
    console.log(
      `\n  run=${run.index} seed=${run.seed} task=${run.result.task}/${run.result.stage} initial=${run.result.identicalInitialPopulation ? 'same' : 'DIFFERENT'} gen0=${run.result.identicalGenerationZero ? 'same' : 'DIFFERENT'}`
    )
    for (const arm of run.result.arms) {
      console.log(
        `    ${arm.arm.padEnd(24)} validation=${arm.validationSelectionRawReturn.toFixed(1)}(gen=${arm.validationSelectionGeneration}) held-out=${arm.heldOutRawReturn.toFixed(1)} AUC=${arm.fitnessTransitionAUC.toFixed(4)} transitions=${arm.totalTransitions} elapsed=${(arm.elapsedMs / 1000).toFixed(2)}s`
      )
    }
  }
  if (result.pairedEffects.length > 0) {
    console.log('\n  paired effects versus reset')
    for (const effect of result.pairedEffects) {
      console.log(
        `    ${effect.arm.padEnd(24)} pairs=${effect.completedPairs} auc-diff=${formatSigned(effect.meanValidationAUCDifference)} ci95=[${formatSigned(effect.validationAUCDifference95[0])},${formatSigned(effect.validationAUCDifference95[1])}] median-relative=${formatPercent(effect.medianValidationAUCRelativeDifference)} held-out-raw=${formatSigned(effect.meanHeldOutRawReturnDifference)}`
      )
    }
  }
}

function parseArgs(argv: readonly string[]): ParsedArgs | null {
  const options: PPOInheritanceStudyOptions = {}
  let json = false
  let reportPath: string | undefined
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--task' && next) {
      if (next !== 'cartpole' && next !== 'asteroids') {
        throw new Error(`Unknown experiment task: ${next}`)
      }
      options.task = next as PPOInheritanceTask
      index++
    } else if (arg === '--phase' && next) {
      if (
        next !== 'mechanical' &&
        next !== 'discovery' &&
        next !== 'confirmation'
      ) {
        throw new Error(`Unknown experiment phase: ${next}`)
      }
      options.phase = next as PPOInheritanceStudyPhase
      index++
    } else if (arg === '--stage' && next) {
      if (!PPO_INHERITANCE_STAGES.includes(next as PPOInheritanceStage)) {
        throw new Error(`Unknown experiment stage: ${next}`)
      }
      options.stage = next as PPOInheritanceStage
      index++
    } else if (arg === '--arm' && next) {
      const arms = next.split(',') as ExperimentalPPOInheritanceArm[]
      for (const arm of arms) {
        if (!PPO_INHERITANCE_ARMS.includes(arm)) {
          throw new Error(`Unknown experiment arm: ${arm}`)
        }
      }
      options.arms = arms
      index++
    } else if (arg === '--seed' && next) {
      options.seed = next
      index++
    } else if (arg === '--generations' && next) {
      options.generations = parseInteger(next, 'generations', true)
      index++
    } else if (arg === '--population' && next) {
      options.populationSize = parseInteger(next, 'population')
      index++
    } else if (arg === '--initial-mutations' && next) {
      options.initialMutations = parseInteger(next, 'initial mutations', true)
      index++
    } else if (arg === '--episodes' && next) {
      options.episodes = parseInteger(next, 'episodes')
      index++
    } else if (arg === '--validation-episodes' && next) {
      options.validationEpisodes = parseInteger(next, 'validation episodes')
      index++
    } else if (arg === '--test-episodes' && next) {
      options.testEpisodes = parseInteger(next, 'test episodes')
      index++
    } else if (arg === '--steps' && next) {
      options.maxEpisodeSteps = parseInteger(next, 'steps')
      index++
    } else if (arg === '--epochs' && next) {
      options.epochs = parseInteger(next, 'epochs')
      index++
    } else if (arg === '--minibatch-size' && next) {
      options.minibatchSize = parseInteger(next, 'minibatch size')
      index++
    } else if (arg === '--batch-transitions' && next) {
      options.batchTransitions = parseInteger(next, 'batch transitions')
      index++
    } else if (arg === '--rollout-length' && next) {
      options.rolloutLength = parseInteger(next, 'rollout length')
      index++
    } else if ((arg === '--learning-rate' || arg === '--lr') && next) {
      const value = Number(next)
      if (!(value > 0)) throw new Error('Learning rate must be positive')
      options.learningRate = value
      index++
    } else if (arg === '--json') {
      json = true
    } else if (arg === '--runs' && next) {
      options.runCount = parseInteger(next, 'runs')
      index++
    } else if (arg === '--bootstrap-samples' && next) {
      options.bootstrapSamples = parseInteger(next, 'bootstrap samples')
      index++
    } else if (arg === '--report' && next) {
      reportPath = next
      index++
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      return null
    } else {
      throw new Error(`Unknown PPO inheritance option: ${arg ?? '(empty)'}`)
    }
  }
  return { options, json, ...(reportPath == null ? {} : { reportPath }) }
}

function parseInteger(value: string, label: string, allowZero = false): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < (allowZero ? 0 : 1)) {
    throw new Error(
      `${label} must be ${allowZero ? 'non-negative' : 'positive'}`
    )
  }
  return parsed
}

function printHelp(): void {
  console.log(`Usage: yarn workspace @neat-evolution/demo ppo-inheritance [options]

  --task cartpole|asteroids --phase mechanical|discovery|confirmation
  --stage exact-clone|numeric-mutation|ordinary-neat
  --arm reset,adam,normalization,adam-and-normalization
  --runs N --bootstrap-samples N --report PATH
  --seed VALUE --generations N --population N --initial-mutations N
  --episodes N --validation-episodes N --test-episodes N --steps N --epochs N
  --batch-transitions N --minibatch-size N --rollout-length N --lr N
  --json`)
}

function formatSigned(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(4)}`
}

function formatPercent(value: number): string {
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)}%`
}
