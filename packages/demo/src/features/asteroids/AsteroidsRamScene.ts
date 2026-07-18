import type { Point } from '@neat-evolution/hyperneat'

export const ASTEROIDS_INPUT_ENCODING = 'ram-egocentric-v1'
export const ASTEROIDS_RAM_SIZE = 128
export const ASTEROIDS_SECTOR_COUNT = 8
export const ASTEROIDS_ASTEROIDS_PER_SECTOR = 2
export const ASTEROIDS_SHIP_FEATURE_COUNT = 2
export const ASTEROIDS_FEATURES_PER_ASTEROID = 4
export const ASTEROIDS_SCENE_INPUT_COUNT =
  ASTEROIDS_SHIP_FEATURE_COUNT +
  ASTEROIDS_SECTOR_COUNT *
    ASTEROIDS_ASTEROIDS_PER_SECTOR *
    ASTEROIDS_FEATURES_PER_ASTEROID

const SUBSTRATE_RESOLUTION = 1_048_576
const PLAYER_X_INDEX = 73
const PLAYER_Y_INDEX = 74
const LIVES_AND_DIRECTION_INDEX = 60
const INACTIVE_OBJECT_Y = 224
const HALF_BYTE_RANGE = 128
const MAX_PLAUSIBLE_FRAME_DELTA = 64
const ASTEROID_Y_INDICES = [
  3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19,
] as const
const ASTEROID_X_INDICES = [
  21, 22, 23, 24, 25, 26, 27, 30, 31, 32, 33, 34, 35, 36, 37,
] as const

interface SceneObject {
  proximity: number
  bearing: number
  relativeVelocityRight: number
  relativeVelocityForward: number
}

/**
 * Stateful ALE RAM adapter for Asteroids.
 *
 * AtariARI identifies the player and asteroid coordinate bytes. This adapter
 * turns those absolute byte-space coordinates into a fixed egocentric scene:
 * ship velocity followed by two nearest asteroids in each of eight angular
 * sectors. Asteroid features are proximity, bearing, and relative velocity.
 *
 * ALE traces consistently use Y=224 for empty annotated object slots, so v1
 * treats that value as inactive. Size is deliberately omitted: no published
 * RAM annotation used here establishes a reliable size field, and inventing
 * one would make the experiment harder to interpret.
 */
export class AsteroidsRamSceneEncoder {
  private previousRam: Uint8Array | undefined
  public activeAsteroidCount = 0

  reset(): void {
    this.previousRam = undefined
    this.activeAsteroidCount = 0
  }

