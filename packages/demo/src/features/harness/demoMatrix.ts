import {
  type BuiltInEvolutionAlgorithmName,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '@neat-evolution/evolution-session'

export const DEMO_MODES = [
  'vanilla',
  'backprop-baldwinian',
  'backprop-lamarckian',
  'ppo-no-update',
  'ppo-baldwinian',
  'ppo-lamarckian',
] as const

export type DemoMode = (typeof DEMO_MODES)[number]
export type DemoAlgorithm = BuiltInEvolutionAlgorithmName
export type DemoTask = 'iris' | 'cartpole' | 'asteroids'
export type DemoStudyPhase = 'development' | 'confirmation'

export const DEMO_TASK_MODES = {
  iris: ['vanilla', 'backprop-baldwinian', 'backprop-lamarckian'],
  cartpole: [
    'vanilla',
    'backprop-baldwinian',
    'backprop-lamarckian',
    'ppo-baldwinian',
    'ppo-lamarckian',
  ],
  asteroids: ['vanilla', 'ppo-no-update', 'ppo-baldwinian', 'ppo-lamarckian'],
} as const satisfies Record<DemoTask, readonly DemoMode[]>

export interface DemoMatrixArgs {
  task: DemoTask
  full: boolean
  algorithms: DemoAlgorithm[]
  modes: DemoMode[]
  seed: string
  strict: boolean
  fixedWork: boolean
  calibrate: boolean
  generations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  validationEpisodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  threadCount?: number
  taskCount?: number
  pageSize?: number
  epochs?: number
  learningRate?: number
  valueLossCoefficient?: number
  criticArchitecture?:
    | 'shared-phenotype'
    | 'separate-fixed-topology'
    | 'coevolved-composite'
  variationProfile?:
    | 'standard'
    | 'asexual'
    | 'learning-stable'
    | 'inheritance-only'
  algorithmProfile?: string
  reportPath?: string
  batchTransitions?: number
  minibatchSize?: number
  rolloutLength?: number
  frameSkip?: number
  maxNoops?: number
  fitnessProfile?: string
  startProfile?: string
  studyPhase?: DemoStudyPhase
  observationProfile?: string
  bootstrapSamples?: number
  runCount: number
}

const SMOKE_ALGORITHMS = ['NEAT', 'HyperNEAT'] as const
const STANDARD_ALGORITHMS = ['NEAT', 'CPPN'] as const
const INDIRECT_ALGORITHMS = [
  'HyperNEAT',
  'ES-HyperNEAT',
  'DES-HyperNEAT',
] as const

export function parseDemoMatrixArgs(
  task: DemoTask,
  argv: readonly string[]
): DemoMatrixArgs {
  let algorithms: DemoAlgorithm[] = [...SMOKE_ALGORITHMS]
  let explicitModes: DemoMode[] | undefined
  const selectedKinds = new Set<'vanilla' | 'backprop' | 'ppo'>()
  const selectedInheritance = new Set<'baldwinian' | 'lamarckian'>()
  const args: DemoMatrixArgs = {
    task,
    full: false,
    algorithms,
    modes: [],
    seed: `demo:${task}`,
    strict: true,
    fixedWork: false,
    calibrate: false,
    runCount: 1,
  }

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--full') {
      args.full = true
    } else if (arg === '--strict') {
      args.strict = true
    } else if (arg === '--allow-failures') {
      args.strict = false
    } else if (arg === '--fixed-work') {
      args.fixedWork = true
    } else if (arg === '--calibrate') {
      if (task !== 'asteroids') {
        throw new Error('--calibrate is supported only by the Asteroids demo')
      }
      args.calibrate = true
    } else if (arg === '--vanilla') {
      selectedKinds.add('vanilla')
    } else if (arg === '--backprop') {
      selectedKinds.add('backprop')
    } else if (arg === '--ppo') {
      selectedKinds.add('ppo')
    } else if (arg === '--baldwinian') {
      selectedInheritance.add('baldwinian')
    } else if (arg === '--lamarckian') {
      selectedInheritance.add('lamarckian')
    } else if ((arg === '--method' || arg === '--algorithm') && next) {
      algorithms = parseAlgorithmSelection(next)
      args.algorithms = algorithms
      index++
    } else if (arg === '--mode' && next) {
      explicitModes = parseModeSelection(next)
      index++
    } else if (arg === '--seed' && next) {
      args.seed = next
      index++
    } else if (arg === '--runs' && next) {
      args.runCount = parsePositiveInteger(next, 'runs')
      index++
    } else if (arg === '--study' && next) {
      if (task !== 'asteroids') {
        throw new Error('--study is supported only by the Asteroids demo')
      }
      if (next !== 'development' && next !== 'confirmation') {
        throw new Error(
          'Asteroids study must be "development" or "confirmation"'
        )
      }
      args.studyPhase = next
      index++
    } else if (arg === '--observation' && next) {
      if (task !== 'asteroids') {
        throw new Error('--observation is supported only by the Asteroids demo')
      }
      if (!['legacy', 'complete', 'compare', 'v4', 'v5'].includes(next)) {
        throw new Error(
          'Asteroids observation must be legacy, complete, or compare'
        )
      }
      args.observationProfile = next
      index++
    } else if (arg === '--bootstrap-samples' && next) {
      if (task !== 'asteroids') {
        throw new Error(
          '--bootstrap-samples is supported only by the Asteroids demo'
        )
      }
      args.bootstrapSamples = parsePositiveInteger(next, 'bootstrap samples')
      index++
    } else if (arg === '--generations' && next) {
      args.generations = parseNonNegativeInteger(next, 'generations')
      index++
    } else if (arg === '--population' && next) {
      args.populationSize = parsePositiveInteger(next, 'population')
      index++
    } else if (arg === '--initial-mutations' && next) {
      args.initialMutations = parseNonNegativeInteger(next, 'initial mutations')
      index++
    } else if (arg === '--episodes' && next) {
      args.episodes = parsePositiveInteger(next, 'episodes')
      index++
    } else if (arg === '--validation-episodes' && next) {
      if (task !== 'asteroids') {
        throw new Error(
          '--validation-episodes is supported only by the Asteroids demo'
        )
      }
      args.validationEpisodes = parsePositiveInteger(
        next,
        'validation episodes'
      )
      index++
    } else if (arg === '--test-episodes' && next) {
      args.testEpisodes = parsePositiveInteger(next, 'test episodes')
      index++
    } else if (arg === '--steps' && next) {
      args.maxEpisodeSteps = parsePositiveInteger(next, 'steps')
      index++
    } else if (arg === '--threads' && next) {
      args.threadCount = parsePositiveInteger(next, 'threads')
      index++
    } else if (arg === '--tasks' && next) {
      args.taskCount = parsePositiveInteger(next, 'tasks')
      index++
    } else if (arg === '--page-size' && next) {
      args.pageSize = parsePositiveInteger(next, 'page size')
      index++
    } else if (arg === '--epochs' && next) {
      args.epochs = parsePositiveInteger(next, 'epochs')
      index++
    } else if ((arg === '--learning-rate' || arg === '--lr') && next) {
      args.learningRate = parsePositiveNumber(next, 'learning rate')
      index++
    } else if (arg === '--value-loss-coefficient' && next) {
      args.valueLossCoefficient = parseNonNegativeNumber(
        next,
        'value loss coefficient'
      )
      index++
    } else if (arg === '--critic' && next) {
      if (task !== 'asteroids') {
        throw new Error('--critic is supported only by the Asteroids demo')
      }
      if (next !== 'shared' && next !== 'separate' && next !== 'composite') {
        throw new Error(
          'Asteroids critic must be shared, separate, or composite'
        )
      }
      args.criticArchitecture =
        next === 'shared'
          ? 'shared-phenotype'
          : next === 'separate'
            ? 'separate-fixed-topology'
            : 'coevolved-composite'
      index++
    } else if (arg === '--variation' && next) {
      if (
        next !== 'standard' &&
        next !== 'asexual' &&
        next !== 'learning-stable' &&
        next !== 'inheritance-only'
      ) {
        throw new Error(`Unknown policy variation profile: ${next}`)
      }
      args.variationProfile = next
      index++
    } else if (arg === '--profile' && next) {
      args.algorithmProfile = next
      index++
    } else if (arg === '--report' && next) {
      args.reportPath = next
      index++
    } else if (arg === '--batch-transitions' && next) {
      args.batchTransitions = parsePositiveInteger(next, 'batch transitions')
      index++
    } else if (arg === '--minibatch-size' && next) {
      args.minibatchSize = parsePositiveInteger(next, 'minibatch size')
      index++
    } else if (arg === '--rollout-length' && next) {
      args.rolloutLength = parsePositiveInteger(next, 'rollout length')
      index++
    } else if (arg === '--frame-skip' && next) {
      args.frameSkip = parsePositiveInteger(next, 'frame skip')
      index++
    } else if (arg === '--max-noops' && next) {
      args.maxNoops = parseNonNegativeInteger(next, 'maximum no-ops')
      index++
    } else if (arg === '--fitness' && next) {
      args.fitnessProfile = next
      index++
    } else if (arg === '--starts' && next) {
      args.startProfile = next
      index++
    } else if (arg === '--preset' && next) {
      if (next === 'benchmark' || next === 'full') args.full = true
      else if (next !== 'smoke' && next !== 'audit') {
        throw new Error(`Unknown ${task} preset: ${next}`)
      }
      index++
    } else if (arg === '--help' || arg === '-h') {
      printDemoHelp(task)
      process.exitCode = 0
      return { ...args, algorithms: [], modes: [] }
    } else {
      throw new Error(`Unknown ${task} option: ${arg ?? '(empty)'}`)
    }
  }

  const supportedModes = DEMO_TASK_MODES[task]
  const requestedModes =
    explicitModes ??
    (selectedKinds.size === 0 && selectedInheritance.size === 0
      ? defaultModes(task)
      : selectModes(supportedModes, selectedKinds, selectedInheritance))
  const unsupported = requestedModes.filter(
    (mode) => !supportedModes.includes(mode as never)
  )
  if (unsupported.length > 0) {
    throw new Error(
      `${task} does not support ${unsupported.join(', ')}; supported modes: ${supportedModes.join(', ')}`
    )
  }
  args.algorithms = algorithms
  args.modes = requestedModes
  return args
}

