import type {
  AsteroidSize,
  AsteroidsAsteroidEntity,
  AsteroidsDecodedRamScene,
  AsteroidsSceneEntity,
} from './AsteroidsRamScene.js'
import {
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_PLAYFIELD_TOP,
  ASTEROIDS_SCREEN_WIDTH,
} from './AsteroidsRamScene.js'

export type AsteroidsEvidenceSource = 'ram' | 'inferred'

export interface AsteroidsTrackedEntity extends AsteroidsSceneEntity {
  id: number
  vx: number
  vy: number
  source: 'ram'
  authoritative: true
}

export interface AsteroidsShipState extends AsteroidsTrackedEntity {
  heading: number
}

export type AsteroidsShipPhase =
  | 'active'
  | 'exploding'
  | 'reentry-delay'
  | 'waiting-for-safe-reentry'

export type AsteroidsShipReentryReason = 'collision' | 'relocation' | 'unknown'

export interface AsteroidsFireControlState {
  available: boolean
  inputArmed: boolean
  freeSlots: number
  slotLimit: 2
  source: 'ram'
  authoritative: true
}

export interface AsteroidsShipLifecycleState {
  phase: AsteroidsShipPhase
  phaseTimer: number
  reentryReason: AsteroidsShipReentryReason | undefined
  fireControl: AsteroidsFireControlState
  source: 'ram'
  authoritative: true
}

export interface AsteroidsTrackedAsteroid extends AsteroidsTrackedEntity {
  size: AsteroidSize
  sizeScale: number
  parentId?: number
}

export interface AsteroidsPlayerProjectile extends AsteroidsTrackedEntity {
  owner: 'player'
  spawnFrame: number
  firedDecisionIndex: number
}

export interface AsteroidsGameplayState {
  rawReward: number
  lives: number
  decisionIndex: number
  waveId: number
}

export interface AsteroidsWorldCoverage {
  ship: 'authoritative-ram'
  shipLifecycle: 'authoritative-ram'
  fireControl: 'authoritative-ram'
  asteroids: 'authoritative-ram'
  playerProjectiles: 'authoritative-ram'
  saucers: 'absent-in-mode-0-difficulty-0'
  hostileProjectiles: 'absent-in-mode-0-difficulty-0'
}

export interface AsteroidsWorldState {
  emulatorFrame: number
  ship: AsteroidsShipState | undefined
  shipLifecycle: AsteroidsShipLifecycleState
  asteroids: readonly AsteroidsTrackedAsteroid[]
  playerProjectiles: readonly AsteroidsPlayerProjectile[]
  saucers: readonly never[]
  hostileProjectiles: readonly never[]
  gameplay: AsteroidsGameplayState
  coverage: AsteroidsWorldCoverage
}

interface EventBase {
  emulatorFrame: number
  evidence: AsteroidsEvidenceSource
  confidence: number
}

export type AsteroidsEvent =
  | (EventBase & {
      type: 'player_projectile_fired'
      projectileId: number
      slot: number
      firedDecisionIndex: number
    })
  | (EventBase & {
      type: 'player_projectile_expired'
      projectileId: number
      firedDecisionIndex: number
      outcome: 'hit' | 'wasted' | 'unknown'
    })
  | (EventBase & {
      type: 'player_projectile_unresolved'
      projectileId: number
      firedDecisionIndex: number
      reason: 'episode-ended'
    })
  | (EventBase & {
      type: 'target_hit'
      projectileId: number
      firedDecisionIndex: number
      targetId: number
      targetType: 'asteroid'
      targetSize: AsteroidSize
      reward: number
      latencyFrames: number
    })
  | (EventBase & {
      type: 'asteroid_destroyed'
      projectileId: number
      asteroidId: number
      size: AsteroidSize
    })
  | (EventBase & {
      type: 'asteroid_split'
      parentId: number
      childIds: readonly number[]
    })
  | (EventBase & {
      type: 'ship_hit'
      sourceId?: number
      sourceType: 'unknown'
    })
  | (EventBase & {
      type: 'ship_destroyed'
      sourceId?: number
      sourceType: 'unknown'
    })
  | (EventBase & {
      type: 'wave_started'
      waveId: number
    })
  | (EventBase & {
      type: 'reward_unattributed'
      rawReward: number
      unattributedReward: number
      reason: 'no-verified-target-transition'
    })

export interface AsteroidsWorldStep {
  state: AsteroidsWorldState
  events: readonly AsteroidsEvent[]
}

export interface AsteroidsWorldObservation {
  scene: AsteroidsDecodedRamScene
  emulatorFrame: number
  decisionIndex: number
  rawReward: number
  lives: number
}

