import { parentPort, workerData } from 'node:worker_threads'

import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import {
  championExecutor,
  EvolutionSession,
  type EvolutionSessionOptions,
} from '@neat-evolution/evolution-session'
import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'

import { type Task, type TaskName, tasks } from './tasks.ts'

/** What to change: the settings of a session, and the algorithm by its name. */
export interface Settings extends Pick<
  EvolutionSessionOptions,
  'config' | 'genomeOptions' | 'population'
> {
  algorithm?: AlgorithmName
}

export interface Job {
  task: TaskName
  seed: string
  settings: Settings
  evaluations: number
}

export interface JobResult {
  score: number
  links: number
  hiddenNodes: number
}

const { task, seed, settings, evaluations } = workerData as Job
const { environment, outputActivation, places, test } = await tasks[task](seed)
const { algorithm: name = 'NEAT', genomeOptions, ...rest } = settings
const algorithm = algorithms[name]
/** The nodes of DES-HyperNEAT each have points of their own. Here one node has them all. */
const createPlaces = ({ inputs, outputs }: NonNullable<Task['places']>) =>
  name === 'DES-HyperNEAT'
    ? { inputConfig: [inputs], outputConfig: [outputs] }
    : { inputConfig: inputs, outputConfig: outputs }
const session = new EvolutionSession({
  algorithm,
  environment,
  // Every network of a generation gets the same examples or games.
  schedule: new IndependentEvaluationSchedule({ seedMode: 'shared' }),
  genomeOptions: {
    ...(name === 'CPPN'
      ? { standaloneOutputActivation: outputActivation }
      : { outputActivation }),
    ...(name.endsWith('HyperNEAT') && places != null
      ? createPlaces(places)
      : {}),
    ...genomeOptions,
  },
  seed,
  ...rest,
})
const { populationSize = 100 } = settings.population ?? {}
await session.evolve({ generations: Math.round(evaluations / populationSize) })
// The best network of the last generation. `best` could be one that had easy games.
const champion = session.checkpoint?.champion
if (champion == null) throw new Error('The run produced no champion')
const { links, hiddenNodes } = champion.genome.factoryOptions as {
  links: unknown[]
  hiddenNodes: unknown[]
}
const result: JobResult = {
  score: test(championExecutor(algorithm, champion)),
  links: links.length,
  hiddenNodes: hiddenNodes.length,
}
parentPort?.postMessage(result)
