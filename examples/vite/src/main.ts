import {
  type Champion,
  championExecutor,
  EvolutionSession,
} from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { cases, createEnvironment } from './task.ts'

const STORAGE_KEY = 'xor-run'

const startButton = find<HTMLButtonElement>('#start')
const stopButton = find<HTMLButtonElement>('#stop')
const resetButton = find<HTMLButtonElement>('#reset')
const status = find('#status')
const answers = find('#answers')

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: createEnvironment(),
  createWorker: () =>
    new Worker(new URL('./train.worker.ts', import.meta.url), {
      type: 'module',
    }),
  checkpoint: load(),
  onGeneration: ({ number, best }) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session.checkpoint))
    show(number, best)
  },
})

const saved = session.checkpoint
if (saved != null) {
  show(saved.generation, saved.best)
} else {
  status.textContent = session.ignoredCheckpoint?.message ?? 'Nothing saved yet'
}

startButton.addEventListener('click', async () => {
  startButton.disabled = true
  stopButton.disabled = false
  try {
    await session.evolve() // Without a limit it runs until stop().
  } catch (error) {
    status.textContent = `The run failed: ${String(error)}`
  }
  startButton.disabled = false
  stopButton.disabled = true
})

stopButton.addEventListener('click', () => session.stop())

resetButton.addEventListener('click', async () => {
  await session.stop()
  localStorage.removeItem(STORAGE_KEY)
  location.reload()
})

function show(generation: number, best: Champion): void {
  status.textContent = `Generation ${generation}, best fitness ${best.fitness.toFixed(4)}`
  const network = championExecutor(NEATAlgorithm, best)
  answers.textContent = cases
    .map(({ input }) => {
      const [left, right] = input
      const answer = network.forward(input)[0] ?? 0
      return `${left} xor ${right} = ${answer.toFixed(2)}`
    })
    .join('\n')
}

/** Whatever is stored. The session ignores what it cannot use, and says why. */
function load(): unknown {
  const text = localStorage.getItem(STORAGE_KEY)
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return text
  }
}

function find<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element == null) throw new Error(`The page has no ${selector}`)
  return element
}
