import {
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_SCREEN_WIDTH,
} from './AsteroidsRamScene.js'
import type {
  AsteroidsTrackedEntity,
  AsteroidsWorldState,
} from './AsteroidsWorldModel.js'

export const ASTEROIDS_DECISION_CONTEXT_VERSION = 1 as const

export type AsteroidsDecisionCategory =
  | 'engagement'
  | 'projectile-resolution'
  | 'avoidance'
  | 'transition'
  | 'navigation'
  | 'quiet'
  | 'unknown'

export const ASTEROIDS_DECISION_CATEGORIES: readonly AsteroidsDecisionCategory[] =
  [
    'engagement',
    'projectile-resolution',
    'avoidance',
    'transition',
    'navigation',
    'quiet',
    'unknown',
  ]

/** Generic PPO stratum resolver: malformed metadata is conservatively unknown. */
export function asteroidsDecisionContextStratum(info: unknown): string {
  if (info == null || typeof info !== 'object') return 'unknown'
  const candidate = info as { decisionContext?: { category?: unknown } }
  const category = candidate.decisionContext?.category
  return ASTEROIDS_DECISION_CATEGORIES.some((value) => value === category)
    ? (category as AsteroidsDecisionCategory)
    : 'unknown'
}

export type AsteroidsDecisionContextReason =
  | 'coverage-unavailable'
  | 'observation-invalid'
  | 'history-start'
  | 'ship-phase-changed'
  | 'asteroid-count-changed'
  | 'projectile-count-changed'
  | 'observation-jump'
  | 'high-collision-risk'
  | 'low-collision-risk'
  | 'target-in-shot-cone'
  | 'target-reachable-before-expiry'
  | 'projectile-active'
  | 'projectile-has-plausible-target'
  | 'meaningful-relative-motion'
  | 'low-observation-delta'
  | 'sustained-quiet'

export interface AsteroidsDecisionContextSignals {
  targetInShotCone: boolean
  targetReachableBeforeProjectileExpiry: boolean
  projectileSlotsOccupied: number
  shipCollisionRisk: 'none' | 'low' | 'high'
  newObjectOrPhase: boolean
  observationDelta: number
}

export interface AsteroidsDecisionContext {
  version: typeof ASTEROIDS_DECISION_CONTEXT_VERSION
  decisionIndex: number
  category: AsteroidsDecisionCategory
  novelty: number
  quietRunLength: number
  signals: AsteroidsDecisionContextSignals
  reasonCodes: AsteroidsDecisionContextReason[]
}

export interface AsteroidsDecisionContextConfig {
  version: typeof ASTEROIDS_DECISION_CONTEXT_VERSION
  shotConeRadians: number
  projectileSpeedPixelsPerFrame: number
  projectileHorizonFrames: number
  collisionHorizonFrames: number
  collisionMarginPixels: number
  transitionObservationDelta: number
  quietObservationDelta: number
  noveltySaturationDelta: number
  navigationVelocityPixelsPerFrame: number
}

export const ASTEROIDS_DECISION_CONTEXT_CONFIG: Readonly<AsteroidsDecisionContextConfig> =
  {
    version: ASTEROIDS_DECISION_CONTEXT_VERSION,
    shotConeRadians: Math.PI / 12,
    projectileSpeedPixelsPerFrame: 3,
    projectileHorizonFrames: 48,
    collisionHorizonFrames: 60,
    collisionMarginPixels: 4,
    transitionObservationDelta: 0.18,
    quietObservationDelta: 0.015,
    noveltySaturationDelta: 0.25,
    navigationVelocityPixelsPerFrame: 0.35,
  }

interface ContextHistory {
  observation: Float64Array
  shipPhase: AsteroidsWorldState['shipLifecycle']['phase']
  asteroidCount: number
  projectileCount: number
  quietRunLength: number
}

/** Deterministic pre-action classifier over policy-visible state and history. */
export class AsteroidsDecisionContextClassifier {
  private previous: ContextHistory | undefined

  constructor(
    public readonly config: Readonly<AsteroidsDecisionContextConfig> = ASTEROIDS_DECISION_CONTEXT_CONFIG
  ) {}

  reset(): void {
    this.previous = undefined
  }

