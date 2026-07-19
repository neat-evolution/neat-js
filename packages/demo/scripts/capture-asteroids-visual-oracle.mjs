import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import {
  ASTEROIDS_SCREEN_WIDTH,
  decodeAsteroidsRamScene,
} from '../dist/esm/features/asteroids/AsteroidsRamScene.js'
import {
  ASTEROIDS_SCREEN_HEIGHT,
  compareAsteroidsVisualWindow,
  detectAsteroidsVisualWindow,
} from '../dist/esm/features/asteroids/AsteroidsVisualOracle.js'
import {
  disposeALE,
  loadALEModule,
} from '../dist/esm/features/asteroids/loadALE.js'

const outputDirectory = resolve(
  process.argv[2] ??
    fileURLToPath(
      new URL('../test/fixtures/asteroids-visual-oracle', import.meta.url)
    )
)
const cases = [
  {
    name: 'opening-flicker',
    recipe: 'opening-fire',
    seed: 1234,
    frames: [61, 62, 63],
    action: (frame) => (frame === 31 ? 1 : 0),
    purpose: 'Ship and asteroid sprites multiplexed across adjacent frames.',
  },
  {
    name: 'player-projectile',
    recipe: 'projectile-fire',
    seed: 1234,
    frames: [20, 21, 22],
    action: (frame) => (frame === 20 ? 1 : 0),
    purpose: 'A one-by-two player projectile separated from large blue bodies.',
  },
  {
    name: 'vertical-wrap',
    recipe: 'vertical-wrap',
    seed: 7,
    frames: [155, 156, 157],
    action: (frame) => (frame <= 30 ? 0 : frame <= 100 ? 2 : 0),
    purpose: 'Player position remains comparable through the toroidal Y seam.',
  },
  {
    name: 'scored-split',
    recipe: 'random-2026',
    seed: 2026,
    frames: [370, 371, 372],
    action: randomAction(123_456_789),
    purpose: 'A scored large-to-medium asteroid split.',
  },
  {
    name: 'life-loss',
    recipe: 'random-2026',
    seed: 2026,
    frames: [1683, 1684, 1685],
    action: randomAction(123_456_789),
    purpose: 'The ship disappears on the life-loss frame.',
  },
  {
    name: 'respawn',
    recipe: 'random-2026',
    seed: 2026,
    frames: [1942, 1943, 1944],
    action: randomAction(123_456_789),
    purpose: 'The ship reappears after the deterministic death trace.',
  },
]

const module = await loadALEModule()
await mkdir(outputDirectory, { recursive: true })
const manifestCases = []
for (const definition of cases) {
  const ale = new module.ALEInterface()
  ale.setInt('random_seed', definition.seed)
  ale.setInt('frame_skip', 1)
  ale.setFloat('repeat_action_probability', 0)
  ale.setBool('color_averaging', false)
  ale.loadROM('/roms/asteroids.bin')
  ale.setMode(0)
  ale.setDifficulty(0)
  ale.resetGame()
  const captures = []
  let totalReward = 0
  try {
    const lastFrame = Math.max(...definition.frames)
    for (let frame = 1; frame <= lastFrame; frame++) {
      totalReward += ale.act(definition.action(frame))
      if (!definition.frames.includes(frame)) continue
      captures.push({
        frame,
        lives: ale.lives(),
        totalReward,
        rgb: Uint8ClampedArray.from(ale.getScreenRGB()),
        ram: Uint8Array.from(ale.getRAM()),
      })
    }
  } finally {
    disposeALE(ale)
  }
  const window = detectAsteroidsVisualWindow(captures)
  const center = captures[1]
  if (center == null)
    throw new Error(`Expected center capture for ${definition.name}`)
  const scene = decodeAsteroidsRamScene(center.ram)
  const agreement = compareAsteroidsVisualWindow(scene, window)
  const composite = compositeFrames(captures.map(({ rgb }) => rgb))
  const overlay = Uint8Array.from(composite)
  for (const candidate of window.candidates) {
    for (const observation of candidate.observations) {
      drawBox(
        overlay,
        observation,
        candidate.kind === 'ship'
          ? [255, 0, 0]
          : candidate.kind === 'body'
            ? [0, 255, 255]
            : [255, 255, 0]
      )
    }
  }
  for (const capture of captures) {
    await writeFile(
      resolve(outputDirectory, `${definition.name}-frame-${capture.frame}.png`),
      encodePNG(capture.rgb)
    )
  }
  await writeFile(
    resolve(outputDirectory, `${definition.name}-composite.png`),
    encodePNG(composite)
  )
  await writeFile(
    resolve(outputDirectory, `${definition.name}-overlay.png`),
    encodePNG(overlay)
  )
  manifestCases.push({
    name: definition.name,
    recipe: definition.recipe,
    purpose: definition.purpose,
    seed: definition.seed,
    frames: captures.map((capture) => ({
      frame: capture.frame,
      lives: capture.lives,
      totalReward: capture.totalReward,
      screenSHA256: sha256(capture.rgb),
      ram: Array.from(capture.ram),
    })),
    centerScene: scene,
    visualWindow: window,
    agreement: {
      expected: agreement.expected,
      matched: agreement.matched,
      missed: agreement.missed,
      meanDistance: agreement.meanDistance,
      maxDistance: agreement.maxDistance,
      unmatchedCandidates: agreement.unmatchedCandidates,
    },
  })
}