interface PendingProjectileExpiration {
  projectile: AsteroidsPlayerProjectile
  disappearedFrame: number
}

const COVERAGE: AsteroidsWorldCoverage = {
  ship: 'authoritative-ram',
  shipLifecycle: 'authoritative-ram',
  fireControl: 'authoritative-ram',
  asteroids: 'authoritative-ram',
  playerProjectiles: 'authoritative-ram',
  saucers: 'absent-in-mode-0-difficulty-0',
  hostileProjectiles: 'absent-in-mode-0-difficulty-0',
}
const MAX_TRACK_DELTA_X = 40
const MAX_TRACK_DELTA_Y = 44

/** Frame-resolution identity, velocity, and event tracking over decoded RAM. */
export class AsteroidsWorldModel {
  private nextId = 1
  private waveId = 0
  private previous: AsteroidsWorldState | undefined
  private pendingExpirations: PendingProjectileExpiration[] = []
  private shipReentryReason: AsteroidsShipReentryReason | undefined

  reset(): void {
    this.nextId = 1
    this.waveId = 0
    this.previous = undefined
    this.pendingExpirations = []
    this.shipReentryReason = undefined
  }

  observe(observation: AsteroidsWorldObservation): AsteroidsWorldStep {
    const previous = this.previous
    const frameDelta = Math.max(
      1,
      observation.emulatorFrame -
        (previous?.emulatorFrame ?? observation.emulatorFrame - 1)
    )
    const events: AsteroidsEvent[] = []
    const shipLifecycle = this.decodeShipLifecycle(observation.scene)
    const ship = this.trackShip(observation.scene, frameDelta)
    const asteroidTracking = this.trackAsteroids(
      observation.scene.asteroids,
      frameDelta
    )
    const projectileTracking = this.trackProjectiles(
      observation.scene.playerMissiles,
      observation,
      frameDelta,
      events
    )

    if (
      asteroidTracking.asteroids.length > 0 &&
      (previous == null || previous.asteroids.length === 0)
    ) {
      this.waveId++
      events.push({
        type: 'wave_started',
        emulatorFrame: observation.emulatorFrame,
        waveId: this.waveId,
        evidence: 'ram',
        confidence: 1,
      })
    }

    this.attributeProjectileOutcomes(
      observation,
      asteroidTracking.disappeared,
      asteroidTracking.spawned,
      projectileTracking.disappeared,
      events
    )
    this.emitShipEvents(observation, shipLifecycle, events)

    const state: AsteroidsWorldState = {
      emulatorFrame: observation.emulatorFrame,
      ship,
      shipLifecycle,
      asteroids: asteroidTracking.asteroids,
      playerProjectiles: projectileTracking.projectiles,
      saucers: [],
      hostileProjectiles: [],
      gameplay: {
        rawReward: observation.rawReward,
        lives: observation.lives,
        decisionIndex: observation.decisionIndex,
        waveId: this.waveId,
      },
      coverage: COVERAGE,
    }
    this.previous = state
    return { state, events }
  }

  finish(emulatorFrame: number): readonly AsteroidsEvent[] {
    const events: AsteroidsEvent[] = this.pendingExpirations.map(
      ({ projectile }) => expiredEvent(projectile, emulatorFrame, 'wasted')
    )
    for (const projectile of this.previous?.playerProjectiles ?? []) {
      events.push({
        type: 'player_projectile_unresolved',
        emulatorFrame,
        projectileId: projectile.id,
        firedDecisionIndex: projectile.firedDecisionIndex,
        reason: 'episode-ended',
        evidence: 'ram',
        confidence: 1,
      })
    }
    this.pendingExpirations = []
    return events
  }

  private trackShip(
    scene: AsteroidsDecodedRamScene,
    frameDelta: number
  ): AsteroidsShipState | undefined {
    const entity = scene.player
    if (entity == null) return undefined
    const previous = this.previous?.ship
    const tracked =
      previous == null
        ? createTrackedEntity(this.allocateId(), entity, 0, 0)
        : updateTrackedEntity(previous, entity, frameDelta)
    return { ...tracked, heading: scene.heading }
  }

