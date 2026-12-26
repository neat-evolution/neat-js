import type { Phenotype } from '@neat-evolution/core'

import { countCells } from './grid.ts'
import type { SearchOptions } from './SearchOptions.ts'
import { WeightPainter } from './WeightPainter.ts'

// One search after the other uses these arrays. A number in `readIn` or `dividedIn` says which search
// wrote it, so nothing has to be cleared.
let weights = new Float64Array(0)
let readIn = new Int32Array(0)
let dividedIn = new Int32Array(0)
let children = new Int32Array(0)
let search = 0

function startSearch(size: number): void {
  if (weights.length < size) {
    weights = new Float64Array(size)
    readIn = new Int32Array(size)
    dividedIn = new Int32Array(size)
    children = new Int32Array(size)
  }
  // The arrays hold 32-bit numbers. After the largest one, start again.
  if (search === 2 ** 31 - 1) {
    readIn.fill(0)
    dividedIn.fill(0)
    search = 0
  }
  search++
}

let leafSum = 0
let leafCount = 0
let leafSquares = 0

function addLeaves(cell: number): void {
  for (let child = cell * 4 + 1; child <= cell * 4 + 4; child++) {
    if (dividedIn[child] === search) {
      addLeaves(child)
    } else {
      leafSum += weights[child] as number
      leafCount++
    }
  }
}

function addSquares(cell: number, mean: number): void {
  for (let child = cell * 4 + 1; child <= cell * 4 + 4; child++) {
    if (dividedIn[child] === search) {
      addSquares(child, mean)
    } else {
      const difference = mean - (weights[child] as number)
      leafSquares += difference * difference
    }
  }
}

/** How much the weights of the smallest cells inside this one differ. */
function varianceOf(cell: number): number {
  if (dividedIn[cell] !== search) return 0
  leafSum = 0
  leafCount = 0
  leafSquares = 0
  addLeaves(cell)
  addSquares(cell, leafSum / leafCount)
  return leafSquares / leafCount
}

/** Finds the cells of a grid that a point connects to, from what a CPPN paints. */
export class ConnectionSearch {
  /** The middle of each cell. */
  readonly x: Float64Array
  readonly y: Float64Array
  /** The weight of each cell, until the next search of any CPPN. */
  get weights(): Float64Array {
    return weights
  }

  private readonly painter: WeightPainter
  private readonly options: SearchOptions
  private readonly firstDepth: number

  /**
   * Prepares the search with one CPPN.
   * @param {Phenotype} cppn - The CPPN
   * @param {number} output - Which of its outputs is the weight
   * @param {boolean} reverse - The links go from the cells to the point
   * @param {SearchOptions} options - How fine to search and what to keep
   */
  constructor(
    cppn: Phenotype,
    output: number,
    reverse: boolean,
    options: SearchOptions
  ) {
    this.options = options
    // The root is always divided once.
    this.firstDepth = Math.max(2, options.initialSearchDepth)
    const depth = Math.max(this.firstDepth, options.maxSearchDepth)
    this.painter = new WeightPainter(cppn, output, reverse, depth)
    this.x = this.painter.grid.x
    this.y = this.painter.grid.y
  }

  /** The cells that this point connects to. */
  from(x: number, y: number): number[] {
    const { painter, options } = this
    // If all weights are the same, there is nothing to find.
    if (painter.isFlat) return []
    painter.startFrom(x, y)
    if (!this.readCells()) return []

    const { varianceThreshold, bandThreshold, maxDiscoveries, maxOutgoing } =
      options
    const found: number[] = []
    let open = [0]
    while (
      open.length > 0 &&
      (maxDiscoveries === 0 || found.length < maxDiscoveries)
    ) {
      const next: number[] = []
      for (const parent of open) {
        for (let cell = parent * 4 + 1; cell <= parent * 4 + 4; cell++) {
          if (varianceOf(cell) > varianceThreshold) next.push(cell)
          else if (bandThreshold <= 0 || this.isInBand(cell)) found.push(cell)
        }
      }
      open = next
    }
    // When `maxDiscoveries` ended the search, the regions that are still open count as points, since
    // either they or a point inside them would be.
    for (const cell of open) found.push(cell)
    return maxOutgoing > 0 && found.length > maxOutgoing
      ? strongest(found, maxOutgoing)
      : found
  }

