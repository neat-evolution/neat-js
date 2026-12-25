import { createMessage } from '@neat-evolution/worker-runtime'

import type {
  EvolveLimits,
  Generation,
  StopReason,
} from './EvolutionSession.ts'

export const evolvePopulation = createMessage<
  { name: string; limits: EvolveLimits | undefined },
  StopReason
>('EVOLVE_POPULATION')

export const stopPopulation = createMessage<{ name: string }, null>(
  'STOP_POPULATION'
)

export const reportGeneration = createMessage<
  { name: string; generation: Generation },
  null
>('REPORT_GENERATION')
