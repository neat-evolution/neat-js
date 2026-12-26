/**
 * The search looks at the square from -1 to 1 on grids that get finer: one cell, then 2 by 2, 4 by 4,
 * and so on. All cells of all grids are in one list, coarse to fine. Cell `i` is divided into the cells
 * `4 * i + 1` to `4 * i + 4`, so a coarse grid is always the start of the list.
 */
export interface Grid {
  /** How many grids there are. */
  depth: number
  /** The middle of each cell. */
  x: Float64Array
  y: Float64Array
  /** How far the next cell of the same size is. */
  step: Float64Array
  /** The next cell of the same size on each side, or -1 at the edge. */
  up: Int32Array
  down: Int32Array
  left: Int32Array
  right: Int32Array
}

/** How many cells the first `depth` grids have together. */
export const countCells = (depth: number): number => (4 ** depth - 1) / 3

export function createGrid(depth: number): Grid {
  const size = countCells(depth)
  const x = new Float64Array(size)
  const y = new Float64Array(size)
  const step = new Float64Array(size)
  step[0] = 2
  for (let i = 1; i < size; i++) {
    const parent = (i - 1) >> 2
    const corner = (i - 1) & 3
    const width = (step[parent] as number) / 4
    step[i] = width * 2
    x[i] = (x[parent] as number) + (corner < 2 ? -width : width)
    y[i] =
      (y[parent] as number) + (corner === 1 || corner === 2 ? width : -width)
  }

  const up = new Int32Array(size).fill(-1)
  const down = new Int32Array(size).fill(-1)
  const left = new Int32Array(size).fill(-1)
  const right = new Int32Array(size).fill(-1)
  for (let d = 1; d <= depth; d++) {
    const side = 2 ** (d - 1)
    const cellAt = new Int32Array(side * side)
    const place = (value: number): number => ((value + 1) * side - 1) / 2
    for (let i = countCells(d - 1); i < countCells(d); i++) {
      cellAt[place(y[i] as number) * side + place(x[i] as number)] = i
    }
    for (let row = 0; row < side; row++) {
      for (let column = 0; column < side; column++) {
        const at = row * side + column
        const cell = cellAt[at] as number
        if (row > 0) up[cell] = cellAt[at - side] as number
        if (row < side - 1) down[cell] = cellAt[at + side] as number
        if (column > 0) left[cell] = cellAt[at - 1] as number
        if (column < side - 1) right[cell] = cellAt[at + 1] as number
      }
    }
  }
  return { depth, x, y, step, up, down, left, right }
}

const grids: Grid[] = []

/** The grids of this depth, made once. */
export function getGrid(depth: number): Grid {
  return (grids[depth] ??= createGrid(depth))
}
