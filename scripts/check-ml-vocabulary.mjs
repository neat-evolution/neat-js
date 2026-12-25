import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const sourceRoots = ['apps', 'packages', 'scripts']
const ignoredDirectories = new Set([
  '.turbo',
  'coverage',
  'dist',
  'node_modules',
])
const checkedExtensions = new Set([
  '.cjs',
  '.js',
  '.json',
  '.mjs',
  '.mts',
  '.ts',
  '.tsx',
])
const removedStatsPackage = `@neat-evolution/${'stats'}`
const forbiddenPatterns = [
  {
    label: `removed package specifier ${removedStatsPackage}`,
    pattern: new RegExp(removedStatsPackage.replace('/', '\\/'), 'u'),
  },
  {
    label: 'MetricSink field named stats',
    pattern: /\bstats\s*\??:\s*(?:import\([^)]*\)\.)?MetricSink\b/u,
  },
  {
    label: 'evaluation context stats field',
    pattern: /\bcontext\??\.stats\b/u,
  },
  {
    label: 'training options stats field',
    pattern: /\boptions\.stats\b/u,
  },
]

const failures = []

function checkFile(pathname) {
  const contents = readFileSync(pathname, 'utf8')
  for (const { label, pattern } of forbiddenPatterns) {
    if (pattern.test(contents)) {
      failures.push(`${relative(repositoryRoot, pathname)}: ${label}`)
    }
  }
}

function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) walk(join(directory, entry.name))
      continue
    }
    if (entry.isFile() && checkedExtensions.has(extname(entry.name))) {
      checkFile(join(directory, entry.name))
    }
  }
}

for (const sourceRoot of sourceRoots) walk(join(repositoryRoot, sourceRoot))
checkFile(join(repositoryRoot, 'package.json'))

if (failures.length > 0) {
  console.error('Machine-learning vocabulary check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log('Machine-learning vocabulary check passed.')
}
