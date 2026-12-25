// Checks the public packages as an app gets them: packs each one, installs it in a temporary folder
// outside the repo, checks its types and runs it. Build first.
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const failures = []

/** Runs a command to its end, and records what it printed when it fails. */
function run(label, command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
  if (result.status === 0) return
  const output = `${result.stdout}${result.stderr}`.trim()
  failures.push(`${label} failed: ${result.error ?? output}`)
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/** The exports for use inside the repo that belong to the published ones. */
function sourceExports(published = {}) {
  const source = {}
  for (const [path, { types: _, ...targets }] of Object.entries(published)) {
    for (const [condition, file] of Object.entries(targets)) {
      targets[condition] = file.replace(/^\.\/dist\/(.*)\.js$/, './src/$1.ts')
    }
    source[path] = Object.keys(targets).length > 1 ? targets : targets.default
  }
  return source
}

function checkManifest(directory, manifest) {
  const expected = {
    name: `@neat-evolution/${directory}`,
    license: 'MIT',
    repository: {
      type: 'git',
      url: 'https://github.com/neat-evolution/neat-js.git',
      directory: `packages/${directory}`,
    },
    engines: { node: '>=24' },
  }
  for (const [key, value] of Object.entries(expected)) {
    if (JSON.stringify(manifest[key]) !== JSON.stringify(value)) {
      failures.push(`${directory}: ${key} must be ${JSON.stringify(value)}`)
    }
  }
  const { access, registry } = manifest.publishConfig ?? {}
  if (access !== 'public' || registry !== 'https://npm.pkg.github.com') {
    failures.push(`${directory}: publishConfig has the wrong registry`)
  }
  const source = sourceExports(manifest.publishConfig?.exports)
  if (JSON.stringify(manifest.exports) !== JSON.stringify(source)) {
    failures.push(`${directory}: exports and publishConfig.exports differ`)
  }
}

const manifests = new Map()
for (const file of globSync(join(repo, 'packages/*/package.json')).sort()) {
  const manifest = readJson(file)
  if (manifest.private === true) continue
  checkManifest(basename(dirname(file)), manifest)
  manifests.set(manifest.name, manifest)
}

const folder = realpathSync(mkdtempSync(join(tmpdir(), 'neat-packages-')))
try {
  const packed = join(folder, '%s.tgz')
  run(
    'pack',
    'yarn',
    ['workspaces', 'foreach', '-A', '--no-private', 'pack', '--out', packed],
    repo
  )

  // Each package gets a folder with only the dependencies that it declares, so one that forgot a
  // dependency does not find it.
  const home = (name) => join(folder, 'store', name, 'node_modules')
  const link = (modules, name) => {
    const target = manifests.has(name)
      ? join(home(name), name)
      : realpathSync(join(repo, 'node_modules', name))
    mkdirSync(dirname(join(modules, name)), { recursive: true })
    symlinkSync(target, join(modules, name))
  }
  const app = join(folder, 'app')
  const specifiers = []
  for (const name of manifests.keys()) {
    const target = join(home(name), name)
    mkdirSync(target, { recursive: true })
    const archive = join(folder, `${name.replace('/', '-')}.tgz`)
    run(`unpack ${name}`, 'tar', [
      '-xzf',
      archive,
      '-C',
      target,
      '--strip-components=1',
    ])
    const { dependencies = {}, exports } = readJson(
      join(target, 'package.json')
    )
    for (const dependency of Object.keys(dependencies)) {
      link(home(name), dependency)
    }
    link(join(app, 'node_modules'), name)
    for (const path of Object.keys(exports)) {
      specifiers.push(join(name, path))
    }
  }

  writeFileSync(join(app, 'package.json'), '{ "type": "module" }')
  writeFileSync(
    join(app, 'index.ts'),
    specifiers.map((name) => `import '${name}'\n`).join('')
  )
  run('import', process.execPath, ['index.ts'], app)

  link(join(app, 'node_modules'), '@types/node')
  const tsc = join(repo, 'node_modules/typescript/bin/tsc')
  for (const resolution of ['bundler', 'nodenext']) {
    const module = resolution === 'bundler' ? 'esnext' : 'nodenext'
    run(
      `types with ${resolution}`,
      process.execPath,
      `${tsc} --ignoreConfig --noEmit --strict --target es2024 --types node --module ${module} --moduleResolution ${resolution} index.ts`.split(
        ' '
      ),
      app
    )
  }

  // Loading a package does not call it, so also run an evolution.
  cpSync(join(import.meta.dirname, 'evolution.fixture.ts'), join(app, 'run.ts'))
  run('evolution', process.execPath, ['run.ts'], app)

  if (failures.length === 0) {
    console.log(
      `Checked ${manifests.size} packages and ${specifiers.length} exports.`
    )
  }
} finally {
  rmSync(folder, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`Package check failed (${failures.length}):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
}
