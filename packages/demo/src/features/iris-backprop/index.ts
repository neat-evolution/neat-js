import { createRNG } from '@neat-evolution/utils'
import { Methods } from '../../demo.js'
import {
  type IrisBackpropInheritance,
  irisBackpropDemo,
} from './irisBackpropDemo.js'

interface Args {
  method: Methods | 'all'
  inheritance: IrisBackpropInheritance
  learningRate: number
  epochs: number
  iterations: number
  seconds: number
  seed: string
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    method: Methods.NEAT,
    inheritance: 'lamarckian',
    learningRate: 0.01,
    epochs: 5,
    iterations: 50,
    seconds: 0,
    seed: 'project-05a-iris-backprop',
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--algorithm' && next) {
      if (next === 'all') args.method = 'all'
      else if (Object.values(Methods).includes(next as Methods)) {
        args.method = next as Methods
      } else throw new Error(`Unknown Iris algorithm: ${next}`)
      i++
    } else if (arg === '--inheritance' && next) {
      if (next !== 'baldwinian' && next !== 'lamarckian') {
        throw new Error(`Unknown inheritance mode: ${next}`)
      }
      args.inheritance = next
      i++
    } else if (arg === '--lr' && next) {
      args.learningRate = Number(next)
      i++
    } else if (arg === '--epochs' && next) {
      args.epochs = Number(next)
      i++
    } else if (arg === '--iterations' && next) {
      args.iterations = Number(next)
      i++
    } else if (arg === '--seconds' && next) {
      args.seconds = Number(next)
      i++
    } else if (arg === '--seed' && next) {
      args.seed = next
      i++
    }
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
const methods = args.method === 'all' ? Object.values(Methods) : [args.method]

console.log('Iris backprop integration demo')
console.log(
  `  inheritance=${args.inheritance} epochs=${args.epochs} learningRate=${args.learningRate}`
)

for (const method of methods) {
  const startedAt = performance.now()
  const best = await irisBackpropDemo({
    method,
    inheritance: args.inheritance,
    optimizer: { kind: 'sgd', learningRate: args.learningRate },
    epochs: args.epochs,
    evolution: {
      iterations: args.iterations,
      secondsLimit: args.seconds,
      quiet: true,
    },
    rng: createRNG(`${args.seed}:${method}`),
  })
  console.log(
    `  ${method.padEnd(14)} fitness=${(best?.fitness ?? 0).toFixed(6)} elapsed=${((performance.now() - startedAt) / 1000).toFixed(2)}s`
  )
}
