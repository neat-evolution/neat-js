import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { type Browser, chromium, type Page } from 'playwright-core'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vite-plus/test'

import {
  checkTypes,
  type Example,
  installExamples,
  type Mode,
  serve,
} from './app.ts'

let folder: string
let browser: Browser

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'neat-examples-'))
  installExamples(folder)
  browser = await chromium.launch()
})

afterAll(async () => {
  await browser?.close()
  if (folder != null) rmSync(folder, { recursive: true, force: true })
})

test.each<Example>(['astro', 'game', 'vite'])(
  'the %s example type-checks',
  (example) => {
    expect(() => checkTypes(folder, example)).not.toThrow()
  }
)

describe.each<Mode>(['dev', 'build'])('%s', (mode) => {
  let app: Awaited<ReturnType<typeof serve>>
  let page: Page
  let problems: string[]
  let loads: number
  let workers: Set<string>

  const open = async (example: Example) => {
    app = await serve(folder, example, mode)
    await page.goto(app.url)
  }

  beforeEach(async () => {
    problems = []
    loads = 0
    workers = new Set()
    page = await browser.newPage()
    page.on('load', () => loads++)
    page.on('worker', (worker) => workers.add(new URL(worker.url()).pathname))
    page.on('pageerror', (error) => problems.push(String(error)))
    page.on('requestfailed', (request) => problems.push(request.url()))
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) {
        problems.push(message.text())
      }
    })
    // Two workers are enough here, whatever the machine has.
    const setCores =
      'Object.defineProperty(navigator, "hardwareConcurrency", { value: 3 });'
    await page.addInitScript(setCores)
    // A worker has a navigator of its own. In a module, only an import runs before other imports.
    await page.route(/population\.worker/, async (route) => {
      const response = await route.fetch()
      const first =
        mode === 'dev'
          ? `import 'data:text/javascript,${encodeURIComponent(setCores)}'`
          : setCores
      const body = `${first}\n${await response.text()}`
      await route.fulfill({ response, body })
    })
  })

  afterEach(async () => {
    await page.close()
    await app.close()
  })

  test('the Vite example trains, stops, and goes on after a reload', async () => {
    const generation = async (): Promise<number> => {
      const status = await page.locator('#status').textContent()
      return Number(status?.match(/^Generation (\d+),/)?.[1] ?? 0)
    }
    const trainUntil = async (target: number) => {
      await page.click('#start')
      await expect.poll(generation, { timeout: 60_000 }).toBeGreaterThan(target)
      await page.click('#stop')
      await page.locator('#start:enabled').waitFor()
      expect(page.workers()).toEqual([])
      return generation()
    }

    await open('vite')
    expect(await page.locator('#status').textContent()).toBe(
      'Nothing saved yet'
    )
    const stopped = await trainUntil(5)
    expect(loads).toBe(1)

    await page.reload()
    expect(await generation()).toBe(stopped)
    expect(await trainUntil(stopped + 5)).toBeGreaterThan(stopped + 5)
    expect(loads).toBe(2)

    await page.evaluate(() => localStorage.setItem('xor-run', '{"version":1}'))
    await page.reload()
    expect(await page.locator('#status').textContent()).toMatch(/version/)
    await trainUntil(0)

    expect(problems).toEqual([])
  })

  test('three populations train behind a game, in workers of a worker', async () => {
    await open('game')
    const generations = async () => {
      const texts = await page.locator('p[id]').allTextContents()
      return texts.map((text) =>
        Number(/generation (\d+),/.exec(text)?.[1] ?? 0)
      )
    }
    const least = async () => Math.min(...(await generations()))
    await expect.poll(least, { timeout: 60_000 }).toBeGreaterThan(10)
    // The population worker, and the two that it started.
    expect(page.workers()).toHaveLength(3)

    await page.click('#stop')
    const stopped = await generations()
    await page.waitForTimeout(500)
    expect(await generations()).toEqual(stopped)
    expect(page.workers()).toEqual([])
    expect(loads).toBe(1)
    expect(problems).toEqual([])
  })

  test('two features with the same file names train on one page', async () => {
    await open('astro')
    const done = (id: string) => page.locator(id, { hasText: 'finished' })
    await done('#xor').waitFor({ timeout: 60_000 })
    await done('#majority').waitFor({ timeout: 60_000 })

    expect(await page.locator('#xor').textContent()).toBe(
      'neat generation 10, finished'
    )
    expect(await page.locator('#majority').textContent()).toBe(
      'hyperneat generation 10, finished'
    )
    expect(workers.size).toBe(2)

    // A dependency that Vite finds late makes the page load again.
    await page.waitForTimeout(2000)
    expect(loads).toBe(1)
    expect(problems).toEqual([])
  })
})

test('worker files have no code of the page or its framework', () => {
  const files = join(folder, 'astro/dist/_astro')
  const read = (test: RegExp) =>
    readdirSync(files)
      .filter((file) => file.endsWith('.js') && test.test(file))
      .map((file) => readFileSync(join(files, file), 'utf8'))

  // Solid draws with document.createElement() and the like, and each component has this text.
  const pageCode = /\bdocument\.|Not started yet/
  expect(read(/^(?!train\.worker)/).join()).toMatch(pageCode)
  const workerFiles = read(/^train\.worker/)
  expect(workerFiles).toHaveLength(2)
  for (const code of workerFiles) {
    expect(code.match(pageCode)?.[0]).toBeUndefined()
  }
})
