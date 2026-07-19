import { describe, expect, test } from 'vitest'
import { AsteroidsPolicyObservationEncoder } from '../src/features/asteroids/AsteroidsPolicyObservation.js'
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
      frame(1, { decisionIndex: 4, playerMissiles: [entity(0, 20, 40, 1, 2)] })
    )
    model.observe(frame(2))
    const expired = model.observe(frame(3))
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
        evidence: 'inferred',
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

    expect(baseline).toHaveLength(ASTEROIDS_SCENE_INPUT_COUNT)
    expect(privilegedChange).toEqual(baseline)
    expect(Array.from(baseline).every(Number.isFinite)).toBe(true)
    expect(state.coverage).toEqual({
      ship: 'authoritative-ram',
      asteroids: 'authoritative-ram',
      playerProjectiles: 'authoritative-ram',
      saucers: 'not-yet-decoded',
      hostileProjectiles: 'not-yet-decoded',
    })
  })

  test('keeps unreconciled positive reward explicitly unattributed', () => {
    const model = new AsteroidsWorldModel()
    model.observe(frame(0))
    const rewarded = model.observe(frame(1, { rawReward: 200 }))

    expect(rewarded.events).toContainEqual({
      type: 'reward_unattributed',
      emulatorFrame: 1,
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
    const rewarded = model.observe(frame(2, { rawReward: 200 }))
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
})

function frame(
  emulatorFrame: number,
  options: {
    decisionIndex?: number
    rawReward?: number
    lives?: number
    asteroids?: AsteroidsAsteroidEntity[]
    playerMissiles?: AsteroidsSceneEntity[]
  } = {}
): AsteroidsWorldObservation {
  return {
    emulatorFrame,
    decisionIndex: options.decisionIndex ?? emulatorFrame,
    rawReward: options.rawReward ?? 0,
    lives: options.lives ?? 3,
    scene: {
      player: entity(-1, 75, 100, 5, 10),
      heading: 0,
      asteroids: options.asteroids ?? [],
      playerMissiles: options.playerMissiles ?? [],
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
