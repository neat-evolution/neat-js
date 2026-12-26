import type { Environment } from '@neat-evolution/environment'
import type { StaticExecutor } from '@neat-evolution/executor'

export interface Position {
  x: number
  y: number
}

/** How far from the target the pilot should stay. */
export interface Task {
  distance: number
}

const SPEED = 0.03

/** One step of the game. The page and the training both use it. */
export function fly(
  network: StaticExecutor,
  pilot: Position,
  target: Position
): void {
  const [x = 0, y = 0] = network.forward([
    target.x - pilot.x,
    target.y - pilot.y,
  ])
  pilot.x += SPEED * x
  pilot.y += SPEED * y
}

/** Flies from eight sides. The fitness of a perfect pilot is close to 1. */
export function createEnvironment(task: Task): Environment<Task> {
  return {
    description: { inputs: 2, outputs: 2 },
    isAsync: false,
    toFactoryOptions: () => task,
    evaluate: (network) => {
      let error = 0
      for (let side = 0; side < 8; side++) {
        const angle = (side / 8) * 2 * Math.PI
        const pilot = { x: Math.cos(angle), y: Math.sin(angle) }
        for (let step = 0; step < 100; step++) {
          fly(network, pilot, { x: 0, y: 0 })
          const distance = Math.hypot(pilot.x, pilot.y)
          error += Math.min(1, Math.abs(distance - task.distance))
        }
      }
      return 1 - error / 800
    },
  }
}
