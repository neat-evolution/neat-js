import type { Point } from '@neat-evolution/hyperneat'

export const ASTEROIDS_INPUT_ENCODING = 'ram-egocentric-v2'
export const ASTEROIDS_RAM_SIZE = 128
export const ASTEROIDS_SCREEN_WIDTH = 160
export const ASTEROIDS_PLAYFIELD_TOP = 18
export const ASTEROIDS_PLAYFIELD_HEIGHT = 177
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
const INACTIVE_PLAYER_Y = 224
const MAX_PLAUSIBLE_HORIZONTAL_DELTA = 40
const MAX_PLAUSIBLE_VERTICAL_DELTA = 44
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

export interface AsteroidsSceneEntity {
  slot: number
  x: number
  y: number
  width: number
  height: number
  centerX: number
  centerY: number
}

export interface AsteroidsDecodedRamScene {
  player: AsteroidsSceneEntity | undefined
  heading: number
  asteroids: AsteroidsSceneEntity[]
}

/**
 * Stateful ALE RAM adapter for Asteroids.
 *
 * AtariARI identifies the player and asteroid coordinate bytes. OCAtari and
 * deterministic ALE screen traces establish how the packed TIA X coordinate,
 * doubled Y coordinate, presence bits, sizes, and heading map to rendered
 * sprites. This adapter decodes those screen-space values before producing a
 * fixed egocentric scene: ship velocity followed by two nearest asteroids in
 * each of eight angular sectors. Asteroid features are proximity, bearing,
 * and relative velocity.
 *
 * Size determines the sprite center but is not itself emitted as a feature.
 * The committed ALE validation exercises the actual ROM and rendered pixels,
 * rather than constructing synthetic RAM from these same assumptions.
 */
export class AsteroidsRamSceneEncoder {
  private previousScene: AsteroidsDecodedRamScene | undefined
  public activeAsteroidCount = 0

  reset(): void {
    this.previousScene = undefined
    this.activeAsteroidCount = 0
  }

