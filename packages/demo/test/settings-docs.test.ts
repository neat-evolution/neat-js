import { readFileSync } from 'node:fs'

import { defaultNEATConfigOptions } from '@neat-evolution/core'
import { defaultCPPNGenomeOptions } from '@neat-evolution/cppn'
import { defaultDESHyperNEATGenomeOptions } from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import { defaultNEATGenomeOptions } from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'

const page = readFileSync(
  new URL('../../../docs/settings.md', import.meta.url),
  'utf8'
)

/** The first two columns of the tables under a heading: the name and the default. */
function readTable(heading: string): Record<string, string> {
  const [, section = ''] = page.split(`\n### ${heading}\n`)
  const [own = ''] = section.split(/\n##+ /)
  const rows = own.matchAll(/^\| `(\w+)` +\| (.+?) +\|/gm)
  return Object.fromEntries(
    Array.from(rows, ([, name, value]) => [name, value?.replace(/[`']/g, '')])
  )
}

const print = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : Array.isArray(value) && value.length > 8
      ? `${value.length} functions`
      : JSON.stringify(value)

/** The defaults, without those that another table on the page has. */
function printDefaults(own: object, shared: object = {}) {
  return Object.fromEntries(
    Object.entries(own)
      .filter(([name]) => !(name in shared))
      .map(([name, value]) => [name, print(value)])
  )
}

describe('docs/settings.md has every setting with its default', () => {
  test.each([
    ['Mutation: `config`', defaultNEATConfigOptions, {}],
    ['Population: `population`', defaultPopulationOptions, {}],
    ['NEAT', defaultNEATGenomeOptions, {}],
    ['CPPN', defaultCPPNGenomeOptions, {}],
    ['HyperNEAT', defaultHyperNEATGenomeOptions, defaultCPPNGenomeOptions],
    ['ES-HyperNEAT', defaultESHyperNEATGenomeOptions, defaultCPPNGenomeOptions],
    [
      'DES-HyperNEAT',
      defaultDESHyperNEATGenomeOptions,
      defaultESHyperNEATGenomeOptions,
    ],
    ['The plain loop: `evolve()`', defaultEvolutionOptions, {}],
  ])('%s', (heading, own, shared) => {
    expect(readTable(heading)).toMatchObject(printDefaults(own, shared))
  })

  test('and no others', () => {
    const names = [
      defaultNEATConfigOptions,
      defaultPopulationOptions,
      defaultNEATGenomeOptions,
      defaultHyperNEATGenomeOptions,
      defaultESHyperNEATGenomeOptions,
      defaultDESHyperNEATGenomeOptions,
      defaultEvolutionOptions,
    ].flatMap(Object.keys)
    const [, all = ''] = page.split('\n## All settings\n')
    const [tables = ''] = all.split('\n## ')
    const listed = tables.matchAll(/^\| `(\w+)`/gm)
    // These have no default.
    const optional = ['standaloneOutputActivation']
    expect(
      Array.from(listed, ([, name = '']) => name).filter(
        (name) => !names.includes(name) && !optional.includes(name)
      )
    ).toEqual([])
  })
})
