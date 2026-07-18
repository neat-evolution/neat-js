import type { ExperimentalPPOInheritanceArm } from '@neat-evolution/experimental-learning-state'
import {
  PPO_INHERITANCE_ARMS,
  PPO_INHERITANCE_STAGES,
  type PPOInheritanceExperimentOptions,
  type PPOInheritanceStage,
  type PPOInheritanceTask,
  runPPOInheritanceExperiment,
} from './runPPOInheritanceExperiment.js'

interface ParsedArgs {
  options: PPOInheritanceExperimentOptions
  json: boolean
}

const parsed = parseArgs(process.argv.slice(2))
if (parsed == null) process.exit(0)

const result = await runPPOInheritanceExperiment(parsed.options)
if (parsed.json) {
  console.log(JSON.stringify(result, null, 2))
} else {
  printResult()
}

function printResult(): void {
  console.log(
    `Project 16 PPO inheritance experiment: ${result.task}/${result.stage}`
  )
  console.log(
    `  seed=${result.seed} population=${result.populationSize} priming=${result.initialMutations}`
  )
  console.log(`  inputs=${result.inputContract}`)
  console.log(
    `  paired initial population=${result.identicalInitialPopulation ? 'verified' : 'FAILED'}`
  )
  for (const arm of result.arms) {
    console.log(
      `\n  ${arm.arm}: selection=${arm.selectionFitness.toFixed(4)} held-out=${arm.heldOutFitness.toFixed(4)} AUC/transition=${arm.fitnessTransitionAUC.toFixed(4)} transitions=${arm.totalTransitions} elapsed=${(arm.elapsedMs / 1000).toFixed(2)}s`
    )
    for (const generation of arm.generations) {
      console.log(
        `    gen ${generation.generation}: best=${generation.bestFitness.toFixed(4)} mean=${generation.meanFitness.toFixed(4)} transitions=${generation.transitions} slots=${generation.optimizerSlots} obs-n=${generation.observationSamples} state-genomes=${generation.durableStateGenomes}`
      )
    }
  }
}

function parseArgs(argv: readonly string[]): ParsedArgs | null {
  const options: PPOInheritanceExperimentOptions = {}
  let json = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--task' && next) {
      if (next !== 'cartpole' && next !== 'asteroids') {
        throw new Error(`Unknown experiment task: ${next}`)
      }
      options.task = next as PPOInheritanceTask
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
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      return null
    } else {
      throw new Error(`Unknown PPO inheritance option: ${arg ?? '(empty)'}`)
    }
  }
  return { options, json }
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

  --task cartpole|asteroids
  --stage exact-clone|numeric-mutation|ordinary-neat
  --arm reset,adam,normalization,adam-and-normalization
  --seed VALUE --generations N --population N --initial-mutations N
  --episodes N --test-episodes N --steps N --epochs N
  --batch-transitions N --minibatch-size N --rollout-length N --lr N
  --json`)
}