  classify(options: {
    state: AsteroidsWorldState
    observation: Float64Array
    decisionIndex: number
  }): AsteroidsDecisionContext {
    if (!Number.isSafeInteger(options.decisionIndex)) {
      throw new Error('Asteroids context decision index must be an integer')
    }
    const { state, observation } = options
    const previous = this.previous
    const reasonCodes: AsteroidsDecisionContextReason[] = []
    const observationValid =
      observation.length > 0 && Array.from(observation).every(Number.isFinite)
    const coverageAvailable = Object.values(state.coverage).every((value) =>
      value.startsWith('authoritative-')
    )
    if (!coverageAvailable) reasonCodes.push('coverage-unavailable')
    if (!observationValid) reasonCodes.push('observation-invalid')
    const observationDelta =
      previous == null || !observationValid
        ? 1
        : meanAbsoluteDelta(observation, previous.observation)
    const shipPhaseChanged =
      previous != null && previous.shipPhase !== state.shipLifecycle.phase
    const asteroidCountChanged =
      previous != null && previous.asteroidCount !== state.asteroids.length
    const projectileCountChanged =
      previous != null &&
      previous.projectileCount !== state.playerProjectiles.length
    const newObjectOrPhase =
      previous == null ||
      shipPhaseChanged ||
      asteroidCountChanged ||
      projectileCountChanged ||
      observationDelta >= this.config.transitionObservationDelta
    if (previous == null) reasonCodes.push('history-start')
    if (shipPhaseChanged) reasonCodes.push('ship-phase-changed')
    if (asteroidCountChanged) reasonCodes.push('asteroid-count-changed')
    if (projectileCountChanged) reasonCodes.push('projectile-count-changed')
    if (observationDelta >= this.config.transitionObservationDelta) {
      reasonCodes.push('observation-jump')
    }

    const collisionRisk = classifyCollisionRisk(
      state,
      this.config.collisionHorizonFrames,
      this.config.collisionMarginPixels
    )
    if (collisionRisk === 'high') reasonCodes.push('high-collision-risk')
    else if (collisionRisk === 'low') reasonCodes.push('low-collision-risk')
    const shot = classifyShotOpportunity(state, this.config)
    if (shot.inCone) reasonCodes.push('target-in-shot-cone')
    if (shot.reachable) {
      reasonCodes.push('target-reachable-before-expiry')
    }
    const projectileHasTarget = activeProjectileHasTarget(
      state,
      this.config.projectileHorizonFrames,
      this.config.collisionMarginPixels
    )
    if (state.playerProjectiles.length > 0) {
      reasonCodes.push('projectile-active')
    }
    if (projectileHasTarget) {
      reasonCodes.push('projectile-has-plausible-target')
    }
    const meaningfulMotion = hasMeaningfulMotion(
      state,
      this.config.navigationVelocityPixelsPerFrame
    )
    if (meaningfulMotion) reasonCodes.push('meaningful-relative-motion')
    if (observationDelta <= this.config.quietObservationDelta) {
      reasonCodes.push('low-observation-delta')
    }

    let category: AsteroidsDecisionCategory
    if (!coverageAvailable || !observationValid) category = 'unknown'
    else if (collisionRisk !== 'none') category = 'avoidance'
    else if (newObjectOrPhase) category = 'transition'
    else if (shot.inCone && shot.reachable) category = 'engagement'
    else if (state.playerProjectiles.length > 0) {
      category = 'projectile-resolution'
    } else if (
      meaningfulMotion ||
      observationDelta > this.config.quietObservationDelta
    ) {
      category = 'navigation'
    } else category = 'quiet'

    const quietRunLength =
      category === 'quiet' ? (previous?.quietRunLength ?? 0) + 1 : 0
    if (quietRunLength >= 2) reasonCodes.push('sustained-quiet')
    const novelty = clampUnit(
      Math.max(
        observationDelta / this.config.noveltySaturationDelta,
        newObjectOrPhase ? 1 : 0,
        collisionRisk === 'high' ? 1 : collisionRisk === 'low' ? 0.5 : 0,
        shot.inCone && shot.reachable ? 0.75 : 0,
        projectileHasTarget ? 0.5 : 0
      )
    )
    const context: AsteroidsDecisionContext = {
      version: ASTEROIDS_DECISION_CONTEXT_VERSION,
      decisionIndex: options.decisionIndex,
      category,
      novelty,
      quietRunLength,
      signals: {
        targetInShotCone: shot.inCone,
        targetReachableBeforeProjectileExpiry: shot.reachable,
        projectileSlotsOccupied: state.playerProjectiles.length,
        shipCollisionRisk: collisionRisk,
        newObjectOrPhase,
        observationDelta,
      },
      reasonCodes,
    }
    this.previous = {
      observation: Float64Array.from(observation),
      shipPhase: state.shipLifecycle.phase,
      asteroidCount: state.asteroids.length,
      projectileCount: state.playerProjectiles.length,
      quietRunLength,
    }
    return context
  }
}

function classifyCollisionRisk(
  state: AsteroidsWorldState,
  horizon: number,
  margin: number
): 'none' | 'low' | 'high' {
  const ship = state.ship
  if (ship == null || state.shipLifecycle.phase !== 'active') return 'none'
  let low = false
  for (const asteroid of state.asteroids) {
    const approach = closestApproach(ship, asteroid, horizon)
    const collisionDistance =
      (Math.max(ship.width, ship.height) +
        Math.max(asteroid.width, asteroid.height)) /
        2 +
      margin
    if (
      approach.time >= 0 &&
      approach.time <= horizon &&
      approach.distance <= collisionDistance
    ) {
      return 'high'
    }
    if (approach.distance <= collisionDistance * 1.75) low = true
  }
  return low ? 'low' : 'none'
}

