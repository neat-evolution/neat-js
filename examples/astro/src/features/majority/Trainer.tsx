import { EvolutionSession } from '@neat-evolution/evolution-session'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { createSignal, onCleanup, onMount } from 'solid-js'

import { createEnvironment } from './task.ts'

export default function Trainer() {
  const [status, setStatus] = createSignal('Not started yet')

  const session = new EvolutionSession({
    algorithm: HyperNEATAlgorithm,
    environment: createEnvironment(),
    createWorker: () =>
      new Worker(new URL('./train.worker.ts', import.meta.url), {
        type: 'module',
      }),
    onGeneration: ({ number, champion }) => {
      setStatus(`${champion.algorithm} generation ${number}`)
    },
  })

  onMount(async () => {
    const reason = await session.evolve({ generations: 10 })
    setStatus((last) => `${last}, ${reason}`)
  })
  onCleanup(() => session.stop())

  return <p id="majority">{status()}</p>
}
