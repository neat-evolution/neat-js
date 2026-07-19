import {
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_PLAYFIELD_TOP,
  ASTEROIDS_SCREEN_WIDTH,
  type AsteroidsDecodedRamScene,
} from './AsteroidsRamScene.js'

export const ASTEROIDS_SCREEN_HEIGHT = 210

export const ASTEROIDS_SHIP_COLOR = [240, 128, 128] as const
export const ASTEROIDS_PROJECTILE_COLORS = [
  [117, 181, 239],
  [240, 128, 128],
] as const
export const ASTEROIDS_BODY_COLORS = [
  [180, 122, 48],
  [104, 72, 198],
  [136, 146, 62],
  [187, 187, 53],
  [214, 214, 214],
  [117, 181, 239],
  [184, 70, 162],
  [184, 50, 50],
] as const

export type AsteroidsVisualCandidateKind = 'ship' | 'body' | 'projectile'
export type AsteroidsRGB = readonly [number, number, number]

export interface AsteroidsVisualObservation {
  frame: number
  x: number
  y: number
  width: number
  height: number
  centerX: number
  centerY: number
  pixelCount: number
}

export interface AsteroidsVisualCandidate {
  kind: AsteroidsVisualCandidateKind
  color: AsteroidsRGB
  observations: AsteroidsVisualObservation[]
}

export interface AsteroidsVisualFrame {
  frame: number
  rgb: Uint8Array | Uint8ClampedArray
}

export interface AsteroidsVisualWindow {
  frames: number[]
  candidates: AsteroidsVisualCandidate[]
}

export interface AsteroidsVisualMatch {
  kind: 'ship' | 'asteroid' | 'player-projectile'
  slot: number
  frame: number
  distance: number
  candidate: AsteroidsVisualCandidate
}

export interface AsteroidsVisualAgreement {
  expected: number
  matched: number
  missed: Array<{ kind: AsteroidsVisualMatch['kind']; slot: number }>
  matches: AsteroidsVisualMatch[]
  unmatchedCandidates: AsteroidsVisualCandidate[]
  meanDistance: number
  maxDistance: number
}

interface MutableComponent extends AsteroidsVisualObservation {
  pixels: number[]
}

/**
 * Independent, deterministic screen oracle for the fixed Asteroids TIA palette.
 *
 * The morphology and palette were cross-checked against OCAtari's MIT-licensed
 * vision extractor (k4ntz/OC_Atari, commit 99c8746). Unlike OCAtari, this API
 * deliberately does not call every large component an asteroid or every tiny
 * component a player missile: saucers and hostile fire share these shapes.
 */
export function detectAsteroidsVisualFrame(
  input: AsteroidsVisualFrame
): AsteroidsVisualCandidate[] {
  assertScreen(input.rgb)
  const candidates: AsteroidsVisualCandidate[] = []

  for (const color of ASTEROIDS_BODY_COLORS) {
    for (const component of componentsForColor(input, color)) {
      // Asteroids are at least 4x8; the ROM's interactive satellite and UFO
      // images are only 5x3 and 7x5. Keep all three as unresolved bodies.
      if (component.width > 2 && component.height > 2) {
        candidates.push(candidate('body', color, component))
      }
    }
  }
  for (const color of ASTEROIDS_PROJECTILE_COLORS) {
    for (const component of componentsForColor(input, color)) {
      if (component.width <= 2 && component.height <= 3) {
        candidates.push(candidate('projectile', color, component))
      }
    }
  }
  for (const component of componentsForColor(input, ASTEROIDS_SHIP_COLOR)) {
    if (component.width > 2 && component.height > 4) {
      candidates.push(candidate('ship', ASTEROIDS_SHIP_COLOR, component))
    }
  }

  return candidates.sort(compareCandidates)
}

