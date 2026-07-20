import { describe, expect, test } from 'vitest'
import { AsteroidsDecisionContextClassifier } from '../src/features/asteroids/AsteroidsDecisionContext.js'
import {
  ASTEROIDS_COMPLETE_POLICY_INPUT_COUNT,
  ASTEROIDS_LEGACY_POLICY_ENCODING,
  AsteroidsPolicyObservationEncoder,
} from '../src/features/asteroids/AsteroidsPolicyObservation.js'
import type {
  AsteroidSize,
  AsteroidsAsteroidEntity,
  AsteroidsDecodedRamScene,
  AsteroidsSceneEntity,
} from '../src/features/asteroids/AsteroidsRamScene.js'
import { ASTEROIDS_SCENE_INPUT_COUNT } from '../src/features/asteroids/AsteroidsRamScene.js'
import {
  AsteroidsWorldModel,
  type AsteroidsWorldObservation,
} from '../src/features/asteroids/AsteroidsWorldModel.js'

describe('AsteroidsWorldModel', () => {
  test('classifies only pre-action state and produces deterministic quiet runs', () => {
    const model = new AsteroidsWorldModel()
    const encoder = new AsteroidsPolicyObservationEncoder()
    const classifier = new AsteroidsDecisionContextClassifier()
    const first = model.observe(frame(0)).state
    const second = model.observe(frame(1)).state
    const third = model.observe(frame(2)).state

    expect(
      classifier.classify({
        state: first,
        observation: encoder.encode(first),
        decisionIndex: 0,
      })
    ).toMatchObject({ category: 'transition', quietRunLength: 0 })
    expect(
      classifier.classify({
        state: second,
        observation: encoder.encode(second),
        decisionIndex: 1,
      })
    ).toMatchObject({ category: 'quiet', quietRunLength: 1 })
    expect(
      classifier.classify({
        state: third,
        observation: encoder.encode(third),
        decisionIndex: 2,
      })
    ).toMatchObject({
      category: 'quiet',
      quietRunLength: 2,
      reasonCodes: expect.arrayContaining(['sustained-quiet']),
    })
  })

  test('gives collision avoidance precedence over transition novelty', () => {
    const model = new AsteroidsWorldModel()
    const state = model.observe(
      frame(0, { asteroids: [asteroid(0, 75, 100, 'large')] })
    ).state
    const encoder = new AsteroidsPolicyObservationEncoder()
    const context = new AsteroidsDecisionContextClassifier().classify({
      state,
      observation: encoder.encode(state),
      decisionIndex: 0,
    })

    expect(context.category).toBe('avoidance')
    expect(context.reasonCodes).toContain('high-collision-risk')
    expect(context.signals.newObjectOrPhase).toBe(true)
  })

  test('keeps stable asteroid identity and velocity across screen wrap', () => {
    const model = new AsteroidsWorldModel()
    const first = model.observe(
      frame(10, { asteroids: [asteroid(0, 154, 50, 'large')] })
    )
    const second = model.observe(
      frame(11, { asteroids: [asteroid(0, -5, 50, 'large')] })
    )

    expect(second.state.asteroids[0]).toMatchObject({
      id: first.state.asteroids[0]?.id,
      vx: 1,
      vy: 0,
      source: 'ram',
      authoritative: true,
    })
  })

  test('assigns a new projectile identity on slot reuse and retains its firing decision', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0))
    const fired = model.observe(
      frame(1, {
        decisionIndex: 4,
        playerMissiles: [entity(0, 20, 40, 1, 2)],
        playerMissileLifetimes: [0x12, 0],
      })
    )
    const expired = model.observe(frame(2))
    const reused = model.observe(
      frame(4, { decisionIndex: 9, playerMissiles: [entity(0, 80, 90, 1, 2)] })
    )

    const firstId = fired.state.playerProjectiles[0]?.id
    const reusedId = reused.state.playerProjectiles[0]?.id
    expect(firstId).toBeTypeOf('number')
    expect(reusedId).not.toBe(firstId)
    expect(fired.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_fired',
        projectileId: firstId,
        firedDecisionIndex: 4,
        evidence: 'ram',
      })
    )
    expect(expired.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_expired',
        projectileId: firstId,
        firedDecisionIndex: 4,
        outcome: 'wasted',
      })
    )
    expect(reused.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_fired',
        projectileId: reusedId,
        firedDecisionIndex: 9,
      })
    )
    expect(model.finish(4)).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_unresolved',
        projectileId: reusedId,
        firedDecisionIndex: 9,
        reason: 'episode-ended',
      })
    )
  })

  test('attributes a rewarded asteroid split to the projectile firing decision', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0, { asteroids: [asteroid(0, 50, 50, 'large')] }))
    const fired = model.observe(
      frame(1, {
        decisionIndex: 7,
        asteroids: [asteroid(0, 50, 50, 'large')],
        playerMissiles: [entity(0, 54, 55, 1, 2)],
      })
    )
    const resolved = model.observe(
      frame(2, {
        decisionIndex: 8,
        rawReward: 20,
        asteroids: [
          asteroid(0, 50, 50, 'medium'),
          asteroid(1, 55, 50, 'medium'),
        ],
      })
    )

    const projectileId = fired.state.playerProjectiles[0]?.id
    const parentId = fired.state.asteroids[0]?.id
    expect(resolved.events).toContainEqual(
      expect.objectContaining({
        type: 'target_hit',
        projectileId,
        firedDecisionIndex: 7,
        targetId: parentId,
        targetSize: 'large',
        reward: 20,
        evidence: 'ram',
      })
    )
    expect(resolved.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_expired',
        projectileId,
        firedDecisionIndex: 7,
        outcome: 'hit',
      })
    )
    expect(resolved.events).toContainEqual(
      expect.objectContaining({
        type: 'asteroid_split',
        parentId,
        childIds: resolved.state.asteroids.map(({ id }) => id),
      })
    )
    expect(
      resolved.state.asteroids.every(({ parentId: id }) => id === parentId)
    ).toBe(true)
  })

  test('keeps gameplay outcome and causal events out of policy inputs', () => {
    const model = new AsteroidsWorldModel()
    const state = model.observe(
      frame(0, { asteroids: [asteroid(0, 80, 80, 'small')] })
    ).state
    const encoder = new AsteroidsPolicyObservationEncoder()
    const baseline = encoder.encode(state)
    const privilegedChange = encoder.encode({
      ...state,
      gameplay: {
        ...state.gameplay,
        rawReward: 1_000,
        lives: 1,
        decisionIndex: 999,
      },
    })

    expect(baseline).toHaveLength(ASTEROIDS_COMPLETE_POLICY_INPUT_COUNT)
    expect(privilegedChange).toEqual(baseline)
    expect(Array.from(baseline).every(Number.isFinite)).toBe(true)
    expect(state.coverage).toEqual({
      ship: 'authoritative-ram',
      shipLifecycle: 'authoritative-ram',
      fireControl: 'authoritative-ram',
      asteroids: 'authoritative-ram',
      playerProjectiles: 'authoritative-ram',
    })
  })

  test('tracks collision, reentry delay, safe-wait, and return without treating relocation as destruction', () => {
    const model = new AsteroidsWorldModel()
    const active = model.observe(
      frame(10, { asteroids: [asteroid(3, 75, 100, 'medium')] })
    )
    const collisionSourceId = active.state.asteroids[0]?.id
    const exploding = model.observe(frame(11, { shipPhaseTimer: 0x80 }))
    const delay = model.observe(
      frame(12, { playerPresent: false, shipPhaseTimer: 63, lives: 2 })
    )
    const waiting = model.observe(
      frame(75, { playerPresent: false, shipPhaseTimer: 0, lives: 2 })
    )
    const returned = model.observe(frame(100, { lives: 2 }))

    expect(exploding.state.shipLifecycle).toMatchObject({
      phase: 'exploding',
      phaseTimer: 128,
      reentryReason: 'collision',
      source: 'ram',
      authoritative: true,
    })
    expect(exploding.events).toContainEqual(
      expect.objectContaining({
        type: 'ship_hit',
        sourceType: 'asteroid',
        sourceId: collisionSourceId,
        evidence: 'ram',
      })
    )
    expect(delay.state.shipLifecycle).toMatchObject({
      phase: 'reentry-delay',
      reentryReason: 'collision',
    })
    expect(delay.events).toContainEqual(
      expect.objectContaining({
        type: 'ship_destroyed',
        sourceType: 'asteroid',
        sourceId: collisionSourceId,
        evidence: 'ram',
      })
    )
    expect(waiting.state.shipLifecycle).toMatchObject({
      phase: 'waiting-for-safe-reentry',
      reentryReason: 'collision',
    })
    expect(returned.state.shipLifecycle).toMatchObject({
      phase: 'active',
      reentryReason: undefined,
    })

    const completeEncoder = new AsteroidsPolicyObservationEncoder()
    expect(
      Array.from(
        completeEncoder
          .encode(exploding.state)
          .slice(ASTEROIDS_SCENE_INPUT_COUNT)
      )
    ).toEqual([0, 1, 0, 0, 0])
    expect(
      Array.from(
        completeEncoder.encode(delay.state).slice(ASTEROIDS_SCENE_INPUT_COUNT)
      )
    ).toEqual([0, 0, 1, 0, 0])
    expect(
      Array.from(
        completeEncoder.encode(waiting.state).slice(ASTEROIDS_SCENE_INPUT_COUNT)
      )
    ).toEqual([0, 0, 0, 1, 0])
    expect(
      Array.from(
        completeEncoder
          .encode(returned.state)
          .slice(ASTEROIDS_SCENE_INPUT_COUNT)
      )
    ).toEqual([1, 0, 0, 0, 1])
    const legacyEncoder = new AsteroidsPolicyObservationEncoder(
      ASTEROIDS_LEGACY_POLICY_ENCODING
    )
    expect(legacyEncoder.encode(delay.state)).toEqual(
      legacyEncoder.encode(waiting.state)
    )

    const relocation = new AsteroidsWorldModel()
    relocation.observe(frame(0))
    const absent = relocation.observe(
      frame(1, { playerPresent: false, shipPhaseTimer: 31 })
    )
    expect(absent.state.shipLifecycle).toMatchObject({
      phase: 'reentry-delay',
      reentryReason: 'relocation',
    })
    expect(absent.events).not.toContainEqual(
      expect.objectContaining({ type: 'ship_destroyed' })
    )
  })

  test('derives exact fire readiness from the input latch and two lifetime slots', () => {
    const model = new AsteroidsWorldModel()
    const ready = model.observe(frame(0)).state
    const held = model.observe(
      frame(1, { fireInputArmed: false, freePlayerMissileSlots: 1 })
    ).state
    const full = model.observe(
      frame(2, { fireInputArmed: true, freePlayerMissileSlots: 0 })
    ).state
    const absent = model.observe(
      frame(3, {
        playerPresent: false,
        shipPhaseTimer: 31,
        fireInputArmed: true,
        freePlayerMissileSlots: 2,
      })
    ).state

    expect(ready.shipLifecycle.fireControl).toEqual({
      available: true,
      inputArmed: true,
      freeSlots: 2,
      slotLimit: 2,
      source: 'ram',
      authoritative: true,
    })
    expect(held.shipLifecycle.fireControl).toMatchObject({
      available: false,
      inputArmed: false,
      freeSlots: 1,
    })
    expect(full.shipLifecycle.fireControl).toMatchObject({
      available: false,
      inputArmed: true,
      freeSlots: 0,
    })
    expect(absent.shipLifecycle.fireControl).toMatchObject({
      available: false,
      inputArmed: true,
      freeSlots: 2,
    })

    const encoder = new AsteroidsPolicyObservationEncoder()
    expect(encoder.encode(held)).toEqual(encoder.encode(full))
  })

  test('keeps unreconciled positive reward explicitly unattributed', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0))
    model.observe(frame(1, { rawReward: 200 }))
    const rewarded = model.observe(frame(2))

    expect(rewarded.events).toContainEqual({
      type: 'reward_unattributed',
      emulatorFrame: 2,
      rawReward: 200,
      unattributedReward: 200,
      reason: 'no-verified-target-transition',
      evidence: 'inferred',
      confidence: 1,
    })
  })

  test('does not call a projectile wasted beside unexplained reward', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0))
    const fired = model.observe(
      frame(1, {
        decisionIndex: 6,
        playerMissiles: [entity(0, 30, 40, 1, 2)],
      })
    )
    model.observe(frame(2, { rawReward: 200 }))
    const rewarded = model.observe(frame(3))
    const projectileId = fired.state.playerProjectiles[0]?.id

    expect(rewarded.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_expired',
        projectileId,
        firedDecisionIndex: 6,
        outcome: 'unknown',
      })
    )
    expect(rewarded.events).not.toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_expired',
        projectileId,
        outcome: 'wasted',
      })
    )
  })

  test('uses an early lifetime reset instead of geometry to attribute a scored hit', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0, { asteroids: [asteroid(0, 120, 140, 'large')] }))
    const fired = model.observe(
      frame(1, {
        decisionIndex: 11,
        asteroids: [asteroid(0, 120, 140, 'large')],
        playerMissiles: [entity(0, 10, 30, 1, 2)],
        playerMissileLifetimes: [0x52, 0],
      })
    )
    const hit = model.observe(
      frame(2, {
        rawReward: 20,
        asteroids: [
          asteroid(0, 120, 140, 'medium'),
          asteroid(1, 124, 140, 'medium'),
        ],
      })
    )

    expect(hit.events).toContainEqual(
      expect.objectContaining({
        type: 'target_hit',
        projectileId: fired.state.playerProjectiles[0]?.id,
        firedDecisionIndex: 11,
        evidence: 'ram',
        confidence: 1,
      })
    )
  })

  test('does not assign a simultaneous natural expiration to a scored hit', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0, { asteroids: [asteroid(0, 50, 50, 'small')] }))
    const fired = model.observe(
      frame(1, {
        asteroids: [asteroid(0, 50, 50, 'small')],
        playerMissiles: [entity(0, 50, 50, 1, 2), entity(1, 140, 150, 1, 2)],
        playerMissileLifetimes: [0x53, 0x13],
      })
    )
    const hit = model.observe(frame(2, { rawReward: 100 }))
    const collisionProjectileId = fired.state.playerProjectiles[0]?.id
    const naturalProjectileId = fired.state.playerProjectiles[1]?.id

    expect(hit.events).toContainEqual(
      expect.objectContaining({
        type: 'target_hit',
        projectileId: collisionProjectileId,
      })
    )
    expect(hit.events).toContainEqual(
      expect.objectContaining({
        type: 'player_projectile_expired',
        projectileId: naturalProjectileId,
        outcome: 'wasted',
        evidence: 'ram',
      })
    )
  })

  test('reconciles a small target removed one frame after its score', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0, { asteroids: [asteroid(0, 70, 70, 'small')] }))
    const fired = model.observe(
      frame(1, {
        asteroids: [asteroid(0, 70, 70, 'small')],
        playerMissiles: [entity(0, 70, 70, 1, 2)],
        playerMissileLifetimes: [0x53, 0],
      })
    )
    const scored = model.observe(
      frame(2, {
        rawReward: 100,
        asteroids: [asteroid(0, 70, 70, 'small')],
      })
    )
    const resolved = model.observe(frame(3))

    expect(scored.events).not.toContainEqual(
      expect.objectContaining({ type: 'reward_unattributed' })
    )
    expect(resolved.events).toContainEqual(
      expect.objectContaining({
        type: 'target_hit',
        emulatorFrame: 3,
        projectileId: fired.state.playerProjectiles[0]?.id,
        targetSlot: 0,
        reward: 100,
        evidence: 'ram',
      })
    )
  })
})

