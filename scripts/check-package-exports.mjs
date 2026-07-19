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
  const result = spawnSync(process.execPath, args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    fail(
      `${specifier} ${condition} smoke failed: ${(result.stderr || result.stdout).trim()}`
    )
  }
}

async function smokeOptimizerState() {
  try {
    const { createOptimizer, restoreOptimizer } = await import(
      '@neat-evolution/optimizer'
    )
    const parameters = [
      {
        ownerId: { kind: 'direct-genome' },
        parameterId: {
          kind: 'link-weight',
          fromNodeKey: 1,
          toNodeKey: 2,
        },
        value: 0.5,
      },
    ]
    const gradients = parameters.map((parameter) => ({
      ...parameter,
      value: 0.25,
    }))
    const target = {
      getOwnedParameters: () => parameters,
      getOwnedGradients: () => gradients,
      applyOwnedGradients: () => {},
      zeroGradients: () => {},
    }
    const original = createOptimizer({ kind: 'adam', learningRate: 0.01 })
    original.update(target)
    const version2 = original.toJSON()
    const restoredVersion2 = restoreOptimizer(version2)
    original.update(target)
    restoredVersion2.update(target)
    if (
      JSON.stringify(original.toJSON()) !==
      JSON.stringify(restoredVersion2.toJSON())
    ) {
      fail('@neat-evolution/optimizer version-2 continuation smoke diverged')
    }

    const version1 = structuredClone(version2)
    version1.version = 1
    for (const slot of version1.slots) delete slot.updateStep
    const migrated = restoreOptimizer(version1).toJSON()
    if (migrated.version !== 2 || migrated.config.kind !== 'adam') {
      fail('@neat-evolution/optimizer version-1 migration smoke failed')
    }
  } catch (error) {
    fail(
      `@neat-evolution/optimizer built-state smoke failed: ${error instanceof Error ? error.message : String(error)}`
    )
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
    if (/Script$/u.test(exportName)) continue
    smokeEntryPoint(manifest.name, exportName, 'import')
    smokeEntryPoint(manifest.name, exportName, 'require')
  }

  console.log(`verified ${manifest.name} (ESM + CJS)`)
}

await smokeOptimizerState()

if (failures.length > 0) {
  console.error(`\nPackage export verification failed (${failures.length}):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log(
    `\nVerified ${packageCount} public packages and ${exportCount} export paths.`
  )
}
