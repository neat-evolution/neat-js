import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagesRoot = join(repositoryRoot, 'packages')
const expectedRepository = 'https://github.com/neat-evolution/neat-js.git'
const failures = []

function fail(message) {
  failures.push(message)
}

function readJson(pathname) {
  return JSON.parse(readFileSync(pathname, 'utf8'))
}

function collectTargets(value, targets = []) {
  if (typeof value === 'string') {
    targets.push(value)
    return targets
  }
  if (value == null || typeof value !== 'object') return targets
  for (const nested of Object.values(value)) collectTargets(nested, targets)
  return targets
}

function packageSpecifier(name, exportName) {
  return exportName === '.' ? name : `${name}${exportName.slice(1)}`
}

function smokeEntryPoint(name, exportName, condition) {
  const specifier = packageSpecifier(name, exportName)
  const source =
    condition === 'import'
      ? `await import(${JSON.stringify(specifier)})`
      : `require(${JSON.stringify(specifier)})`
  const args =
    condition === 'import'
      ? ['--input-type=module', '--eval', source]
      : ['--eval', source]
  runNode(`${specifier} ${condition}`, args)
}

function runNode(label, args) {
  const result = spawnSync(process.execPath, args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    fail(`${label} smoke failed: ${(result.stderr || result.stdout).trim()}`)
  }
}

const workspaceDirectories = readdirSync(packagesRoot)
  .map((name) => join(packagesRoot, name))
  .filter((pathname) => existsSync(join(pathname, 'package.json')))
  .sort()

let packageCount = 0
let exportCount = 0

for (const packageDirectory of workspaceDirectories) {
  const manifest = readJson(join(packageDirectory, 'package.json'))
  if (manifest.private === true) continue
  packageCount++

  const directoryName = relative(packagesRoot, packageDirectory)
  const expectedName = `@neat-evolution/${directoryName}`
  if (manifest.name !== expectedName) {
    fail(`${directoryName} is named ${manifest.name}; expected ${expectedName}`)
  }
  if (manifest.license !== 'MIT') fail(`${manifest.name} must declare MIT`)
  if (manifest.repository?.url !== expectedRepository) {
    fail(`${manifest.name} has an incorrect repository URL`)
  }
  if (manifest.repository?.directory !== `packages/${directoryName}`) {
    fail(`${manifest.name} has an incorrect repository directory`)
  }
  if (manifest.publishConfig?.access !== 'public') {
    fail(`${manifest.name} must publish with public access`)
  }
  if (manifest.publishConfig?.registry !== 'https://npm.pkg.github.com') {
    fail(`${manifest.name} has an incorrect publish registry`)
  }
  if (!Array.isArray(manifest.files) || !manifest.files.includes('dist/**/*')) {
    fail(`${manifest.name} must include dist/**/* in its published files`)
  }

  const targets = collectTargets(manifest.exports)
  exportCount += Object.keys(manifest.exports ?? {}).length
  for (const target of targets) {
    if (!existsSync(join(packageDirectory, target))) {
      fail(`${manifest.name} export target is missing: ${target}`)
    }
  }
  for (const legacyTarget of [manifest.main, manifest.module, manifest.types]) {
    if (
      typeof legacyTarget === 'string' &&
      !existsSync(join(packageDirectory, legacyTarget))
    ) {
      fail(`${manifest.name} legacy entry is missing: ${legacyTarget}`)
    }
  }

  for (const exportName of Object.keys(manifest.exports ?? {})) {
    if (exportName.endsWith('Script')) continue
    smokeEntryPoint(manifest.name, exportName, 'import')
    smokeEntryPoint(manifest.name, exportName, 'require')
  }

  console.log(`verified ${manifest.name} (ESM + CJS)`)
}

// Loading a package does not call it, so also run an evolution
const evolutionScript = join(import.meta.dirname, 'run-built-evolution.mjs')
for (const condition of ['import', 'require']) {
  runNode(`evolution ${condition}`, [evolutionScript, condition])
}

if (failures.length > 0) {
  console.error(`\nPackage export verification failed (${failures.length}):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log(
    `\nVerified ${packageCount} public packages and ${exportCount} export paths.`
  )
}
