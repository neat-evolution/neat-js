import { EvolutionSession } from '@neat-evolution/evolution-session'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { createSignal, onSettled } from 'solid-js'

import { createEnvironment } from './task.ts'

export default function Trainer() {
  const [status, setStatus] = createSignal('Not started yet')

  const session = new EvolutionSession({
    algorithm: HyperNEATAlgorithm,
    environment: createEnvironment(),
    // HyperNEAT starts with a softmax, which needs two or more outputs.
    genomeOptions: { outputActivation: 'Sigmoid' },
    createWorker: () =>
      new Worker(new URL('./train.worker.ts', import.meta.url), {
        type: 'module',
      }),
    onGeneration: ({ number, champion }) => {
      setStatus(`${champion.algorithm} generation ${number}`)
    },
  })

  onSettled(() => {
    void session.evolve({ generations: 10 }).then((reason) => {
      setStatus((last) => `${last}, ${reason}`)
    })
    return () => session.stop()
  })

  return <p id="majority">{status()}</p>
}
