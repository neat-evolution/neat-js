import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import {
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_PLAYFIELD_TOP,
  ASTEROIDS_SCREEN_WIDTH,
  AsteroidsRamSceneEncoder,
  decodeAsteroidsRamScene,
} from '../dist/esm/features/asteroids/AsteroidsRamScene.js'
import {
  disposeALE,
  loadALEModule,
} from '../dist/esm/features/asteroids/loadALE.js'

const outputDirectory = resolve(
  process.argv[2] ??
    fileURLToPath(
      new URL('../test/fixtures/asteroids-ram-scene', import.meta.url)
    )
)
const module = await loadALEModule()
const ale = new module.ALEInterface()
const captures = []
let totalReward = 0

ale.setInt('random_seed', 1234)
ale.setInt('frame_skip', 1)
ale.setFloat('repeat_action_probability', 0)
ale.setBool('color_averaging', false)
ale.loadROM('/roms/asteroids.bin')
ale.setMode(0)
ale.setDifficulty(0)
ale.resetGame()

try {
  for (let frame = 0; frame < 30; frame++) totalReward += ale.act(0)
  totalReward += ale.act(1)
  for (let frame = 0; frame < 30; frame++) totalReward += ale.act(0)
  captures.push(capture(ale, totalReward))
  totalReward += ale.act(0)
  captures.push(capture(ale, totalReward))
  totalReward += ale.act(0)
  captures.push(capture(ale, totalReward))
} finally {
  disposeALE(ale)
}

await mkdir(outputDirectory, { recursive: true })
for (const capture of captures) {
  await writeFile(
    resolve(outputDirectory, `frame-${capture.frame}.png`),
    encodePNG(capture.width, capture.height, capture.rgb)
  )
}

const composite = compositeFrames(
  captures.slice(0, 2).map((capture) => capture.rgb)
)
const overlay = Uint8Array.from(composite)
const compositeScene = captures[1]?.scene
if (compositeScene == null)
  throw new Error('Expected an Asteroids scene capture')
if (compositeScene.player != null)
  drawEntity(overlay, compositeScene.player, [255, 0, 0])
for (const asteroid of compositeScene.asteroids) {
  drawEntity(overlay, asteroid, [0, 255, 255])
}
for (const missile of compositeScene.playerMissiles) {
  drawEntity(overlay, missile, [255, 255, 0])
}
await writeFile(
  resolve(outputDirectory, 'frame-61-62-composite.png'),
  encodePNG(ASTEROIDS_SCREEN_WIDTH, 210, composite)
)
await writeFile(
  resolve(outputDirectory, 'frame-61-62-overlay.png'),
  encodePNG(ASTEROIDS_SCREEN_WIDTH, 210, overlay)
)

const encoder = new AsteroidsRamSceneEncoder()
const trace = {
  schema: 'asteroids-ram-scene-validation-v2',
  reviewed: '2026-07-18',
  sources: {
    atariARI: {
      sha: '4104ee9c4840e201b94de356d11697ac8bda4521',
      url: 'https://github.com/mila-iqia/atari-representation-learning/blob/master/atariari/benchmark/ram_annotations.py',
    },
    ocAtari: {
      sha: '79198ff30277ae0420502673d3fe22800a4858ef',
      url: 'https://github.com/k4ntz/OC_Atari/blob/master/ocatari/ram/asteroids.py',
    },
    disassembly: {
      url: 'https://computerarcheology.com/Atari2600/Asteroids/Code.html',
    },
  },
  ale: {
    rom: 'asteroids.bin',
    mode: 0,
    difficulty: 0,
    randomSeed: 1234,
    frameSkip: 1,
    repeatActionProbability: 0,
    colorAveraging: false,
    width: ASTEROIDS_SCREEN_WIDTH,
    height: 210,
    playfieldTop: ASTEROIDS_PLAYFIELD_TOP,
    playfieldHeight: ASTEROIDS_PLAYFIELD_HEIGHT,
  },
  actions: [
    { action: 0, count: 30, meaning: 'NOOP' },
    { action: 1, count: 1, meaning: 'FIRE/start' },
    { action: 0, count: 32, meaning: 'NOOP' },
  ],
  note: 'The TIA multiplexes the ship and asteroid sprites across adjacent frames. The composite is the independent visual oracle.',
  captures: captures.map((capture) => ({
    frame: capture.frame,
    lives: capture.lives,
    totalReward: capture.totalReward,
    screenSHA256: sha256(capture.rgb),
    ram: Array.from(capture.ram),
    scene: capture.scene,
    observation: Array.from(encoder.encode(capture.ram), (value) =>
      Number(value.toFixed(12))
    ),
  })),
}
await writeFile(
  resolve(outputDirectory, 'trace.json'),
  `${JSON.stringify(trace, null, 2)}\n`
)

function capture(ale, reward) {
  const ram = Uint8Array.from(ale.getRAM())
  return {
    frame: ale.getFrameNumber(),
    lives: ale.lives(),
    totalReward: reward,
    width: ale.getScreenWidth(),
    height: ale.getScreenHeight(),
    rgb: Uint8Array.from(ale.getScreenRGB()),
    ram,
    scene: decodeAsteroidsRamScene(ram),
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

function drawEntity(rgb, entity, color) {
  const centerX = Math.round(entity.centerX)
  const centerY = Math.round(entity.centerY)
  for (let offset = -4; offset <= 4; offset++) {
    setPixel(rgb, centerX + offset, centerY, color)
    setPixel(rgb, centerX, centerY + offset, color)
  }
  for (let x = entity.x; x < entity.x + entity.width; x++) {
    setPixel(rgb, x, entity.y, color)
    setPixel(rgb, x, entity.y + entity.height - 1, color)
  }
  for (let y = entity.y; y < entity.y + entity.height; y++) {
    setPixel(rgb, entity.x, y, color)
    setPixel(rgb, entity.x + entity.width - 1, y, color)
  }
}

function setPixel(rgb, x, y, color) {
  const wrappedX =
    ((x % ASTEROIDS_SCREEN_WIDTH) + ASTEROIDS_SCREEN_WIDTH) %
    ASTEROIDS_SCREEN_WIDTH
  if (y < 0 || y >= 210) return
  const offset = (y * ASTEROIDS_SCREEN_WIDTH + wrappedX) * 3
  rgb[offset] = color[0]
  rgb[offset + 1] = color[1]
  rgb[offset + 2] = color[2]
}

function encodePNG(width, height, rgb) {
  const scanlines = Buffer.alloc(height * (width * 3 + 1))
  for (let y = 0; y < height; y++) {
    const target = y * (width * 3 + 1)
    scanlines[target] = 0
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(
      scanlines,
      target + 1
    )
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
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
