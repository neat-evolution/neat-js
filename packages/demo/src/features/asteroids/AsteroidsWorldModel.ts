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
  /** Raw cartridge lifetime-and-direction byte for this slot. */
  lifetime: number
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
      projectileSlot: number
      firedDecisionIndex: number
      targetId: number
      targetSlot: number
      targetType: 'asteroid'
      targetSize: AsteroidSize
      reward: number
      latencyFrames: number
    })
  | (EventBase & {
      type: 'asteroid_destroyed'
      projectileId: number
      projectileSlot: number
      asteroidId: number
      asteroidSlot: number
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
      sourceType: 'asteroid' | 'unknown'
    })
  | (EventBase & {
      type: 'ship_destroyed'
      sourceId?: number
      sourceType: 'asteroid' | 'unknown'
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

interface ProjectileTermination {
  projectile: AsteroidsPlayerProjectile
  reason: 'lifetime' | 'early' | 'slot-replaced'
}

interface PendingOutcome {
  reward: number
  terminations: ProjectileTermination[]
}

interface ShipCollisionSource {
  id: number
  evidence: AsteroidsEvidenceSource
  confidence: number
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
  private pendingOutcome: PendingOutcome | undefined
  private shipReentryReason: AsteroidsShipReentryReason | undefined
  private shipCollisionSource: ShipCollisionSource | undefined

  reset(): void {
    this.nextId = 1
    this.waveId = 0
    this.previous = undefined
    this.pendingOutcome = undefined
    this.shipReentryReason = undefined
    this.shipCollisionSource = undefined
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
      projectileTracking.terminated,
      events
    )
    this.emitShipEvents(
      observation,
      shipLifecycle,
      asteroidTracking.disappeared,
      events
    )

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
    const events: AsteroidsEvent[] = []
    const pending = this.pendingOutcome
    if (pending != null) {
      events.push(
        unattributedRewardEvent(emulatorFrame, pending.reward, pending.reward)
      )
      for (const termination of pending.terminations) {
        events.push(
          expiredEvent(
            termination.projectile,
            emulatorFrame,
            termination.reason === 'lifetime' ? 'wasted' : 'unknown'
          )
        )
      }
      this.pendingOutcome = undefined
    }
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
    terminated: ProjectileTermination[]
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
            lifetime:
              observation.scene.playerMissileLifetimes[entity.slot] ?? 0,
          }
        : {
            ...createTrackedEntity(this.allocateId(), entity, 0, 0),
            owner: 'player',
            spawnFrame: observation.emulatorFrame,
            firedDecisionIndex: observation.decisionIndex,
            lifetime:
              observation.scene.playerMissileLifetimes[entity.slot] ?? 0,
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
    const terminated = Array.from(previous.values()).map((projectile) => ({
      projectile,
      reason: projectileTerminationReason(
        projectile,
        observation.scene.playerMissileLifetimes[projectile.slot] ?? 0
      ),
    }))
    return { projectiles, terminated }
  }

  private attributeProjectileOutcomes(
    observation: AsteroidsWorldObservation,
    disappearedAsteroids: readonly AsteroidsTrackedAsteroid[],
    spawnedAsteroids: readonly AsteroidsTrackedAsteroid[],
    terminatedProjectiles: readonly ProjectileTermination[],
    events: AsteroidsEvent[]
  ): void {
    const pending = this.pendingOutcome
    this.pendingOutcome = undefined
    const candidates = [
      ...(pending?.terminations ?? []),
      ...terminatedProjectiles,
    ]
    const matchedProjectileIds = new Set<number>()
    const destroyedAsteroidIds = new Set<number>()
    const rawReward = (pending?.reward ?? 0) + observation.rawReward
    let unattributedReward = rawReward
    if (rawReward > 0) {
      for (
        let asteroidIndex = 0;
        asteroidIndex < disappearedAsteroids.length;
        asteroidIndex++
      ) {
        const asteroid = disappearedAsteroids[asteroidIndex]
        if (asteroid == null) continue
        const targetReward = asteroidReward(asteroid.size)
        if (targetReward > unattributedReward) continue
        const remainingTargets = disappearedAsteroids
          .slice(asteroidIndex)
          .filter(
            (candidate) => asteroidReward(candidate.size) <= unattributedReward
          )
        const exactRewardTargets = remainingTargets.filter(
          (candidate) => asteroidReward(candidate.size) === unattributedReward
        )
        const rewardCompatibleTargets =
          exactRewardTargets.length > 0 ? exactRewardTargets : remainingTargets
        if (!rewardCompatibleTargets.includes(asteroid)) continue
        const unmatchedCandidates = candidates.filter(
          ({ projectile }) => !matchedProjectileIds.has(projectile.id)
        )
        const termination = bestProjectileMatch(unmatchedCandidates, asteroid)
        if (termination == null) {
          continue
        }
        const { projectile } = termination
        matchedProjectileIds.add(projectile.id)
        destroyedAsteroidIds.add(asteroid.id)
        const confidence =
          termination.reason === 'early' &&
          unmatchedCandidates.filter(({ reason }) => reason === 'early')
            .length === 1 &&
          rewardCompatibleTargets.length === 1
            ? 1
            : 0.8
        const evidence = confidence === 1 ? 'ram' : 'inferred'
        events.push({
          type: 'target_hit',
          emulatorFrame: observation.emulatorFrame,
          projectileId: projectile.id,
          projectileSlot: projectile.slot,
          firedDecisionIndex: projectile.firedDecisionIndex,
          targetId: asteroid.id,
          targetSlot: asteroid.slot,
          targetType: 'asteroid',
          targetSize: asteroid.size,
          reward: targetReward,
          latencyFrames: Math.max(
            0,
            observation.emulatorFrame - projectile.spawnFrame
          ),
          evidence,
          confidence,
        })
        events.push({
          type: 'asteroid_destroyed',
          emulatorFrame: observation.emulatorFrame,
          projectileId: projectile.id,
          projectileSlot: projectile.slot,
          asteroidId: asteroid.id,
          asteroidSlot: asteroid.slot,
          size: asteroid.size,
          evidence,
          confidence,
        })
        events.push(
          expiredEvent(
            projectile,
            observation.emulatorFrame,
            'hit',
            evidence,
            confidence
          )
        )
        unattributedReward -= targetReward
      }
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

    const unmatchedTerminations = candidates.filter(
      ({ projectile }) => !matchedProjectileIds.has(projectile.id)
    )
    if (unattributedReward > 0 && pending == null) {
      this.pendingOutcome = {
        reward: unattributedReward,
        terminations: unmatchedTerminations,
      }
      return
    }
    if (unattributedReward > 0) {
      events.push(
        unattributedRewardEvent(
          observation.emulatorFrame,
          rawReward,
          unattributedReward
        )
      )
    }
    for (const termination of unmatchedTerminations) {
      events.push(
        expiredEvent(
          termination.projectile,
          observation.emulatorFrame,
          termination.reason === 'lifetime' ? 'wasted' : 'unknown'
        )
      )
    }
  }

  private emitShipEvents(
    observation: AsteroidsWorldObservation,
    lifecycle: AsteroidsShipLifecycleState,
    disappearedAsteroids: readonly AsteroidsTrackedAsteroid[],
    events: AsteroidsEvent[]
  ): void {
    const previous = this.previous
    if (previous == null) return
    if (
      lifecycle.phase === 'exploding' &&
      previous.shipLifecycle.phase !== 'exploding'
    ) {
      this.shipCollisionSource = selectShipCollisionSource(disappearedAsteroids)
      const source = this.shipCollisionSource
      events.push({
        type: 'ship_hit',
        emulatorFrame: observation.emulatorFrame,
        ...(source == null ? {} : { sourceId: source.id }),
        sourceType: source == null ? 'unknown' : 'asteroid',
        evidence: source?.evidence ?? 'ram',
        confidence: source?.confidence ?? 1,
      })
    }
    if (
      lifecycle.reentryReason === 'collision' &&
      previous.shipLifecycle.phase === 'exploding' &&
      lifecycle.phase === 'reentry-delay'
    ) {
      const source = this.shipCollisionSource
      events.push({
        type: 'ship_destroyed',
        emulatorFrame: observation.emulatorFrame,
        ...(source == null ? {} : { sourceId: source.id }),
        sourceType: source == null ? 'unknown' : 'asteroid',
        evidence: source?.evidence ?? 'ram',
        confidence: source?.confidence ?? 1,
      })
    }
    if (lifecycle.phase === 'active') this.shipCollisionSource = undefined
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

function selectShipCollisionSource(
  disappearedAsteroids: readonly AsteroidsTrackedAsteroid[]
): ShipCollisionSource | undefined {
  if (disappearedAsteroids.length !== 1) return undefined
  const source = disappearedAsteroids[0]
  if (source == null) return undefined
  return { id: source.id, evidence: 'ram', confidence: 1 }
}

function bestProjectileMatch(
  terminations: readonly ProjectileTermination[],
  asteroid: AsteroidsTrackedAsteroid
): ProjectileTermination | undefined {
  let best: ProjectileTermination | undefined
  let bestReasonRank = Number.POSITIVE_INFINITY
  let bestDistance = Number.POSITIVE_INFINITY
  for (const termination of terminations) {
    const { projectile } = termination
    const distance = toroidalDistance(projectile, asteroid)
    const collisionRange = Math.max(asteroid.width, asteroid.height) / 2 + 10
    if (termination.reason !== 'early' && distance > collisionRange) continue
    const reasonRank = termination.reason === 'early' ? 0 : 1
    if (
      reasonRank > bestReasonRank ||
      (reasonRank === bestReasonRank && distance >= bestDistance)
    ) {
      continue
    }
    best = termination
    bestReasonRank = reasonRank
    bestDistance = distance
  }
  return best
}

function projectileTerminationReason(
  projectile: AsteroidsPlayerProjectile,
  currentLifetime: number
): ProjectileTermination['reason'] {
  if (currentLifetime !== 0) return 'slot-replaced'
  return (projectile.lifetime & 0xf0) === 0x10 ? 'lifetime' : 'early'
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
  outcome: 'hit' | 'wasted' | 'unknown',
  evidence: AsteroidsEvidenceSource = outcome === 'wasted' ? 'ram' : 'inferred',
  confidence = outcome === 'hit' ? 0.8 : 1
): AsteroidsEvent {
  return {
    type: 'player_projectile_expired',
    emulatorFrame,
    projectileId: projectile.id,
    firedDecisionIndex: projectile.firedDecisionIndex,
    outcome,
    evidence,
    confidence,
  }
}

function unattributedRewardEvent(
  emulatorFrame: number,
  rawReward: number,
  unattributedReward: number
): AsteroidsEvent {
  return {
    type: 'reward_unattributed',
    emulatorFrame,
    rawReward,
    unattributedReward,
    reason: 'no-verified-target-transition',
    evidence: 'inferred',
    confidence: 1,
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
