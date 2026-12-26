import { isPhenotypeLinkAction, type Phenotype } from '@neat-evolution/core'
import {
  type ActivationFunction,
  toActivationFunction,
} from '@neat-evolution/executor'

import { countCells, type Grid, getGrid } from './grid.ts'

/** Adds `value` times the signal of `from` to `to`, or, with `apply`, activates `to`. */
interface Step {
  from: number
  to: number
  value: number
  apply: ActivationFunction | undefined
  /** The first step that makes a row of a node. */
  first: boolean
}

// What the signal of a node depends on.
const POINT = 1
const CELL = 2
const BOTH = POINT | CELL

/** The input of the CPPN that is the length of the link. Those before it are the two ends. */
const LENGTH = 4

// Rows for the nodes that depend on both ends. Every call writes them anew.
let scratch: Float64Array[] = []

/**
 * Bends what a CPPN gives into a number from -1 to 1. Some of its activation functions have no limit, and
 * then no threshold of the search would mean anything.
 */
export function limitWeight(weight: number): number {
  return Number.isNaN(weight) ? 0 : Math.tanh(weight)
}

/**
 * Reads the weights that a CPPN paints between one point and the cells of a grid, from -1 to 1.
 *
 * Most nodes of a CPPN depend on only one of the two ends. What depends on the cells is the same from
 * every point, so it is calculated once. What depends on the point is one number for all cells. Only
 * the rest is calculated for every pair.
 */
export class WeightPainter {
  readonly grid: Grid
  /** All cells get the same weight. There is nothing to search then, and nothing gets painted. */
  readonly isFlat: boolean

  private readonly weight: number
  private readonly dependsOn: Uint8Array
  private readonly pointInputs: Array<{ node: number; isY: boolean }> = []
  private readonly cellInputs: Array<{ node: number; isY: boolean }> = []
  /** The node that is the length of the link, if the weight depends on it. */
  private readonly lengthNode: number | undefined
  private x = 0
  private y = 0
  private readonly pointSteps: Step[] = []
  private readonly cellSteps: Step[] = []
  private readonly pairSteps: Step[] = []
  /** The steps after `pointSteps` in their order, to paint one weight. */
  private readonly otherSteps: Step[] = []
  /** The signals that depend on the point, and the part of the others that comes before any cell. */
  private readonly values: Float64Array
  private readonly one: Float64Array
  /** The signals that depend on the cell. The first `ready` cells are there. */
  private readonly rows: Array<Float64Array | undefined>
  private ready = 0

  /**
   * Prepares a CPPN for painting.
   * @param {Phenotype} cppn - The CPPN
   * @param {number} output - Which of its outputs is the weight
   * @param {boolean} reverse - The links go from the cells to the point
   * @param {number} depth - How fine the grid of cells is
   */
  constructor(
    cppn: Phenotype,
    output: number,
    reverse: boolean,
    depth: number
  ) {
    const weight = cppn.outputs[output]
    if (weight === undefined) {
      throw new Error(`The CPPN has no output ${output}`)
    }
    this.weight = weight
    this.grid = getGrid(depth)
    this.values = new Float64Array(cppn.length)
    this.one = new Float64Array(cppn.length)
    this.rows = new Array(cppn.length)

    const dependsOn = new Uint8Array(cppn.length)
    let lengthNode: number | undefined
    for (const [node, input] of cppn.inputs.entries()) {
      if (input === LENGTH) {
        dependsOn[node] = BOTH
        lengthNode = node
        continue
      }
      const isY = input % 2 === 1
      if (input < 2 === reverse) {
        dependsOn[node] = CELL
        this.cellInputs.push({ node, isY })
        this.rows[node] = isY ? this.grid.y : this.grid.x
      } else {
        dependsOn[node] = POINT
        this.pointInputs.push({ node, isY })
      }
    }

    // Leave out what only the other outputs need.
    const needed = new Set([weight])
    const actions = cppn.actions.toReversed().filter((action) => {
      if (!isPhenotypeLinkAction(action)) return needed.has(action[1])
      if (!needed.has(action[2])) return false
      needed.add(action[1])
      return true
    })
    actions.reverse()
    for (const action of actions) {
      if (isPhenotypeLinkAction(action)) {
        const [, from, to] = action
        dependsOn[to] = (dependsOn[to] ?? 0) | (dependsOn[from] ?? 0)
      }
    }

    const hasRow = new Uint8Array(cppn.length)
    if (lengthNode !== undefined && needed.has(lengthNode)) {
      this.lengthNode = lengthNode
      hasRow[lengthNode] = 1
    }
    for (const action of actions) {
      const isLink = isPhenotypeLinkAction(action)
      const from = action[1]
      const to = isLink ? action[2] : from
      const step: Step = {
        from,
        to,
        value: isLink ? action[3] : action[2],
        apply: isLink ? undefined : toActivationFunction(action[3]),
        first: false,
      }
      const kind = dependsOn[to] as number
      const comesFromCells = ((dependsOn[from] as number) & CELL) !== 0
      if (kind === BOTH && (comesFromCells || hasRow[to] === 1)) {
        step.first = hasRow[to] === 0
        hasRow[to] = 1
        this.pairSteps.push(step)
        this.otherSteps.push(step)
      } else if (kind === CELL) {
        this.cellSteps.push(step)
        this.otherSteps.push(step)
      } else {
        this.pointSteps.push(step)
      }
    }
    this.dependsOn = dependsOn
    this.isFlat = ((dependsOn[weight] as number) & CELL) === 0
  }

