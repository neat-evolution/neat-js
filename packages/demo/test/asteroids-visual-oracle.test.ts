import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_SCREEN_WIDTH,
  decodeAsteroidsRamScene,
} from '../src/features/asteroids/AsteroidsRamScene.js'
import {
  ASTEROIDS_BODY_COLORS,
  ASTEROIDS_SCREEN_HEIGHT,
  ASTEROIDS_SHIP_COLOR,
  compareAsteroidsVisualWindow,
  detectAsteroidsVisualFrame,
  detectAsteroidsVisualWindow,
} from '../src/features/asteroids/AsteroidsVisualOracle.js'
import { disposeALE, loadALEModule } from '../src/features/asteroids/loadALE.js'
import validationTrace from './fixtures/asteroids-ram-scene/trace.json' with {
  type: 'json',
}
import visualCorpus from './fixtures/asteroids-visual-oracle/corpus.json' with {
  type: 'json',
}
import {
  loadAsteroidsROMQuietly,
  screenSHA256,
} from './support/asteroidsValidation.js'

describe('Asteroids visual oracle', () => {
  test('classifies fixed-palette morphology without inventing ownership', () => {
    const rgb = blankScreen()
    drawRectangle(rgb, 20, 30, 5, 10, ASTEROIDS_SHIP_COLOR)
    drawRectangle(rgb, 50, 60, 8, 15, ASTEROIDS_BODY_COLORS[0])
    drawRectangle(rgb, 90, 100, 1, 2, ASTEROIDS_BODY_COLORS[5])

    const candidates = detectAsteroidsVisualFrame({ frame: 10, rgb })

    expect(candidates.map(({ kind }) => kind).sort()).toEqual([
      'body',
      'projectile',
      'ship',
    ])
    expect(
      candidates.find(({ kind }) => kind === 'body')?.observations[0]
    ).toMatchObject({
      x: 50,
      y: 60,
      width: 8,
      height: 15,
      centerX: 53.5,
      centerY: 67,
    })
  })

  test('joins a moving candidate across adjacent flicker frames', () => {
    const first = blankScreen()
    const second = blankScreen()
    drawRectangle(first, 50, 60, 8, 15, ASTEROIDS_BODY_COLORS[0])
    drawRectangle(second, 52, 58, 8, 15, ASTEROIDS_BODY_COLORS[0])

    const window = detectAsteroidsVisualWindow([
      { frame: 20, rgb: first },
      { frame: 21, rgb: blankScreen() },
      { frame: 22, rgb: second },
    ])

    expect(window.frames).toEqual([20, 21, 22])
    expect(window.candidates).toHaveLength(1)
    expect(
      window.candidates[0]?.observations.map(({ frame }) => frame)
    ).toEqual([20, 22])
  })

  test('keeps differently colored bodies separate through sprite overlap', () => {
    const rgb = blankScreen()
    drawRectangle(rgb, 50, 60, 8, 15, ASTEROIDS_BODY_COLORS[0])
    drawRectangle(rgb, 54, 65, 8, 15, ASTEROIDS_BODY_COLORS[1])

    const bodies = detectAsteroidsVisualFrame({ frame: 30, rgb }).filter(
      ({ kind }) => kind === 'body'
    )

    expect(bodies).toHaveLength(2)
    expect(bodies.map(({ color }) => color)).toEqual([
      ASTEROIDS_BODY_COLORS[0],
      ASTEROIDS_BODY_COLORS[1],
    ])
  })

  test('replays the checked-in ALE trace and matches every decoded entity', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', validationTrace.ale.randomSeed)
    ale.setInt('frame_skip', validationTrace.ale.frameSkip)
    ale.setFloat(
      'repeat_action_probability',
      validationTrace.ale.repeatActionProbability
    )
    ale.setBool('color_averaging', validationTrace.ale.colorAveraging)
    loadAsteroidsROMQuietly(ale)
    try {
      ale.resetGame()
      const wanted = new Set(validationTrace.captures.map(({ frame }) => frame))
      const frames: Array<{
        frame: number
        rgb: Uint8ClampedArray
        ram: Uint8Array
      }> = []
      for (const run of validationTrace.actions) {
        for (let count = 0; count < run.count; count++) {
          ale.act(run.action)
          const frame = ale.getFrameNumber()
          if (!wanted.has(frame)) continue
          const rgb = Uint8ClampedArray.from(ale.getScreenRGB())
          const fixture = validationTrace.captures.find(
            (capture) => capture.frame === frame
          )
          if (fixture == null) throw new Error(`Missing frame ${frame} fixture`)
          expect(screenSHA256(rgb)).toBe(fixture.screenSHA256)
          frames.push({ frame, rgb, ram: Uint8Array.from(ale.getRAM()) })
        }
      }
      expect(frames.map(({ frame }) => frame)).toEqual([61, 62, 63])
      const window = detectAsteroidsVisualWindow(frames)
      const centerFrame = frames.find(({ frame }) => frame === 62)
      if (centerFrame == null) throw new Error('Expected frame 62')
      const agreement = compareAsteroidsVisualWindow(
        decodeAsteroidsRamScene(centerFrame.ram),
        window
      )

      expect(agreement.missed).toEqual([])
      expect(agreement.matched).toBe(agreement.expected)
      expect(agreement.maxDistance).toBeLessThanOrEqual(1)
      expect(agreement.unmatchedCandidates).toEqual([])
    } finally {
      disposeALE(ale)
    }
  })

  test('replays every checked-in visual corpus case', async () => {
    const module = await loadALEModule()
    for (const corpusCase of visualCorpus.cases) {
      const ale = new module.ALEInterface()
      ale.setInt('random_seed', corpusCase.seed)
      ale.setInt('frame_skip', visualCorpus.ale.frameSkip)
      ale.setFloat(
        'repeat_action_probability',
        visualCorpus.ale.repeatActionProbability
      )
      ale.setBool('color_averaging', visualCorpus.ale.colorAveraging)
      loadAsteroidsROMQuietly(ale)
      try {
        ale.resetGame()
        const action = corpusAction(corpusCase.recipe)
        const wanted = new Set(corpusCase.frames.map(({ frame }) => frame))
        const lastFrame = Math.max(...wanted)
        const captures: Array<{
          frame: number
          rgb: Uint8ClampedArray
          ram: Uint8Array
        }> = []
        for (let frame = 1; frame <= lastFrame; frame++) {
          ale.act(action(frame))
          if (!wanted.has(frame)) continue
          const rgb = Uint8ClampedArray.from(ale.getScreenRGB())
          const fixture = corpusCase.frames.find(
            (capture) => capture.frame === frame
          )
          if (fixture == null) throw new Error(`Missing frame ${frame} fixture`)
          expect(screenSHA256(rgb), corpusCase.name).toBe(fixture.screenSHA256)
          expect(Array.from(ale.getRAM()), corpusCase.name).toEqual(fixture.ram)
          captures.push({ frame, rgb, ram: Uint8Array.from(ale.getRAM()) })
        }
        const center = captures[1]
        if (center == null)
          throw new Error(`Missing center for ${corpusCase.name}`)
        const window = detectAsteroidsVisualWindow(captures)
        expect(window, corpusCase.name).toEqual(corpusCase.visualWindow)
        const agreement = compareAsteroidsVisualWindow(
          decodeAsteroidsRamScene(center.ram),
          window
        )
        expect(agreement.missed, corpusCase.name).toEqual([])
        expect(agreement.matched, corpusCase.name).toBe(agreement.expected)
        expect(agreement.maxDistance, corpusCase.name).toBeLessThanOrEqual(7)
      } finally {
        disposeALE(ale)
      }
    }
  })
})

function blankScreen(): Uint8ClampedArray {
  return new Uint8ClampedArray(
    ASTEROIDS_SCREEN_WIDTH * ASTEROIDS_SCREEN_HEIGHT * 3
  )
}

function drawRectangle(
  rgb: Uint8ClampedArray,
  x: number,
  y: number,
  width: number,
  height: number,
  color: readonly [number, number, number]
): void {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      const offset = (row * ASTEROIDS_SCREEN_WIDTH + column) * 3
      rgb[offset] = color[0]
      rgb[offset + 1] = color[1]
      rgb[offset + 2] = color[2]
    }
  }
}

function corpusAction(recipe: string): (frame: number) => number {
  if (recipe === 'opening-fire') return (frame) => (frame === 31 ? 1 : 0)
  if (recipe === 'projectile-fire') return (frame) => (frame === 20 ? 1 : 0)
  if (recipe === 'vertical-wrap') {
    return (frame) => (frame <= 30 ? 0 : frame <= 100 ? 2 : 0)
  }
  if (recipe === 'random-2026') {
    let state = 123_456_789
    return () => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
      return state % 14
    }
  }
  throw new Error(`Unknown Asteroids visual corpus recipe: ${recipe}`)
}