function classifyShotOpportunity(
  state: AsteroidsWorldState,
  config: Readonly<AsteroidsDecisionContextConfig>
): { inCone: boolean; reachable: boolean } {
  const ship = state.ship
  if (
    ship == null ||
    state.shipLifecycle.phase !== 'active' ||
    !state.shipLifecycle.fireControl.available
  ) {
    return { inCone: false, reachable: false }
  }
  let inCone = false
  let reachable = false
  for (const asteroid of state.asteroids) {
    const relative = relativePosition(ship, asteroid)
    const bearing = bearingFromHeading(ship.heading, relative.x, relative.y)
    if (Math.abs(bearing) > config.shotConeRadians) continue
    inCone = true
    const intercept = interceptTime(
      relative.x,
      relative.y,
      asteroid.vx - ship.vx,
      asteroid.vy - ship.vy,
      config.projectileSpeedPixelsPerFrame
    )
    if (intercept != null && intercept <= config.projectileHorizonFrames) {
      reachable = true
      break
    }
  }
  return { inCone, reachable }
}

function activeProjectileHasTarget(
  state: AsteroidsWorldState,
  horizon: number,
  margin: number
): boolean {
  for (const projectile of state.playerProjectiles) {
    for (const asteroid of state.asteroids) {
      const approach = closestApproach(projectile, asteroid, horizon)
      const collisionDistance =
        (Math.max(projectile.width, projectile.height) +
          Math.max(asteroid.width, asteroid.height)) /
          2 +
        margin
      if (approach.distance <= collisionDistance) return true
    }
  }
  return false
}

function hasMeaningfulMotion(
  state: AsteroidsWorldState,
  threshold: number
): boolean {
  const ship = state.ship
  if (ship != null && Math.hypot(ship.vx, ship.vy) >= threshold) return true
  return state.asteroids.some((asteroid) =>
    ship == null
      ? Math.hypot(asteroid.vx, asteroid.vy) >= threshold
      : Math.hypot(asteroid.vx - ship.vx, asteroid.vy - ship.vy) >= threshold
  )
}

function closestApproach(
  source: AsteroidsTrackedEntity,
  target: AsteroidsTrackedEntity,
  horizon: number
): { time: number; distance: number } {
  const relative = relativePosition(source, target)
  const vx = target.vx - source.vx
  const vy = target.vy - source.vy
  const speedSquared = vx * vx + vy * vy
  const unconstrainedTime =
    speedSquared <= Number.EPSILON
      ? 0
      : -(relative.x * vx + relative.y * vy) / speedSquared
  const time = Math.max(0, Math.min(horizon, unconstrainedTime))
  return {
    time,
    distance: Math.hypot(relative.x + vx * time, relative.y + vy * time),
  }
}

function interceptTime(
  x: number,
  y: number,
  vx: number,
  vy: number,
  projectileSpeed: number
): number | undefined {
  const a = vx * vx + vy * vy - projectileSpeed * projectileSpeed
  const b = 2 * (x * vx + y * vy)
  const c = x * x + y * y
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) < 1e-9) return c === 0 ? 0 : undefined
    const time = -c / b
    return time >= 0 ? time : undefined
  }
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return undefined
  const root = Math.sqrt(discriminant)
  const first = (-b - root) / (2 * a)
  const second = (-b + root) / (2 * a)
  const candidates = [first, second].filter((time) => time >= 0)
  return candidates.length === 0 ? undefined : Math.min(...candidates)
}

function relativePosition(
  source: AsteroidsTrackedEntity,
  target: AsteroidsTrackedEntity
): { x: number; y: number } {
  return {
    x: wrappedDelta(source.centerX, target.centerX, ASTEROIDS_SCREEN_WIDTH),
    y: wrappedDelta(source.centerY, target.centerY, ASTEROIDS_PLAYFIELD_HEIGHT),
  }
}

function bearingFromHeading(heading: number, x: number, y: number): number {
  const cosine = Math.cos(heading)
  const sine = Math.sin(heading)
  const right = x * cosine + y * sine
  const forward = x * sine - y * cosine
  return Math.atan2(right, forward)
}

function meanAbsoluteDelta(
  current: Float64Array,
  previous: Float64Array
): number {
  if (current.length !== previous.length) return 1
  let sum = 0
  for (let index = 0; index < current.length; index++) {
    sum += Math.abs((current[index] as number) - (previous[index] as number))
  }
  return current.length === 0 ? 0 : sum / current.length
}

function wrappedDelta(from: number, to: number, span: number): number {
  return ((to - from + span / 2 + span) % span) - span / 2
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value))
}