/** Fuses TIA-flickered observations without compositing unrelated colors. */
export function detectAsteroidsVisualWindow(
  frames: readonly AsteroidsVisualFrame[]
): AsteroidsVisualWindow {
  if (frames.length === 0)
    throw new Error('Visual oracle needs at least one frame')
  const ordered = [...frames].sort((left, right) => left.frame - right.frame)
  const candidates: AsteroidsVisualCandidate[] = []
  for (const frame of ordered) {
    for (const observation of detectAsteroidsVisualFrame(frame)) {
      const sample = observation.observations[0]
      if (sample == null) continue
      const match = candidates
        .filter(
          (entry) =>
            entry.kind === observation.kind &&
            sameColor(entry.color, observation.color) &&
            !entry.observations.some((item) => item.frame === frame.frame)
        )
        .map((entry) => ({ entry, distance: candidateDistance(entry, sample) }))
        .filter(({ distance }) => distance <= temporalMatchRadius(sample))
        .sort((left, right) => left.distance - right.distance)[0]
      if (match == null) candidates.push(observation)
      else match.entry.observations.push(sample)
    }
  }
  for (const entry of candidates) {
    entry.observations.sort((left, right) => left.frame - right.frame)
  }
  return {
    frames: ordered.map(({ frame }) => frame),
    candidates: candidates.sort(compareCandidates),
  }
}

/**
 * Compares decoded RAM entities with independently detected pixels. Extra
 * visual candidates remain "unmatched", not false positives: they can belong
 * to a neighboring frame or, in a future difficulty-3 corpus, to an object
 * class that the current RAM scene omits.
 */
export function compareAsteroidsVisualWindow(
  scene: AsteroidsDecodedRamScene,
  window: AsteroidsVisualWindow,
  maximumDistance = 7
): AsteroidsVisualAgreement {
  const expected = [
    ...(scene.player == null
      ? []
      : [{ kind: 'ship' as const, entity: scene.player }]),
    ...scene.asteroids.map((entity) => ({
      kind: 'asteroid' as const,
      entity,
    })),
    ...scene.playerMissiles.map((entity) => ({
      kind: 'player-projectile' as const,
      entity,
    })),
  ]
  const unused = new Set(window.candidates)
  const matches: AsteroidsVisualMatch[] = []
  const missed: AsteroidsVisualAgreement['missed'] = []
  for (const target of expected) {
    const visualKind =
      target.kind === 'asteroid'
        ? 'body'
        : target.kind === 'ship'
          ? 'ship'
          : 'projectile'
    const closest = [...unused]
      .filter(({ kind }) => kind === visualKind)
      .flatMap((entry) =>
        entry.observations.map((observation) => ({
          entry,
          observation,
          distance: wrappedDistance(target.entity, observation),
        }))
      )
      .sort((left, right) => left.distance - right.distance)[0]
    if (closest == null || closest.distance > maximumDistance) {
      missed.push({ kind: target.kind, slot: target.entity.slot })
      continue
    }
    unused.delete(closest.entry)
    matches.push({
      kind: target.kind,
      slot: target.entity.slot,
      frame: closest.observation.frame,
      distance: closest.distance,
      candidate: closest.entry,
    })
  }
  const distances = matches.map(({ distance }) => distance)
  return {
    expected: expected.length,
    matched: matches.length,
    missed,
    matches,
    unmatchedCandidates: [...unused],
    meanDistance:
      distances.length === 0
        ? 0
        : distances.reduce((sum, value) => sum + value, 0) / distances.length,
    maxDistance: distances.length === 0 ? 0 : Math.max(...distances),
  }
}

function componentsForColor(
  input: AsteroidsVisualFrame,
  color: AsteroidsRGB
): MutableComponent[] {
  const foreground = new Uint8Array(
    ASTEROIDS_SCREEN_WIDTH * ASTEROIDS_SCREEN_HEIGHT
  )
  for (
    let y = ASTEROIDS_PLAYFIELD_TOP;
    y < ASTEROIDS_PLAYFIELD_TOP + ASTEROIDS_PLAYFIELD_HEIGHT;
    y++
  ) {
    for (let x = 0; x < ASTEROIDS_SCREEN_WIDTH; x++) {
      const pixel = y * ASTEROIDS_SCREEN_WIDTH + x
      const offset = pixel * 3
      if (
        input.rgb[offset] === color[0] &&
        input.rgb[offset + 1] === color[1] &&
        input.rgb[offset + 2] === color[2]
      ) {
        foreground[pixel] = 1
      }
    }
  }

  const found: MutableComponent[] = []
  for (let start = 0; start < foreground.length; start++) {
    if (foreground[start] !== 1) continue
    const pixels: number[] = []
    const queue = [start]
    foreground[start] = 2
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const pixel = queue[cursor]
      if (pixel == null) continue
      pixels.push(pixel)
      const x = pixel % ASTEROIDS_SCREEN_WIDTH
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
    found.push(componentFromPixels(input.frame, pixels))
  }
  return mergeNearbyComponents(found)
}