function frame(
  emulatorFrame: number,
  options: {
    decisionIndex?: number
    rawReward?: number
    lives?: number
    playerPresent?: boolean
    shipPhaseTimer?: number
    fireInputArmed?: boolean
    freePlayerMissileSlots?: number
    playerMissileLifetimes?: readonly [number, number]
    asteroids?: AsteroidsAsteroidEntity[]
    playerMissiles?: AsteroidsSceneEntity[]
  } = {}
): AsteroidsWorldObservation {
  const playerMissiles = options.playerMissiles ?? []
  const playerMissileLifetimes =
    options.playerMissileLifetimes ??
    ([0, 1].map((slot) =>
      playerMissiles.some((missile) => missile.slot === slot) ? 0x40 : 0
    ) as [number, number])
  return {
    emulatorFrame,
    decisionIndex: options.decisionIndex ?? emulatorFrame,
    rawReward: options.rawReward ?? 0,
    lives: options.lives ?? 3,
    scene: {
      player:
        options.playerPresent === false
          ? undefined
          : entity(-1, 75, 100, 5, 10),
      heading: 0,
      asteroids: options.asteroids ?? [],
      playerMissiles,
      shipPhaseTimer: options.shipPhaseTimer ?? 0,
      fireInputArmed: options.fireInputArmed ?? true,
      freePlayerMissileSlots:
        options.freePlayerMissileSlots ??
        playerMissileLifetimes.filter((lifetime) => lifetime === 0).length,
      playerMissileLifetimes,
    } satisfies AsteroidsDecodedRamScene,
  }
}

function asteroid(
  slot: number,
  x: number,
  y: number,
  size: AsteroidSize
): AsteroidsAsteroidEntity {
  const dimensions =
    size === 'large'
      ? { width: 16, height: 28, sizeScale: 1 }
      : size === 'medium'
        ? { width: 8, height: 15, sizeScale: 0.5 }
        : { width: 4, height: 8, sizeScale: 0.25 }
  return {
    ...entity(slot, x, y, dimensions.width, dimensions.height),
    size,
    ...dimensions,
  }
}

function entity(
  slot: number,
  x: number,
  y: number,
  width: number,
  height: number
): AsteroidsSceneEntity {
  return {
    slot,
    x,
    y,
    width,
    height,
    centerX: x + width / 2,
    centerY: y + height / 2,
  }
}