  /**
   * Reads the weights of all cells that the search looks at: every cell of the first grids, and finer
   * ones where the weights differ. Returns whether there are any differences.
   */
  private readCells(): boolean {
    const { painter, firstDepth } = this
    const { divisionThreshold, maxSearchDepth } = this.options
    startSearch(this.x.length)

    // First the grids that every search reads.
    const firstCount = countCells(firstDepth)
    painter.paintFirst(firstCount, weights)
    let min = Infinity
    let max = -Infinity
    for (let cell = 0; cell < firstCount; cell++) {
      const weight = weights[cell] as number
      if (weight < min) min = weight
      if (weight > max) max = weight
    }
    readIn.fill(search, 0, firstCount)
    dividedIn.fill(search, 0, countCells(firstDepth - 1))

    // Then finer ones, where the weights differ.
    let parents: number[] = []
    const end = countCells(firstDepth - 1)
    for (let cell = countCells(firstDepth - 2); cell < end; cell++) {
      parents.push(cell)
    }
    for (let depth = firstDepth; depth < maxSearchDepth; depth++) {
      if (min === max) return false
      const divided: number[] = []
      let count = 0
      for (const parent of parents) {
        if (varianceOf(parent) <= divisionThreshold) continue
        for (let cell = parent * 4 + 1; cell <= parent * 4 + 4; cell++) {
          divided.push(cell)
          for (let i = 1; i <= 4; i++) children[count++] = cell * 4 + i
        }
      }
      if (count === 0) break
      painter.paintCells(children, count, weights)
      for (const cell of divided) dividedIn[cell] = search
      for (let i = 0; i < count; i++) {
        const child = children[i] as number
        const weight = weights[child] as number
        readIn[child] = search
        if (weight < min) min = weight
        if (weight > max) max = weight
      }
      parents = divided
    }
    return min !== max
  }

  /** Whether a cell stands out from both neighbors above and below, or left and right. */
  private isInBand(cell: number): boolean {
    const { up, down, left, right, step } = this.painter.grid
    const size = step[cell] as number
    return (
      (this.differs(cell, up[cell] as number, 0, -size) &&
        this.differs(cell, down[cell] as number, 0, size)) ||
      (this.differs(cell, left[cell] as number, -size, 0) &&
        this.differs(cell, right[cell] as number, size, 0))
    )
  }

  /** Whether the weight one step away differs by the threshold or more. */
  private differs(
    cell: number,
    neighbor: number,
    stepX: number,
    stepY: number
  ): boolean {
    let weight: number
    if (neighbor >= 0 && readIn[neighbor] === search) {
      weight = weights[neighbor] as number
    } else {
      weight = this.painter.paintOne(
        (this.x[cell] as number) + stepX,
        (this.y[cell] as number) + stepY
      )
      if (neighbor >= 0) {
        weights[neighbor] = weight
        readIn[neighbor] = search
      }
    }
    return (
      Math.abs((weights[cell] as number) - weight) >= this.options.bandThreshold
    )
  }
}

/** The `count` cells with the largest weights, the strongest first. */
function strongest(cells: number[], count: number): number[] {
  const best: number[] = []
  for (const cell of cells) {
    const size = Math.abs(weights[cell] as number)
    let at = best.length
    if (at === count) {
      if (size <= Math.abs(weights[best[at - 1] as number] as number)) continue
      at--
    }
    while (
      at > 0 &&
      size > Math.abs(weights[best[at - 1] as number] as number)
    ) {
      best[at] = best[at - 1] as number
      at--
    }
    best[at] = cell
  }
  return best
}