  private trackAsteroids(
    entities: readonly AsteroidsAsteroidEntity[],
    frameDelta: number
  ): {
    asteroids: AsteroidsTrackedAsteroid[]
    disappeared: AsteroidsTrackedAsteroid[]
    spawned: AsteroidsTrackedAsteroid[]
  } {
    const previous = new Map(
      this.previous?.asteroids.map((asteroid) => [asteroid.slot, asteroid]) ??
        []
    )
    const asteroids: AsteroidsTrackedAsteroid[] = []
    const spawned: AsteroidsTrackedAsteroid[] = []
    for (const entity of entities) {
      const prior = previous.get(entity.slot)
      const continues =
        prior != null &&
        prior.size === entity.size &&
        isPlausibleContinuation(prior, entity)
      const tracked: AsteroidsTrackedAsteroid = continues
        ? {
            ...updateTrackedEntity(prior, entity, frameDelta),
            size: entity.size,
            sizeScale: entity.sizeScale,
            ...(prior.parentId == null ? {} : { parentId: prior.parentId }),
          }
        : {
            ...createTrackedEntity(this.allocateId(), entity, 0, 0),
            size: entity.size,
            sizeScale: entity.sizeScale,
          }
      asteroids.push(tracked)
      if (!continues) spawned.push(tracked)
      if (continues) previous.delete(entity.slot)
    }
    const disappeared = Array.from(previous.values())
    for (const child of spawned) {
      const parent = nearestSplitParent(child, disappeared)
      if (parent != null) child.parentId = parent.id
    }
    return { asteroids, disappeared, spawned }
  }

  private trackProjectiles(
    entities: readonly AsteroidsSceneEntity[],
    observation: AsteroidsWorldObservation,
    frameDelta: number,
    events: AsteroidsEvent[]
  ): {
    projectiles: AsteroidsPlayerProjectile[]
    disappeared: AsteroidsPlayerProjectile[]
  } {
    const previous = new Map(
      this.previous?.playerProjectiles.map((projectile) => [
        projectile.slot,
        projectile,
      ]) ?? []
    )
    const projectiles: AsteroidsPlayerProjectile[] = []
    for (const entity of entities) {
      const prior = previous.get(entity.slot)
      const continues = prior != null && isPlausibleContinuation(prior, entity)
      const projectile: AsteroidsPlayerProjectile = continues
        ? {
            ...updateTrackedEntity(prior, entity, frameDelta),
            owner: 'player',
            spawnFrame: prior.spawnFrame,
            firedDecisionIndex: prior.firedDecisionIndex,
          }
        : {
            ...createTrackedEntity(this.allocateId(), entity, 0, 0),
            owner: 'player',
            spawnFrame: observation.emulatorFrame,
            firedDecisionIndex: observation.decisionIndex,
          }
      projectiles.push(projectile)
      if (continues) {
        previous.delete(entity.slot)
      } else {
        events.push({
          type: 'player_projectile_fired',
          emulatorFrame: observation.emulatorFrame,
          projectileId: projectile.id,
          slot: projectile.slot,
          firedDecisionIndex: projectile.firedDecisionIndex,
          evidence: 'ram',
          confidence: 1,
        })
      }
    }
    return { projectiles, disappeared: Array.from(previous.values()) }
  }