function defaultModes(task: DemoTask): DemoMode[] {
  if (task === 'iris') return ['vanilla', 'backprop-lamarckian']
  return [...DEMO_TASK_MODES[task]]
}

function selectModes(
  supported: readonly DemoMode[],
  kinds: ReadonlySet<'vanilla' | 'backprop' | 'ppo'>,
  inheritance: ReadonlySet<'baldwinian' | 'lamarckian'>
): DemoMode[] {
  if (kinds.size === 0 && inheritance.size === 0) return [...supported]
  return supported.filter((mode) => {
    if (mode === 'vanilla') return kinds.has('vanilla')
    if (mode === 'ppo-no-update') {
      return kinds.has('ppo') && inheritance.size === 0
    }
    const [kind, modeInheritance] = mode.split('-') as [
      'backprop' | 'ppo',
      'baldwinian' | 'lamarckian',
    ]
    const kindMatches = kinds.size === 0 || kinds.has(kind)
    const inheritanceMatches =
      inheritance.size === 0 || inheritance.has(modeInheritance)
    return kindMatches && inheritanceMatches
  })
}

function parseAlgorithmSelection(value: string): DemoAlgorithm[] {
  const selected = new Set<DemoAlgorithm>()
  for (const token of splitSelection(value)) {
    const normalized = token.toLowerCase()
    if (normalized === 'all') {
      for (const algorithm of SUPPORTED_EVOLUTION_ALGORITHMS) {
        selected.add(algorithm)
      }
    } else if (normalized === 'smoke') {
      for (const algorithm of SMOKE_ALGORITHMS) selected.add(algorithm)
    } else if (normalized === 'standard' || normalized === 'direct') {
      for (const algorithm of STANDARD_ALGORITHMS) selected.add(algorithm)
    } else if (normalized === 'indirect') {
      for (const algorithm of INDIRECT_ALGORITHMS) selected.add(algorithm)
    } else {
      selected.add(parseAlgorithm(token))
    }
  }
  return [...selected]
}