function mergeNearbyComponents(
  components: MutableComponent[]
): MutableComponent[] {
  const merged = [...components]
  let changed = true
  while (changed) {
    changed = false
    outer: for (let left = 0; left < merged.length; left++) {
      for (let right = left + 1; right < merged.length; right++) {
        const first = merged[left]
        const second = merged[right]
        if (first == null || second == null || boxGap(first, second) > 2)
          continue
        merged.splice(right, 1)
        merged.splice(
          left,
          1,
          componentFromPixels(first.frame, [...first.pixels, ...second.pixels])
        )
        changed = true
        break outer
      }
    }
  }
  return merged
}

function componentFromPixels(
  frame: number,
  pixels: number[]
): MutableComponent {
  let minX = ASTEROIDS_SCREEN_WIDTH
  let maxX = 0
  let minY = ASTEROIDS_SCREEN_HEIGHT
  let maxY = 0
  for (const pixel of pixels) {
    const x = pixel % ASTEROIDS_SCREEN_WIDTH
    const y = Math.floor(pixel / ASTEROIDS_SCREEN_WIDTH)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return {
    frame,
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    pixelCount: pixels.length,
    pixels,
  }
}

function candidate(
  kind: AsteroidsVisualCandidateKind,
  color: AsteroidsRGB,
  component: MutableComponent
): AsteroidsVisualCandidate {
  const { pixels: _pixels, ...observation } = component
  return { kind, color, observations: [observation] }
}

function boxGap(
  left: AsteroidsVisualObservation,
  right: AsteroidsVisualObservation
): number {
  const xGap = Math.max(
    left.x - (right.x + right.width),
    right.x - (left.x + left.width),
    0
  )
  const yGap = Math.max(
    left.y - (right.y + right.height),
    right.y - (left.y + left.height),
    0
  )
  return Math.hypot(xGap, yGap)
}

function candidateDistance(
  candidate: AsteroidsVisualCandidate,
  observation: AsteroidsVisualObservation
): number {
  const previous = candidate.observations[candidate.observations.length - 1]
  return previous == null
    ? Number.POSITIVE_INFINITY
    : wrappedDistance(previous, observation)
}

function temporalMatchRadius(observation: AsteroidsVisualObservation): number {
  return Math.max(
    6,
    Math.min(16, Math.max(observation.width, observation.height))
  )
}

function wrappedDistance(
  left: { centerX: number; centerY: number },
  right: { centerX: number; centerY: number }
): number {
  const dx = wrappedDelta(left.centerX, right.centerX, ASTEROIDS_SCREEN_WIDTH)
  const dy = wrappedDelta(
    left.centerY,
    right.centerY,
    ASTEROIDS_PLAYFIELD_HEIGHT
  )
  return Math.hypot(dx, dy)
}

function wrappedDelta(from: number, to: number, span: number): number {
  return ((to - from + span / 2 + span) % span) - span / 2
}

function compareCandidates(
  left: AsteroidsVisualCandidate,
  right: AsteroidsVisualCandidate
): number {
  const first = left.observations[0]
  const second = right.observations[0]
  if (first == null || second == null)
    return left.kind.localeCompare(right.kind)
  return (
    left.kind.localeCompare(right.kind) ||
    first.centerY - second.centerY ||
    first.centerX - second.centerX
  )
}

function sameColor(left: AsteroidsRGB, right: AsteroidsRGB): boolean {
  return left[0] === right[0] && left[1] === right[1] && left[2] === right[2]
}

function assertScreen(rgb: Uint8Array | Uint8ClampedArray): void {
  const expected = ASTEROIDS_SCREEN_WIDTH * ASTEROIDS_SCREEN_HEIGHT * 3
  if (rgb.length !== expected) {
    throw new Error(
      `Asteroids visual oracle expected ${expected} RGB bytes, received ${rgb.length}`
    )
  }
}
