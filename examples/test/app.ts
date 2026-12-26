import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

const repo = resolve(import.meta.dirname, '../..')
const examples = join(repo, 'examples')

export type Example = 'astro' | 'game' | 'vite'
export type Mode = 'dev' | 'build'

/** The files that start each tool. Without a shell in between, a server can be stopped. */
const tools = {
  astro: 'astro/bin/astro.mjs',
  game: 'vite/bin/vite.js',
  vite: 'vite/bin/vite.js',
}

/**
 * Installs the examples as an app would: from packed packages, not from links to the workspaces,
 * because Vite does not pre-bundle a linked package. The folder must be outside the repo, or a
 * package that forgot a dependency would still find it there.
 */
export function installExamples(folder: string): void {
  for (const name of ['astro', 'game', 'vite', 'package.json', 'yarn.lock']) {
    cpSync(join(examples, name), join(folder, name), { recursive: true })
  }
  // It has the minimum age of a new dependency.
  cpSync(join(repo, '.yarnrc.yml'), join(folder, '.yarnrc.yml'))

  mkdirSync(join(folder, 'packed'))
  yarn(repo, [
    'workspaces',
    'foreach',
    '--all',
    '--no-private',
    'pack',
    '--out',
    join(folder, 'packed', '%s.tgz'),
  ])
  const manifest = readJson(join(folder, 'package.json'))
  const resolutions: Record<string, string> = {}
  for (const file of readdirSync(join(folder, 'packed'))) {
    const name = file.replace(
      /^@neat-evolution-(.*)\.tgz$/,
      '@neat-evolution/$1'
    )
    resolutions[name] = `file:${join(folder, 'packed', file)}`
  }
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({ ...manifest, resolutions })
  )
  yarn(folder, ['install'])
  checkLockfile(join(folder, 'yarn.lock'))
}

/** Checks an example against the types in the packed packages. */
export function checkTypes(folder: string, example: Example): void {
  const tsc = join(repo, 'node_modules/typescript/bin/tsc')
  run(process.execPath, [tsc, '--project', join(folder, example)], repo)
}

/** The lockfile in the repo has everything except this library, which changes with every build. */
function checkLockfile(installed: string): void {
  const committed = join(examples, 'yarn.lock')
  const locked = readFileSync(installed, 'utf8')
    .split('\n\n')
    .filter((entry) => !entry.startsWith('"@neat-evolution/'))
    .join('\n\n')
  if (locked === readFileSync(committed, 'utf8')) return
  if (process.env['CI'] != null) {
    throw new Error(
      'examples/yarn.lock is old. Run yarn test:browser and commit it.'
    )
  }
  writeFileSync(committed, locked)
  console.warn('Updated examples/yarn.lock. Commit it.')
}

/** Starts a development server that never ran before, or builds the example and serves that. */
export async function serve(folder: string, example: Example, mode: Mode) {
  const cwd = join(folder, example)
  const tool = join(folder, 'node_modules', tools[example])
  rmSync(join(cwd, 'node_modules/.vite'), { recursive: true, force: true })
  if (mode === 'build') {
    run(process.execPath, [tool, 'build'], cwd)
  }
  const port = await freePort()
  const command = mode === 'dev' ? 'dev' : 'preview'
  const server = spawn(
    process.execPath,
    [tool, command, '--host', '127.0.0.1', '--port', String(port)],
    { cwd, env: appEnv(), stdio: ['ignore', 'pipe', 'pipe'] }
  )
  let output = ''
  server.stdout.on('data', (data) => (output += data))
  server.stderr.on('data', (data) => (output += data))
  const url = `http://127.0.0.1:${port}/`
  // Wait for the address in the output. Asking the server for the page would warm it up before the
  // browser comes, and a connection may reach a socket that only tests if the port is free.
  while (!stripVTControlCharacters(output).includes(url)) {
    if (server.exitCode != null) throw new Error(`No server: ${output}`)
    await setTimeout(50)
  }
  return { url, output: () => output, close: () => close(server) }
}

async function close(server: ChildProcess): Promise<void> {
  if (server.exitCode != null) return
  server.kill()
  await once(server, 'exit')
}

/** What a person has in a terminal, without the settings of the test runner. */
function appEnv(): NodeJS.ProcessEnv {
  const { NODE_ENV: _, VITEST: __, ...env } = process.env
  return {
    ...env,
    ASTRO_TELEMETRY_DISABLED: '1',
    // Without these, Astro leaves its server behind when an AI agent runs the test.
    ASTRO_DEV_BACKGROUND: '0',
    ASTRO_PREVIEW_BACKGROUND: '0',
  }
}

function yarn(cwd: string, args: string[]): void {
  run('yarn', args, cwd, {
    YARN_ENABLE_GLOBAL_CACHE: 'true',
    YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
    YARN_IGNORE_PATH: '1',
  })
}

/** Runs a command to its end. When it fails, the error has what it printed. */
function run(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv = {}
): void {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    cwd,
    env: { ...appEnv(), ...env },
    encoding: 'utf8',
  })
  if (error != null) throw error
  if (status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed\n${stdout}\n${stderr}`)
  }
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8'))
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (address == null || typeof address === 'string') {
    throw new Error('No free port')
  }
  return address.port
}