  private attributeProjectileOutcomes(
    observation: AsteroidsWorldObservation,
    disappearedAsteroids: readonly AsteroidsTrackedAsteroid[],
    spawnedAsteroids: readonly AsteroidsTrackedAsteroid[],
    disappearedProjectiles: readonly AsteroidsPlayerProjectile[],
    events: AsteroidsEvent[]
  ): void {
    const candidates = [
      ...this.pendingExpirations.map(({ projectile }) => projectile),
      ...disappearedProjectiles,
    ]
    const matchedProjectileIds = new Set<number>()
    const destroyedAsteroidIds = new Set<number>()
    let unattributedReward = observation.rawReward
    if (observation.rawReward > 0) {
      for (const asteroid of disappearedAsteroids) {
        const targetReward = asteroidReward(asteroid.size)
        if (targetReward > unattributedReward) continue
        const projectile = bestProjectileMatch(candidates, asteroid)
        if (projectile == null || matchedProjectileIds.has(projectile.id)) {
          continue
        }
        matchedProjectileIds.add(projectile.id)
        destroyedAsteroidIds.add(asteroid.id)
        const confidence = collisionConfidence(projectile, asteroid)
        events.push({
          type: 'target_hit',
          emulatorFrame: observation.emulatorFrame,
          projectileId: projectile.id,
          firedDecisionIndex: projectile.firedDecisionIndex,
          targetId: asteroid.id,
          targetType: 'asteroid',
          targetSize: asteroid.size,
          reward: targetReward,
          latencyFrames: Math.max(
            0,
            observation.emulatorFrame - projectile.spawnFrame
          ),
          evidence: 'inferred',
          confidence,
        })
        events.push({
          type: 'asteroid_destroyed',
          emulatorFrame: observation.emulatorFrame,
          projectileId: projectile.id,
          asteroidId: asteroid.id,
          size: asteroid.size,
          evidence: 'inferred',
          confidence,
        })
        events.push(expiredEvent(projectile, observation.emulatorFrame, 'hit'))
        unattributedReward -= targetReward
      }
    }
    if (unattributedReward > 0) {
      for (const projectile of candidates) {
        if (matchedProjectileIds.has(projectile.id)) continue
        matchedProjectileIds.add(projectile.id)
        events.push(
          expiredEvent(projectile, observation.emulatorFrame, 'unknown')
        )
      }
      events.push({
        type: 'reward_unattributed',
        emulatorFrame: observation.emulatorFrame,
        rawReward: observation.rawReward,
        unattributedReward,
        reason: 'no-verified-target-transition',
        evidence: 'inferred',
        confidence: 1,
      })
    }

    for (const asteroidId of destroyedAsteroidIds) {
      const childIds = spawnedAsteroids
        .filter(({ parentId }) => parentId === asteroidId)
        .map(({ id }) => id)
      if (childIds.length > 0) {
        events.push({
          type: 'asteroid_split',
          emulatorFrame: observation.emulatorFrame,
          parentId: asteroidId,
          childIds,
          evidence: 'inferred',
          confidence: 0.8,
        })
      }
    }

    const expiredPending = this.pendingExpirations.filter(
      ({ projectile, disappearedFrame }) =>
        !matchedProjectileIds.has(projectile.id) &&
        observation.emulatorFrame > disappearedFrame
    )
    for (const { projectile } of expiredPending) {
      events.push(expiredEvent(projectile, observation.emulatorFrame, 'wasted'))
    }
    this.pendingExpirations = [
      ...this.pendingExpirations.filter(
        ({ projectile, disappearedFrame }) =>
          !matchedProjectileIds.has(projectile.id) &&
          observation.emulatorFrame <= disappearedFrame
      ),
      ...disappearedProjectiles
        .filter(({ id }) => !matchedProjectileIds.has(id))
        .map((projectile) => ({
          projectile,
          disappearedFrame: observation.emulatorFrame,
        })),
    ]
  }

  private emitShipEvents(
    observation: AsteroidsWorldObservation,
    lifecycle: AsteroidsShipLifecycleState,
    events: AsteroidsEvent[]
  ): void {
    const previous = this.previous
    if (previous == null) return
    if (
      lifecycle.phase === 'exploding' &&
      previous.shipLifecycle.phase !== 'exploding'
    ) {
      events.push({
        type: 'ship_hit',
        emulatorFrame: observation.emulatorFrame,
        sourceType: 'unknown',
        evidence: 'ram',
        confidence: 1,
      })
    }
    if (
      lifecycle.reentryReason === 'collision' &&
      previous.shipLifecycle.phase === 'exploding' &&
      lifecycle.phase === 'reentry-delay'
    ) {
      events.push({
        type: 'ship_destroyed',
        emulatorFrame: observation.emulatorFrame,
        sourceType: 'unknown',
        evidence: 'ram',
        confidence: 1,
      })
    }
  }

  private decodeShipLifecycle(
    scene: AsteroidsDecodedRamScene
  ): AsteroidsShipLifecycleState {
    const previous = this.previous?.shipLifecycle
    let phase: AsteroidsShipPhase
    let reentryReason: AsteroidsShipReentryReason | undefined
    if (scene.player != null) {
      if ((scene.shipPhaseTimer & 0x80) !== 0) {
        phase = 'exploding'
        reentryReason = 'collision'
      } else {
        phase = 'active'
        reentryReason = undefined
      }
    } else {
      if (previous?.phase === 'exploding') {
        this.shipReentryReason = 'collision'
      } else if (this.shipReentryReason == null) {
        this.shipReentryReason =
          previous == null || previous.phase === 'active'
            ? 'relocation'
            : (previous.reentryReason ?? 'unknown')
      }
      phase =
        scene.shipPhaseTimer === 0
          ? 'waiting-for-safe-reentry'
          : 'reentry-delay'
      reentryReason = this.shipReentryReason ?? 'unknown'
    }
    if (phase === 'active') this.shipReentryReason = undefined
    else if (reentryReason != null) this.shipReentryReason = reentryReason

    const freeSlots = Math.max(0, Math.min(2, scene.freePlayerMissileSlots))
    return {
      phase,
      phaseTimer: scene.shipPhaseTimer,
      reentryReason,
      fireControl: {
        available: phase === 'active' && scene.fireInputArmed && freeSlots > 0,
        inputArmed: scene.fireInputArmed,
        freeSlots,
        slotLimit: 2,
        source: 'ram',
        authoritative: true,
      },
      source: 'ram',
      authoritative: true,
    }
  }