  /** Paint from this point from now on. */
  startFrom(x: number, y: number): void {
    const { values } = this
    values.fill(0)
    this.x = x
    this.y = y
    for (const { node, isY } of this.pointInputs) values[node] = isY ? y : x
    run(this.pointSteps, values)
  }

  /** The weight to a place that need not be on the grid. */
  paintOne(x: number, y: number): number {
    const { one } = this
    one.set(this.values)
    for (const { node, isY } of this.cellInputs) one[node] = isY ? y : x
    if (this.lengthNode !== undefined) {
      one[this.lengthNode] = Math.hypot(x - this.x, y - this.y)
    }
    run(this.otherSteps, one)
    return limitWeight(one[this.weight] as number)
  }

  /** Writes the weights to the first `count` cells of the grid. */
  paintFirst(count: number, weights: Float64Array): void {
    this.prepare(count)
    const row = this.paintPairs(undefined, count)
    for (let i = 0; i < count; i++) weights[i] = limitWeight(row[i] as number)
  }

  /** Writes the weights to the first `count` of these cells. */
  paintCells(cells: Int32Array, count: number, weights: Float64Array): void {
    let last = 0
    for (let i = 0; i < count; i++) last = Math.max(last, cells[i] as number)
    // Whole grids, since other points will need the rest.
    let depth = 1
    while (countCells(depth) <= last) depth++
    this.prepare(countCells(depth))
    const row = this.paintPairs(cells, count)
    const isPair = this.dependsOn[this.weight] === BOTH
    for (let i = 0; i < count; i++) {
      const cell = cells[i] as number
      weights[cell] = limitWeight(row[isPair ? i : cell] as number)
    }
  }

  /** Calculates what depends only on the cells, for the first `count` of them. */
  private prepare(count: number): void {
    const { rows, values, ready } = this
    if (count <= ready) return
    for (const { from, to, value, apply } of this.cellSteps) {
      const row = (rows[to] ??= new Float64Array(this.grid.x.length))
      if (apply !== undefined) {
        for (let i = ready; i < count; i++) {
          row[i] = apply((row[i] as number) + value)
        }
        continue
      }
      const source = rows[from]
      if (source === undefined) {
        const constant = (values[from] as number) * value
        for (let i = ready; i < count; i++)
          row[i] = (row[i] as number) + constant
      } else {
        for (let i = ready; i < count; i++) {
          row[i] = (row[i] as number) + (source[i] as number) * value
        }
      }
    }
    this.ready = count
  }

  /** Calculates what depends on both ends, and returns the row of the weights. */
  private paintPairs(
    cells: Int32Array | undefined,
    count: number
  ): Float64Array {
    const { rows, values, dependsOn } = this
    if (scratch.length < values.length || (scratch[0]?.length ?? 0) < count) {
      scratch = Array.from(values, () => new Float64Array(Math.max(count, 64)))
    }
    if (this.lengthNode !== undefined) {
      const row = scratch[this.lengthNode] as Float64Array
      for (let i = 0; i < count; i++) {
        const cell = cells === undefined ? i : (cells[i] as number)
        row[i] = Math.hypot(
          (this.grid.x[cell] as number) - this.x,
          (this.grid.y[cell] as number) - this.y
        )
      }
    }
    for (const { from, to, value, apply, first } of this.pairSteps) {
      const row = scratch[to] as Float64Array
      if (apply !== undefined) {
        for (let i = 0; i < count; i++) {
          row[i] = apply((row[i] as number) + value)
        }
        continue
      }
      if (first) row.fill(values[to] as number, 0, count)
      const kind = dependsOn[from] as number
      if (kind === BOTH) {
        const source = scratch[from] as Float64Array
        for (let i = 0; i < count; i++) {
          row[i] = (row[i] as number) + (source[i] as number) * value
        }
      } else if (kind === CELL) {
        const source = rows[from] as Float64Array
        if (cells === undefined) {
          for (let i = 0; i < count; i++) {
            row[i] = (row[i] as number) + (source[i] as number) * value
          }
        } else {
          for (let i = 0; i < count; i++) {
            row[i] =
              (row[i] as number) +
              (source[cells[i] as number] as number) * value
          }
        }
      } else {
        const constant = (values[from] as number) * value
        for (let i = 0; i < count; i++) row[i] = (row[i] as number) + constant
      }
    }
    return dependsOn[this.weight] === BOTH
      ? (scratch[this.weight] as Float64Array)
      : (rows[this.weight] as Float64Array)
  }
}

function run(steps: Step[], values: Float64Array): void {
  for (const { from, to, value, apply } of steps) {
    values[to] =
      apply === undefined
        ? (values[to] as number) + (values[from] as number) * value
        : apply((values[to] as number) + value)
  }
}
