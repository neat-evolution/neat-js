import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { UserConfig } from 'vite-plus'
import type { UserConfig as PackConfig } from 'vite-plus/pack'

const shared: PackConfig = {
  root: 'src',
  unbundle: true,
  platform: 'node',
  target: 'node20',
  sourcemap: true,
  dts: true,
  report: false,
  logLevel: 'warn',
  failOnWarn: true,
  // Printed on every build: the TypeScript 7 declaration generator calls itself experimental.
  suppressWarnings: 'TypeScript Go is experimental',
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
}

/**
 * Makes `import x from 'dep'` work in CommonJS when `dep` is an ES module, such as quick-lru.
 * Rolldown marks its import helper with `1`, which means "the default is the whole module", as if
 * every dependency were CommonJS. Without the mark, the helper takes the real default export.
 */
const requiredDefaultImports = {
  name: 'required-default-imports',
  renderChunk: (code: string) => ({
    code: code.replaceAll(/(__toESM\(\w+), 1\)/g, '$1)'),
    map: null,
  }),
}

/** ES modules only, in `dist/esm`: one output file per source file. */
export function esmBuild(entry: string[]): PackConfig {
  return { ...shared, entry, format: 'esm', outDir: 'dist/esm' }
}

/**
 * The build of every published package: `dist/esm` and `dist/cjs`, each with its own
 * declarations. Files are called `.js` in both, because the worker packages find their worker
 * script by URL, next to the file that starts it.
 */
export function libraryBuild(entry: string[]): PackConfig[] {
  return [
    esmBuild(entry),
    {
      ...shared,
      entry,
      format: 'cjs',
      outDir: 'dist/cjs',
      plugins: [requiredDefaultImports],
      hooks: {
        // The packages are ES modules, so the CommonJS folder has to say what it holds.
        'build:done': async ({ options }) => {
          await writeFile(
            join(options.outDir, 'package.json'),
            '{ "type": "commonjs" }\n'
          )
        },
      },
    },
  ]
}

const scope = '@neat-evolution/'

/** The workspace packages that `name` depends on, directly or through another package. */
function workspaceDependencies(name: string, found = new Set<string>()) {
  const manifest = JSON.parse(
    readFileSync(
      join(import.meta.dirname, 'packages', name, 'package.json'),
      'utf8'
    )
  ) as Record<string, Record<string, string> | undefined>
  for (const dependency of Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  })) {
    const dependencyName = dependency.slice(scope.length)
    if (dependency.startsWith(scope) && !found.has(dependencyName)) {
      found.add(dependencyName)
      workspaceDependencies(dependencyName, found)
    }
  }
  return found
}

/**
 * The `pack` task of the package in `packages/<name>`: builds its workspace dependencies, then
 * the package, and replays the last build when nothing changed.
 *
 * The inputs are listed because the automatic ones miss what the TypeScript compiler reads. A
 * changed type in a dependency then left old declarations here.
 */
export function packTasks(name: string): NonNullable<UserConfig['run']> {
  const workspace = (pattern: string) => ({
    pattern,
    base: 'workspace' as const,
  })
  return {
    tasks: {
      pack: {
        command: 'vp pack',
        dependsOn: [
          {
            task: 'pack',
            from: ['dependencies', 'devDependencies', 'peerDependencies'],
          },
        ],
        cache: {
          input: [
            'src/**',
            'package.json',
            'tsconfig.json',
            'vite.config.ts',
            ...['pack.config.ts', 'tsconfig.base.json', 'yarn.lock'].map(
              workspace
            ),
            ...[...workspaceDependencies(name)].map((dependency) =>
              workspace(`packages/${dependency}/dist/**/*.d.ts`)
            ),
          ],
          output: ['dist/**'],
        },
      },
    },
  }
}