  encode(ram: Uint8Array): Float64Array {
    if (ram.length !== ASTEROIDS_RAM_SIZE) {
      throw new Error(
        `Asteroids scene encoder expected ${ASTEROIDS_RAM_SIZE} RAM bytes, received ${ram.length}`
      )
    }

    const observation = new Float64Array(ASTEROIDS_SCENE_INPUT_COUNT)
    const direction = (ram[LIVES_AND_DIRECTION_INDEX] as number) & 0x0f
    const angle = (direction / 16) * Math.PI * 2
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    const playerX = ram[PLAYER_X_INDEX] as number
    const playerY = ram[PLAYER_Y_INDEX] as number
    const previous = this.previousRam
    const playerDelta =
      previous == null
        ? { x: 0, y: 0 }
        : plausibleDelta(
            wrappedDelta(previous[PLAYER_X_INDEX] as number, playerX),
            wrappedDelta(previous[PLAYER_Y_INDEX] as number, playerY)
          )
    const playerVelocity = rotateToShipFrame(
      playerDelta.x / HALF_BYTE_RANGE,
      playerDelta.y / HALF_BYTE_RANGE,
      cosine,
      sine
    )
    observation[0] = playerVelocity.right
    observation[1] = playerVelocity.forward

    const sectors: SceneObject[][] = Array.from(
      { length: ASTEROIDS_SECTOR_COUNT },
      () => []
    )
    this.activeAsteroidCount = 0
    for (
      let objectIndex = 0;
      objectIndex < ASTEROID_X_INDICES.length;
      objectIndex++
    ) {
      const xIndex = ASTEROID_X_INDICES[objectIndex]
      const yIndex = ASTEROID_Y_INDICES[objectIndex]
      if (xIndex == null || yIndex == null) continue
      const objectY = ram[yIndex] as number
      if (objectY === INACTIVE_OBJECT_Y) continue

      const objectX = ram[xIndex] as number
      const relativePosition = rotateToShipFrame(
        wrappedDelta(playerX, objectX) / HALF_BYTE_RANGE,
        wrappedDelta(playerY, objectY) / HALF_BYTE_RANGE,
        cosine,
        sine
      )
      const distance = Math.min(
        1,
        Math.hypot(relativePosition.right, relativePosition.forward) /
          Math.SQRT2
      )
      const bearing =
        Math.atan2(relativePosition.right, relativePosition.forward) / Math.PI
      const sector = Math.min(
        ASTEROIDS_SECTOR_COUNT - 1,
        Math.floor(((bearing + 1) / 2) * ASTEROIDS_SECTOR_COUNT)
      )
      const previousObjectActive =
        previous != null && previous[yIndex] !== INACTIVE_OBJECT_Y
      const objectDelta = previousObjectActive
        ? plausibleDelta(
            wrappedDelta(previous[xIndex] as number, objectX),
            wrappedDelta(previous[yIndex] as number, objectY)
          )
        : { x: 0, y: 0 }
      const relativeVelocity = rotateToShipFrame(
        (objectDelta.x - playerDelta.x) / HALF_BYTE_RANGE,
        (objectDelta.y - playerDelta.y) / HALF_BYTE_RANGE,
        cosine,
        sine
      )
      sectors[sector]?.push({
        proximity: 1 - distance,
        bearing,
        relativeVelocityRight: clampUnit(relativeVelocity.right),
        relativeVelocityForward: clampUnit(relativeVelocity.forward),
      })
      this.activeAsteroidCount++
    }

    for (let sector = 0; sector < sectors.length; sector++) {
      const objects = sectors[sector]
      if (objects == null) continue
      objects.sort((left, right) => right.proximity - left.proximity)
      for (
        let rank = 0;
        rank < Math.min(objects.length, ASTEROIDS_ASTEROIDS_PER_SECTOR);
        rank++
      ) {
        const object = objects[rank]
        if (object == null) continue
        const offset = objectFeatureOffset(sector, rank)
        observation[offset] = object.proximity
        observation[offset + 1] = object.bearing
        observation[offset + 2] = object.relativeVelocityRight
        observation[offset + 3] = object.relativeVelocityForward
      }
    }

    this.previousRam = Uint8Array.from(ram)
    return observation
  }
}

/** Geometry for every indirect algorithm, not a special screen-only path. */
export function createAsteroidsSceneInputPoints(): Point[] {
  const points: Point[] = [
    [-Math.round(SUBSTRATE_RESOLUTION / 8), 0],
    [Math.round(SUBSTRATE_RESOLUTION / 8), 0],
  ]
  for (let sector = 0; sector < ASTEROIDS_SECTOR_COUNT; sector++) {
    const angle =
      ((sector + 0.5) / ASTEROIDS_SECTOR_COUNT) * Math.PI * 2 - Math.PI
    for (let rank = 0; rank < ASTEROIDS_ASTEROIDS_PER_SECTOR; rank++) {
      for (
        let feature = 0;
        feature < ASTEROIDS_FEATURES_PER_ASTEROID;
        feature++
      ) {
        const radius = 0.42 + rank * 0.3 + feature * 0.055
        points.push([
          Math.round(Math.sin(angle) * radius * SUBSTRATE_RESOLUTION),
          Math.round(Math.cos(angle) * radius * SUBSTRATE_RESOLUTION),
        ])
      }
    }
  }
  return points
}

function objectFeatureOffset(sector: number, rank: number): number {
  return (
    ASTEROIDS_SHIP_FEATURE_COUNT +
    (sector * ASTEROIDS_ASTEROIDS_PER_SECTOR + rank) *
      ASTEROIDS_FEATURES_PER_ASTEROID
  )
}

function wrappedDelta(from: number, to: number): number {
  return ((to - from + HALF_BYTE_RANGE + 256) % 256) - HALF_BYTE_RANGE
}

function plausibleDelta(x: number, y: number): { x: number; y: number } {
  if (
    Math.abs(x) > MAX_PLAUSIBLE_FRAME_DELTA ||
    Math.abs(y) > MAX_PLAUSIBLE_FRAME_DELTA
  ) {
    return { x: 0, y: 0 }
  }
  return { x, y }
}

function rotateToShipFrame(
  x: number,
  y: number,
  cosine: number,
  sine: number
): { right: number; forward: number } {
  return {
    right: x * cosine + y * sine,
    forward: x * sine - y * cosine,
  }
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value))
}