  private allocateId(): number {
    const id = this.nextId
    this.nextId++
    return id
  }
}

function createTrackedEntity(
  id: number,
  entity: AsteroidsSceneEntity,
  vx: number,
  vy: number
): AsteroidsTrackedEntity {
  return { ...entity, id, vx, vy, source: 'ram', authoritative: true }
}

function updateTrackedEntity(
  previous: AsteroidsTrackedEntity,
  entity: AsteroidsSceneEntity,
  frameDelta: number
): AsteroidsTrackedEntity {
  return createTrackedEntity(
    previous.id,
    entity,
    wrappedDelta(previous.centerX, entity.centerX, ASTEROIDS_SCREEN_WIDTH) /
      frameDelta,
    wrappedDelta(previous.centerY, entity.centerY, ASTEROIDS_PLAYFIELD_HEIGHT) /
      frameDelta
  )
}

function isPlausibleContinuation(
  previous: AsteroidsTrackedEntity,
  entity: AsteroidsSceneEntity
): boolean {
  return (
    Math.abs(
      wrappedDelta(previous.centerX, entity.centerX, ASTEROIDS_SCREEN_WIDTH)
    ) <= MAX_TRACK_DELTA_X &&
    Math.abs(
      wrappedDelta(previous.centerY, entity.centerY, ASTEROIDS_PLAYFIELD_HEIGHT)
    ) <= MAX_TRACK_DELTA_Y
  )
}

function nearestSplitParent(
  child: AsteroidsTrackedAsteroid,
  candidates: readonly AsteroidsTrackedAsteroid[]
): AsteroidsTrackedAsteroid | undefined {
  let best: AsteroidsTrackedAsteroid | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of candidates) {
    if (candidate.sizeScale <= child.sizeScale) continue
    const distance = toroidalDistance(candidate, child)
    if (distance > 32 || distance >= bestDistance) continue
    best = candidate
    bestDistance = distance
  }
  return best
}

function bestProjectileMatch(
  projectiles: readonly AsteroidsPlayerProjectile[],
  asteroid: AsteroidsTrackedAsteroid
): AsteroidsPlayerProjectile | undefined {
  let best: AsteroidsPlayerProjectile | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const projectile of projectiles) {
    const distance = toroidalDistance(projectile, asteroid)
    const collisionRange = Math.max(asteroid.width, asteroid.height) / 2 + 10
    if (distance > collisionRange || distance >= bestDistance) continue
    best = projectile
    bestDistance = distance
  }
  return best
}

function collisionConfidence(
  projectile: AsteroidsPlayerProjectile,
  asteroid: AsteroidsTrackedAsteroid
): number {
  const distance = toroidalDistance(projectile, asteroid)
  const range = Math.max(asteroid.width, asteroid.height) / 2 + 10
  return Math.max(0.5, Math.min(0.95, 1 - distance / (range * 2)))
}

function toroidalDistance(
  left: AsteroidsTrackedEntity,
  right: AsteroidsTrackedEntity
): number {
  return Math.hypot(
    wrappedDelta(left.centerX, right.centerX, ASTEROIDS_SCREEN_WIDTH),
    wrappedDelta(left.centerY, right.centerY, ASTEROIDS_PLAYFIELD_HEIGHT)
  )
}

function wrappedDelta(from: number, to: number, span: number): number {
  return ((to - from + span / 2 + span) % span) - span / 2
}

function expiredEvent(
  projectile: AsteroidsPlayerProjectile,
  emulatorFrame: number,
  outcome: 'hit' | 'wasted' | 'unknown'
): AsteroidsEvent {
  return {
    type: 'player_projectile_expired',
    emulatorFrame,
    projectileId: projectile.id,
    firedDecisionIndex: projectile.firedDecisionIndex,
    outcome,
    evidence: outcome === 'wasted' ? 'ram' : 'inferred',
    confidence: outcome === 'hit' ? 0.8 : 1,
  }
}

function asteroidReward(size: AsteroidSize): number {
  if (size === 'large') return 20
  if (size === 'medium') return 50
  return 100
}

export function wrapAsteroidsY(y: number): number {
  return (
    ASTEROIDS_PLAYFIELD_TOP +
    ((((y - ASTEROIDS_PLAYFIELD_TOP) % ASTEROIDS_PLAYFIELD_HEIGHT) +
      ASTEROIDS_PLAYFIELD_HEIGHT) %
      ASTEROIDS_PLAYFIELD_HEIGHT)
  )
}
