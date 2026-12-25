import type { UserConfig } from 'vite-plus/pack'

/** The build of a package: ES modules in `dist`, one file and its types per source file. */
export function packConfig(entry: string[]): UserConfig {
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