function parseAlgorithm(value: string): DemoAlgorithm {
  const normalized = value
    .toLowerCase()
    .replaceAll('_', '-')
    .replaceAll(' ', '')
  const aliases: Record<string, DemoAlgorithm> = {
    neat: 'NEAT',
    cppn: 'CPPN',
    hyperneat: 'HyperNEAT',
    'es-hyperneat': 'ES-HyperNEAT',
    eshyperneat: 'ES-HyperNEAT',
    'des-hyperneat': 'DES-HyperNEAT',
    deshyperneat: 'DES-HyperNEAT',
  }
  const algorithm = aliases[normalized]
  if (algorithm == null) throw new Error(`Unknown demo method: ${value}`)
  return algorithm
}

function parseModeSelection(value: string): DemoMode[] {
  const selected = new Set<DemoMode>()
  for (const token of splitSelection(value)) {
    if (token === 'all') {
      for (const mode of DEMO_MODES) selected.add(mode)
    } else if (token === 'backprop') {
      selected.add('backprop-baldwinian')
      selected.add('backprop-lamarckian')
    } else if (token === 'ppo') {
      selected.add('ppo-baldwinian')
      selected.add('ppo-lamarckian')
    } else if (DEMO_MODES.includes(token as DemoMode)) {
      selected.add(token as DemoMode)
    } else {
      throw new Error(`Unknown demo mode: ${token}`)
    }
  }
  return [...selected]
}

