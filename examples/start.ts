// Opens an example for a person: yarn example vite
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { type Example, installExamples, serve } from './test/app.ts'

const example = (process.argv[2] ?? 'vite') as Example
const folder = mkdtempSync(join(tmpdir(), 'neat-examples-'))
process.once('exit', () => rmSync(folder, { recursive: true, force: true }))

console.log('Packing the packages and installing the example…')
installExamples(folder)
const app = await serve(folder, example, 'dev')
console.log(`${app.url} (Ctrl+C stops it)`)
process.once('SIGINT', async () => {
  await app.close()
  process.exit()
})
