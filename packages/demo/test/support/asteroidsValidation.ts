import { createHash } from 'node:crypto'
import { expect } from 'vitest'
import {
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_PLAYFIELD_TOP,
  ASTEROIDS_SCREEN_WIDTH,
} from '../../src/features/asteroids/AsteroidsRamScene.js'

export interface ScreenPixel {
  x: number
  y: number
}

export interface ScreenComponent {
  centerX: number
  centerY: number
}

export const PLAYER_SPRITE_COLOR = [240, 128, 128] as const
export const PLAYER_MISSILE_SPRITE_COLOR = [117, 181, 239] as const
export const ASTEROID_SPRITE_COLORS = [
  [180, 122, 48],
  [104, 72, 198],
  [136, 146, 62],
  [187, 187, 53],
  [214, 214, 214],
  [184, 70, 162],
] as const

export function loadAsteroidsROMQuietly(ale: {
  loadROM(path: string): void
  setDifficulty(difficulty: number): void
  setMode(mode: number): void
}): void {
  const log = console.log
  const error = console.error
  console.log = () => {}
  console.error = () => {}
  try {
    ale.loadROM('/roms/asteroids.bin')
  } finally {
    console.log = log
    console.error = error
  }
  ale.setMode(0)
  ale.setDifficulty(0)
}

export function findColorPixels(
  rgb: Uint8ClampedArray,
  color: readonly [number, number, number]
): ScreenPixel[] {
  const pixels: ScreenPixel[] = []
  for (let pixel = 0; pixel < rgb.length / 3; pixel++) {
    const offset = pixel * 3
    if (
      rgb[offset] !== color[0] ||
      rgb[offset + 1] !== color[1] ||
      rgb[offset + 2] !== color[2]
    ) {
      continue
    }
    const y = Math.floor(pixel / ASTEROIDS_SCREEN_WIDTH)
    if (y < ASTEROIDS_PLAYFIELD_TOP) continue
    pixels.push({ x: pixel % ASTEROIDS_SCREEN_WIDTH, y })
  }
  return pixels
}

export function findColorComponents(
  rgb: Uint8ClampedArray,
  colors: ReadonlyArray<readonly [number, number, number]>
): ScreenComponent[] {
  const foreground = new Uint8Array(
    ASTEROIDS_SCREEN_WIDTH *
      (ASTEROIDS_PLAYFIELD_HEIGHT + ASTEROIDS_PLAYFIELD_TOP)
  )
  for (const color of colors) {
    for (const pixel of findColorPixels(rgb, color)) {
      foreground[pixel.y * ASTEROIDS_SCREEN_WIDTH + pixel.x] = 1
    }
  }

  const components: ScreenComponent[] = []
  for (let start = 0; start < foreground.length; start++) {
    if (foreground[start] !== 1) continue
    const queue = [start]
    foreground[start] = 2
    let cursor = 0
    let minX = ASTEROIDS_SCREEN_WIDTH
    let minY = foreground.length / ASTEROIDS_SCREEN_WIDTH
    let maxX = 0
    let maxY = 0
    let pixelCount = 0
    while (cursor < queue.length) {
      const pixel = queue[cursor]
      cursor++
      if (pixel == null) continue
      const x = pixel % ASTEROIDS_SCREEN_WIDTH
      const y = Math.floor(pixel / ASTEROIDS_SCREEN_WIDTH)
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
      pixelCount++
      for (const neighbor of [
        pixel - 1,
        pixel + 1,
        pixel - ASTEROIDS_SCREEN_WIDTH,
        pixel + ASTEROIDS_SCREEN_WIDTH,
      ]) {
        if (neighbor < 0 || neighbor >= foreground.length) continue
        if (Math.abs((neighbor % ASTEROIDS_SCREEN_WIDTH) - x) > 1) continue
        if (foreground[neighbor] !== 1) continue
        foreground[neighbor] = 2
        queue.push(neighbor)
      }
    }
    if (pixelCount < 4) continue
    components.push({
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    })
  }
  return components
}

export function expectEntitiesToMatchSprites(
  entities: ReadonlyArray<{ centerX: number; centerY: number }>,
  sprites: ReadonlyArray<ScreenComponent>
): void {
  const unmatched = [...sprites]
  for (const entity of entities) {
    unmatched.sort(
      (left, right) =>
        screenDistance(entity, left) - screenDistance(entity, right)
    )
    const sprite = unmatched.shift()
    if (sprite == null) throw new Error('Expected a matching rendered sprite')
    expect(screenDistance(entity, sprite)).toBeLessThanOrEqual(1)
  }
  expect(unmatched).toHaveLength(0)
}

export function screenDistance(
  left: { centerX: number; centerY: number },
  right: { centerX: number; centerY: number }
): number {
  return Math.hypot(left.centerX - right.centerX, left.centerY - right.centerY)
}

export function wrappedScreenDelta(
  from: number,
  to: number,
  span: number
): number {
  return ((to - from + span / 2 + span) % span) - span / 2
}

export function screenSHA256(rgb: Uint8ClampedArray): string {
  return createHash('sha256').update(rgb).digest('hex')
}

export function roundObservation(observation: Float64Array): number[] {
  return Array.from(observation, (value) => Number(value.toFixed(12)))
}
