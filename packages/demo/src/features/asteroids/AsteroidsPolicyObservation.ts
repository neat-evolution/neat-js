import {
  ASTEROIDS_ASTEROIDS_PER_SECTOR,
  ASTEROIDS_FEATURES_PER_ASTEROID,
  ASTEROIDS_FEATURES_PER_PLAYER_MISSILE,
  ASTEROIDS_PLAYER_MISSILE_COUNT,
  ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET,
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_SCENE_INPUT_COUNT,
  ASTEROIDS_SCREEN_WIDTH,
  ASTEROIDS_SECTOR_COUNT,
  ASTEROIDS_SHIP_FEATURE_COUNT,
} from './AsteroidsRamScene.js'
import type {
  AsteroidsTrackedEntity,
  AsteroidsWorldState,
} from './AsteroidsWorldModel.js'

interface SceneObject {
  proximity: number
  bearing: number
  relativeVelocityRight: number
  relativeVelocityForward: number
}

interface AsteroidSceneObject extends SceneObject {
  sizeScale: number
}

/** Derive the stable 92-value egocentric policy view from canonical state. */
export class AsteroidsPolicyObservationEncoder {
  encode(state: AsteroidsWorldState): Float64Array {
    const observation = new Float64Array(ASTEROIDS_SCENE_INPUT_COUNT)
    const ship = state.ship
    if (ship == null) return observation

    const cosine = Math.cos(ship.heading)
    const sine = Math.sin(ship.heading)
    const shipVelocity = rotateToShipFrame(
      ship.vx / (ASTEROIDS_SCREEN_WIDTH / 2),
      ship.vy / (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
      cosine,
      sine
    )
    observation[0] = clampUnit(shipVelocity.right)
    observation[1] = clampUnit(shipVelocity.forward)

    const sectors: AsteroidSceneObject[][] = Array.from(
      { length: ASTEROIDS_SECTOR_COUNT },
      () => []
    )
    for (const asteroid of state.asteroids) {
      const relative = relativeObject(ship, asteroid, cosine, sine)
      const sector = Math.min(
        ASTEROIDS_SECTOR_COUNT - 1,
        Math.floor(((relative.bearing + 1) / 2) * ASTEROIDS_SECTOR_COUNT)
      )
      sectors[sector]?.push({ ...relative, sizeScale: asteroid.sizeScale })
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
        observation[offset + 4] = object.sizeScale
      }
    }

    for (const projectile of state.playerProjectiles) {
      if (
        projectile.slot < 0 ||
        projectile.slot >= ASTEROIDS_PLAYER_MISSILE_COUNT
      ) {
        continue
      }
      const relative = relativeObject(ship, projectile, cosine, sine)
      const offset = playerMissileFeatureOffset(projectile.slot)
      observation[offset] = 1
      observation[offset + 1] = relative.proximity
      observation[offset + 2] = relative.bearing
      observation[offset + 3] = relative.relativeVelocityRight
      observation[offset + 4] = relative.relativeVelocityForward
    }
    return observation
  }
}

function relativeObject(
  ship: AsteroidsTrackedEntity,
  object: AsteroidsTrackedEntity,
  cosine: number,
  sine: number
): SceneObject {
  const position = rotateToShipFrame(
    wrappedDelta(ship.centerX, object.centerX, ASTEROIDS_SCREEN_WIDTH) /
      (ASTEROIDS_SCREEN_WIDTH / 2),
    wrappedDelta(ship.centerY, object.centerY, ASTEROIDS_PLAYFIELD_HEIGHT) /
      (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
    cosine,
    sine
  )
  const velocity = rotateToShipFrame(
    (object.vx - ship.vx) / (ASTEROIDS_SCREEN_WIDTH / 2),
    (object.vy - ship.vy) / (ASTEROIDS_PLAYFIELD_HEIGHT / 2),
    cosine,
    sine
  )
  return {
    proximity:
      1 -
      Math.min(1, Math.hypot(position.right, position.forward) / Math.SQRT2),
    bearing: Math.atan2(position.right, position.forward) / Math.PI,
    relativeVelocityRight: clampUnit(velocity.right),
    relativeVelocityForward: clampUnit(velocity.forward),
  }
}

function objectFeatureOffset(sector: number, rank: number): number {
  return (
    ASTEROIDS_SHIP_FEATURE_COUNT +
    (sector * ASTEROIDS_ASTEROIDS_PER_SECTOR + rank) *
      ASTEROIDS_FEATURES_PER_ASTEROID
  )
}

function playerMissileFeatureOffset(slot: number): number {
  return (
    ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET +
    slot * ASTEROIDS_FEATURES_PER_PLAYER_MISSILE
  )
}

function wrappedDelta(from: number, to: number, span: number): number {
  return ((to - from + span / 2 + span) % span) - span / 2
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
