import {
  championExecutor,
  PopulationWorker,
} from '@neat-evolution/evolution-session'
import type { StaticExecutor } from '@neat-evolution/executor'

import { type PilotName, pilots } from './pilots.ts'
import { fly, type Position } from './task.ts'

const names = Object.keys(pilots) as PilotName[]
const canvas = find<HTMLCanvasElement>('canvas')
const context = canvas.getContext('2d')

const target: Position = { x: 0, y: 0 }
const positions = new Map<PilotName, Position>()
const networks = new Map<PilotName, StaticExecutor>()

const populations = new PopulationWorker<PilotName>({
  createWorker: () =>
    new Worker(new URL('./population.worker.ts', import.meta.url), {
      type: 'module',
    }),
  onGeneration: (name, { number, champion }) => {
    networks.set(name, championExecutor(pilots[name].algorithm, champion))
    find(`#${name}`).textContent =
      `${name}: generation ${number}, fitness ${champion.fitness.toFixed(3)}`
  },
})

for (const [index, name] of names.entries()) {
  positions.set(name, { x: index - 1, y: 0.8 })
  populations.evolve(name).catch((error: unknown) => {
    find(`#${name}`).textContent = `${name} failed: ${String(error)}`
  })
}

find('#stop').addEventListener('click', () => populations.close())

canvas.addEventListener('pointermove', ({ offsetX, offsetY }) => {
  target.x = (offsetX - 300) / 200
  target.y = (offsetY - 200) / 200
})

function draw(): void {
  context?.clearRect(0, 0, canvas.width, canvas.height)
  drawDot(target, 'black')
  for (const [name, position] of positions) {
    const network = networks.get(name)
    if (network != null) fly(network, position, target)
    drawDot(position, find(`#${name}`).style.color)
  }
  requestAnimationFrame(draw)
}
draw()

function drawDot({ x, y }: Position, color: string): void {
  if (context == null) return
  context.fillStyle = color
  context.fillRect(300 + x * 200 - 5, 200 + y * 200 - 5, 10, 10)
}

function find<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element == null) throw new Error(`The page has no ${selector}`)
  return element
}