await writeFile(
  resolve(outputDirectory, 'corpus.json'),
  `${JSON.stringify(
    {
      schema: 'asteroids-visual-oracle-corpus-v1',
      reviewed: '2026-07-19',
      source: {
        implementation:
          'packages/demo/src/features/asteroids/AsteroidsVisualOracle.ts',
        ocAtari: {
          sha: '99c874675df6b76a33a80b57776c123fbcd051af',
          url: 'https://github.com/k4ntz/OC_Atari/blob/master/ocatari/vision/asteroids.py',
          license: 'MIT',
        },
      },
      ale: {
        rom: 'asteroids.bin',
        mode: 0,
        frameSkip: 1,
        repeatActionProbability: 0,
        colorAveraging: false,
        difficulty: 0,
        width: ASTEROIDS_SCREEN_WIDTH,
        height: ASTEROIDS_SCREEN_HEIGHT,
      },
      cases: manifestCases,
    },
    null,
    2
  )}\n`
)

function randomAction(initialState) {
  let state = initialState
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return state % 14
  }
}

function compositeFrames(frames) {
  const first = frames[0]
  if (first == null) throw new Error('Expected at least one screen frame')
  const composite = Uint8Array.from(first)
  for (const frame of frames.slice(1)) {
    for (let index = 0; index < composite.length; index++) {
      composite[index] = Math.max(composite[index], frame[index] ?? 0)
    }
  }
  return composite
}

function drawBox(rgb, box, color) {
  for (let x = box.x; x < box.x + box.width; x++) {
    setPixel(rgb, x, box.y, color)
    setPixel(rgb, x, box.y + box.height - 1, color)
  }
  for (let y = box.y; y < box.y + box.height; y++) {
    setPixel(rgb, box.x, y, color)
    setPixel(rgb, box.x + box.width - 1, y, color)
  }
}

function setPixel(rgb, x, y, color) {
  if (
    x < 0 ||
    x >= ASTEROIDS_SCREEN_WIDTH ||
    y < 0 ||
    y >= ASTEROIDS_SCREEN_HEIGHT
  )
    return
  const offset = (y * ASTEROIDS_SCREEN_WIDTH + x) * 3
  rgb[offset] = color[0]
  rgb[offset + 1] = color[1]
  rgb[offset + 2] = color[2]
}

function encodePNG(rgb) {
  const scanlines = Buffer.alloc(
    ASTEROIDS_SCREEN_HEIGHT * (ASTEROIDS_SCREEN_WIDTH * 3 + 1)
  )
  for (let y = 0; y < ASTEROIDS_SCREEN_HEIGHT; y++) {
    const target = y * (ASTEROIDS_SCREEN_WIDTH * 3 + 1)
    scanlines[target] = 0
    Buffer.from(
      rgb.buffer,
      rgb.byteOffset + y * ASTEROIDS_SCREEN_WIDTH * 3,
      ASTEROIDS_SCREEN_WIDTH * 3
    ).copy(scanlines, target + 1)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(ASTEROIDS_SCREEN_WIDTH, 0)
  header.writeUInt32BE(ASTEROIDS_SCREEN_HEIGHT, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii')
  const chunk = Buffer.alloc(data.length + 12)
  chunk.writeUInt32BE(data.length, 0)
  typeBytes.copy(chunk, 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), data.length + 8)
  return chunk
}

function crc32(data) {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}
