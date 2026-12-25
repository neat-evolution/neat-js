import {
  type BuiltInEvolutionAlgorithmName,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '@neat-evolution/evolution-session'

export type DemoAlgorithm = BuiltInEvolutionAlgorithmName
export type DemoTask = 'iris' | 'cartpole'

export interface DemoMatrixArgs {
  task: DemoTask
  full: boolean
  algorithms: DemoAlgorithm[]
  seed: string
  strict: boolean
  fixedWork: boolean
  generations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  threadCount?: number
  taskCount?: number
  pageSize?: number
  algorithmProfile?: string
  reportPath?: string
  fitnessProfile?: string
  startProfile?: string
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
  const args: DemoMatrixArgs = {
    task,
    full: false,
    algorithms,
    seed: `demo:${task}`,
    strict: true,
    fixedWork: false,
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
    } else if ((arg === '--method' || arg === '--algorithm') && next) {
      algorithms = parseAlgorithmSelection(next)
      args.algorithms = algorithms
      index++
    } else if (arg === '--seed' && next) {
      args.seed = next
      index++
    } else if (arg === '--runs' && next) {
      args.runCount = parsePositiveInteger(next, 'runs')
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
    } else if (arg === '--profile' && next) {
      args.algorithmProfile = next
      index++
    } else if (arg === '--report' && next) {
      args.reportPath = next
      index++
    } else if (arg === '--fitness' && next) {
      args.fitnessProfile = next
      index++
    } else if (arg === '--starts' && next) {
      args.startProfile = next
      index++
    } else if (arg === '--preset' && next) {
      if (next === 'benchmark' || next === 'full') args.full = true
      else if (next !== 'smoke') {
        throw new Error(`Unknown ${task} preset: ${next}`)
      }
      index++
    } else if (arg === '--help' || arg === '-h') {
      printDemoHelp(task)
      process.exitCode = 0
      return { ...args, algorithms: [] }
    } else {
      throw new Error(`Unknown ${task} option: ${arg ?? '(empty)'}`)
    }
  }

  args.algorithms = algorithms
  return args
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

export function printDemoHelp(task: DemoTask): void {
  console.log(`${task} demo matrix`)
  console.log('  --full                         use the evidence preset')
  console.log(
    '  --method neat,hyperneat       select methods or all/standard/indirect'
  )
  console.log('  --generations N --population N --initial-mutations N')
  console.log('  --episodes N --test-episodes N --steps N')
  console.log(
    '  --seed VALUE --runs N --threads N --tasks N --page-size N --profile NAME --report PATH'
  )
  console.log(
    '  --allow-failures                report failures without a nonzero exit'
  )
}