  encode(ram: Uint8Array): Float64Array {
    if (ram.length !== ASTEROIDS_RAM_SIZE) {
      throw new Error(
        `Asteroids scene encoder expected ${ASTEROIDS_RAM_SIZE} RAM bytes, received ${ram.length}`
      )
    }

    const observation = new Float64Array(ASTEROIDS_SCENE_INPUT_COUNT)
    const scene = decodeAsteroidsRamScene(ram)
    const player = scene.player
    this.activeAsteroidCount = scene.asteroids.length
    if (player == null) {
      this.previousScene = scene
      return observation
    }

    const cosine = Math.cos(scene.heading)
    const sine = Math.sin(scene.heading)
    const previous = this.previousScene
    const previousPlayer = previous?.player
    const playerDelta =
      previousPlayer == null
        ? { x: 0, y: 0 }
        : plausibleDelta(
            wrappedDelta(
              previousPlayer.centerX,
              player.centerX,
              ASTEROIDS_SCREEN_WIDTH
            ),
            wrappedDelta(
              previousPlayer.centerY,
              player.centerY,
              ASTEROIDS_PLAYFIELD_HEIGHT
            )
          )
    const playerVelocity = rotateToShipFrame(
      playerDelta.x / (ASTEROIDS_SCREEN_WIDTH / 2),
      playerDelta.y / (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
      cosine,
      sine
    )
    observation[0] = playerVelocity.right
    observation[1] = playerVelocity.forward

    const sectors: SceneObject[][] = Array.from(
      { length: ASTEROIDS_SECTOR_COUNT },
      () => []
    )
    const previousAsteroids = new Map(
      previous?.asteroids.map((asteroid) => [asteroid.slot, asteroid]) ?? []
    )
    for (const asteroid of scene.asteroids) {
      const relativePosition = rotateToShipFrame(
        wrappedDelta(player.centerX, asteroid.centerX, ASTEROIDS_SCREEN_WIDTH) /
          (ASTEROIDS_SCREEN_WIDTH / 2),
        wrappedDelta(
          player.centerY,
          asteroid.centerY,
          ASTEROIDS_PLAYFIELD_HEIGHT
        ) /
          (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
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
      const previousAsteroid = previousAsteroids.get(asteroid.slot)
      const objectDelta =
        previousAsteroid == null
          ? { x: 0, y: 0 }
          : plausibleDelta(
              wrappedDelta(
                previousAsteroid.centerX,
                asteroid.centerX,
                ASTEROIDS_SCREEN_WIDTH
              ),
              wrappedDelta(
                previousAsteroid.centerY,
                asteroid.centerY,
                ASTEROIDS_PLAYFIELD_HEIGHT
              )
            )
      const relativeVelocity = rotateToShipFrame(
        (objectDelta.x - playerDelta.x) / (ASTEROIDS_SCREEN_WIDTH / 2),
        (objectDelta.y - playerDelta.y) / (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
        cosine,
        sine
      )
      sectors[sector]?.push({
        proximity: 1 - distance,
        bearing,
        relativeVelocityRight: clampUnit(relativeVelocity.right),
        relativeVelocityForward: clampUnit(relativeVelocity.forward),
      })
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

    this.previousScene = scene
    return observation
  }
}

export function decodeAsteroidsRamScene(
  ram: Uint8Array
): AsteroidsDecodedRamScene {
  if (ram.length !== ASTEROIDS_RAM_SIZE) {
    throw new Error(
      `Asteroids RAM decoder expected ${ASTEROIDS_RAM_SIZE} bytes, received ${ram.length}`
    )
  }

  const direction = (ram[LIVES_AND_DIRECTION_INDEX] as number) & 0x0f
  const heading = -(direction / 16) * Math.PI * 2
  const playerY = ram[PLAYER_Y_INDEX] as number
  const playerX = decodeTIAHorizontalPosition(ram[PLAYER_X_INDEX] as number)
  const player =
    playerY === INACTIVE_PLAYER_Y
      ? undefined
      : createSceneEntity({
          slot: -1,
          x:
            direction === 4
              ? playerX - 1
              : direction === 12
                ? playerX + 1
                : playerX,
          y: 18 + decodeSignedByte(playerY) * 2,
          width: direction === 0 || direction === 8 ? 5 : 6,
          height: 10,
          centerX: playerX + 2.5,
          centerY: 23 + decodeSignedByte(playerY) * 2,
        })
  const asteroids: AsteroidsSceneEntity[] = []
  for (let slot = 0; slot < ASTEROID_X_INDICES.length; slot++) {
    const xIndex = ASTEROID_X_INDICES[slot]
    const yIndex = ASTEROID_Y_INDICES[slot]
    if (xIndex == null || yIndex == null) continue
    const packedX = ram[xIndex] as number
    const packedY = ram[yIndex] as number
    if (packedX === 0 || (packedY & 0x80) !== 0) continue
    const sizeByte = ram[yIndex + 36] as number
    const dimensions = decodeAsteroidDimensions(sizeByte)
    asteroids.push(
      createSceneEntity({
        slot,
        x: decodeTIAHorizontalPosition(packedX),
        y: 24 + packedY * 2,
        width: dimensions.width,
        height: dimensions.height,
      })
    )
  }
  return { player, heading, asteroids }
}

export function decodeTIAHorizontalPosition(value: number): number {
  const lowNibble = value & 0x0f
  const bankOffset = ((value >> 7) & 1) * 8
  const coarseOffset = (value >> 4) & 7
  if (value === 0) return 64
  if (value === 1) return 4
  if (lowNibble % 2 === 0) {
    return 97 + 15 * (lowNibble / 2 - 1) + bankOffset - coarseOffset
  }
  return 10 + 15 * ((lowNibble - 1) / 2 - 1) + bankOffset - coarseOffset
}

function createSceneEntity(options: {
  slot: number
  x: number
  y: number
  width: number
  height: number
  centerX?: number
  centerY?: number
}): AsteroidsSceneEntity {
  return {
    slot: options.slot,
    x: options.x,
    y: options.y,
    width: options.width,
    height: options.height,
    centerX: wrapCoordinate(
      options.centerX ?? options.x + options.width / 2,
      0,
      ASTEROIDS_SCREEN_WIDTH
    ),
    centerY: wrapCoordinate(
      options.centerY ?? options.y + options.height / 2,
      ASTEROIDS_PLAYFIELD_TOP,
      ASTEROIDS_PLAYFIELD_HEIGHT
    ),
  }
}

function decodeSignedByte(value: number): number {
  return value >= 0x80 ? value - 0x100 : value
}

function decodeAsteroidDimensions(sizeByte: number): {
  width: number
  height: number
} {
  const size = sizeByte & 0x7f
  if (size < 32) return { width: 16, height: 28 }
  if (size < 48) return { width: 8, height: 15 }
  return { width: 4, height: 8 }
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

function wrappedDelta(from: number, to: number, span: number): number {
  return ((to - from + span / 2 + span) % span) - span / 2
}

function plausibleDelta(x: number, y: number): { x: number; y: number } {
  if (
    Math.abs(x) > MAX_PLAUSIBLE_HORIZONTAL_DELTA ||
    Math.abs(y) > MAX_PLAUSIBLE_VERTICAL_DELTA
  ) {
    return { x: 0, y: 0 }
  }
  return { x, y }
}

function wrapCoordinate(value: number, start: number, span: number): number {
  return start + ((((value - start) % span) + span) % span)
}

function rotateToShipFrame(
  x: number,
  y: number,
  cosine: number,
  sine: number
): { right: number; forward: number } {
  return {
    right: normalizeZero(x * cosine + y * sine),
    forward: normalizeZero(x * sine - y * cosine),
  }
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value))
}
