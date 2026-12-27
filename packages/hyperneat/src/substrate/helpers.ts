import { type Point, POINT_SCALE } from '../Point.ts'

export interface GridOptions {
  /** Horizontal bounds in normalized coordinates (defaults to `[-1, 1]`). */
  xRange?: readonly [min: number, max: number]
  /** Vertical bounds in normalized coordinates (defaults to `[-1, 1]`). */
  yRange?: readonly [min: number, max: number]
}

export interface RingOptions {
  /** Circle radius in normalized coordinates (defaults to `1`, or `1 - |y|` when centered inside `[-1, 1]`). */
  radius?: number
  /** Starting angle in radians (defaults to `-Math.PI / 2`, the top of the ring). */
  startAngle?: number
  /** Vertical center offset in normalized coordinates (defaults to `0`). */
  centerY?: number
}

/** Quantizes a normalized coordinate onto the discrete `POINT_SCALE` grid used by HyperNEAT. */
function snap(value: number): number {
  return Math.floor(value * POINT_SCALE) / POINT_SCALE
}

/**
 * Creates a normalized substrate coordinate `[x, y]` in `[-1, 1]` snapped to `POINT_SCALE`.
 * Use for `inputConfig`, `outputConfig`, or `hiddenLayers` entries.
 */
export function point(x: number, y: number): Point {
  return [snap(x), snap(y)]
}

/**
 * Generates a row-major `cols × rows` 2D grid of normalized coordinates in `[-1, 1]`.
 * A single column or row is centered at `0` along that axis.
 */
export function grid(
  cols: number,
  rows: number,
  options: GridOptions = {}
): Point[] {
  if (!Number.isInteger(cols) || cols < 1) {
    throw new Error(`grid cols must be a positive integer, got ${cols}`)
  }
  if (!Number.isInteger(rows) || rows < 1) {
    throw new Error(`grid rows must be a positive integer, got ${rows}`)
  }
  const [xMin, xMax] = options.xRange ?? [-1, 1]
  const [yMin, yMax] = options.yRange ?? [-1, 1]
  const points: Point[] = []
  for (let row = 0; row < rows; row++) {
    const y =
      rows === 1
        ? (yMin + yMax) * 0.5
        : yMin + ((yMax - yMin) * row) / (rows - 1)
    for (let col = 0; col < cols; col++) {
      const x =
        cols === 1
          ? (xMin + xMax) * 0.5
          : xMin + ((xMax - xMin) * col) / (cols - 1)
      points.push(point(x, y))
    }
  }
  return points
}

/**
 * Generates `count` evenly spaced points around a circle in normalized `[-1, 1]` space.
 *
 * When `y` is supplied, the circle is centered at `(0, y)` (useful for placing an input ring at
 * one vertical band and an output ring at another) and defaults to the largest radius fitting in
 * `[-1, 1]` (`1 - |y|`, falling back to `1` if `|y| >= 1`).
 */
export function ring(count: number, y = 0, options: RingOptions = {}): Point[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`ring count must be a positive integer, got ${count}`)
  }
  const centerY = options.centerY ?? y
  const defaultRadius = Math.abs(centerY) < 1 ? 1 - Math.abs(centerY) : 1
  const radius = options.radius ?? defaultRadius
  const startAngle = options.startAngle ?? -Math.PI / 2
  const points: Point[] = []
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (2 * Math.PI * i) / count
    points.push(
      point(radius * Math.cos(angle), centerY + radius * Math.sin(angle))
    )
  }
  return points
}
