import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { UserConfig } from 'vite-plus'
import type { UserConfig as PackConfig } from 'vite-plus/pack'

/** The build of a package: ES modules in `dist`, one file and its types per source file. */
export function packConfig(entry: string[]): PackConfig {
  return {
    entry,
    root: 'src',
    unbundle: true,
    platform: 'node',
    target: 'node24',
    fixedExtension: false,
    sourcemap: true,
    dts: true,
    report: false,
    logLevel: 'warn',
    failOnWarn: true,
    // Printed on every build: the TypeScript 7 declaration generator calls itself experimental.
    suppressWarnings: 'TypeScript Go is experimental',
  }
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
