import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from 'vite-plus/test'

// These scripts are plain JavaScript, so only a run shows that they still fit the session.
test.each([
  ['profile-target.js', '--memorySummaryOutput'],
  ['perf-compare-target.js', '--output'],
])(
  '%s measures a run',
  (script, outputOption) => {
    const folder = mkdtempSync(join(tmpdir(), 'neat-js-profile-'))
    const output = join(folder, 'result.json')
    try {
      execFileSync(process.execPath, [
        fileURLToPath(new URL(`../scripts/${script}`, import.meta.url)),
        ...['--profileOutput', join(folder, 'run.cpuprofile')],
        ...[outputOption, output],
        ...['--method', 'NEAT', '--iterations', '1', '--threadCount', '1'],
      ])
      expect(JSON.parse(readFileSync(output, 'utf8')).config).toMatchObject({
        method: 'NEAT',
        iterations: 1,
        threadCount: 1,
      })
    } finally {
      rmSync(folder, { recursive: true })
    }
  },
  30_000
)