function splitSelection(value: string): string[] {
  const values = value
    .split(',')
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
  if (values.length === 0) throw new Error('Demo selection cannot be empty')
  return values
}

function parsePositiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Demo ${label} must be a positive integer`)
  }
  return parsed
}

function parseNonNegativeInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Demo ${label} must be a non-negative integer`)
  }
  return parsed
}

function parsePositiveNumber(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Demo ${label} must be a positive number`)
  }
  return parsed
}

function parseNonNegativeNumber(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Demo ${label} must be a non-negative number`)
  }
  return parsed
}

export function printDemoHelp(task: DemoTask): void {
  console.log(`${task} demo matrix`)
  console.log('  --full                         use the evidence preset')
  console.log(
    '  --method neat,hyperneat       select methods or all/standard/indirect'
  )
  console.log('  --mode vanilla,ppo-lamarckian select exact modes')
  console.log('  --vanilla | --backprop | --ppo')
  console.log('  --baldwinian | --lamarckian')
  console.log('  --generations N --population N --initial-mutations N')
  console.log(
    '  --episodes N --validation-episodes N --test-episodes N --steps N'
  )
  if (task === 'asteroids') {
    console.log(
      '  --calibrate                    inspect 4/8/16/32-game rank stability'
    )
    console.log(
      '  --epochs N --batch-transitions N --minibatch-size N --rollout-length N'
    )
    console.log(
      '  --variation standard|asexual|learning-stable|inheritance-only'
    )
    console.log(
      '  --critic shared|separate|composite  Asteroids PPO actor/critic topology'
    )
    console.log('  --value-loss-coefficient N')
    console.log('  --study development|confirmation --bootstrap-samples N')
  }
  console.log(
    '  --seed VALUE --runs N --threads N --tasks N --page-size N --profile NAME --report PATH'
  )
  console.log(
    '  --allow-failures                report failures without a nonzero exit'
  )
}
