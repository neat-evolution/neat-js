import { defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  defaultSpeciesOptions,
  Organism,
  Species,
  type SpeciesOptions,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { beforeEach, describe, expect, test } from 'vite-plus/test'

import { createConfig } from '../src/createConfig.ts'
import { createGenome } from '../src/createGenome.ts'
import { createState } from '../src/createState.ts'
import type { NEATContext } from '../src/NEATContext.ts'
import type { NEATGenome } from '../src/NEATGenome.ts'
import {
  defaultNEATGenomeOptions,
  type NEATGenomeOptions,
} from '../src/NEATGenomeOptions.ts'
import type { NEATState } from '../src/NEATState.ts'

describe('Species class', () => {
  let options: NEATGenomeOptions
  let stateProvider: NEATState
  let createSeasonedGenome: () => Promise<NEATGenome>

  beforeEach(() => {
    options = defaultNEATGenomeOptions
    stateProvider = createState()
    createSeasonedGenome = async () => {
      const configOptions = {
        ...defaultNEATConfigOptions,
        addNodeProbability: 1,
        addLinkProbability: 1,
        removeLinkProbability: 0,
        removeNodeProbability: 0,
        mutateLinkWeightProbability: 0,
      }
      const genome = createGenome(
        createConfig({ neat: configOptions }),
        stateProvider,
        options,
        {
          inputs: 1,
          outputs: 1,
        }
      )
      for (let i = 0; i < 50; i++) {
        await genome.mutate(createRNG('test'))
      }
      return genome
    }
  })

  describe('Species constructor', () => {
    test('should correctly initialize', () => {
      const options: SpeciesOptions = defaultSpeciesOptions
      const species = new Species<NEATContext>(options)
      expect(species.organisms.length).toBe(0)
    })
  })

  describe('Species push', () => {
    test('should add organism to species', async () => {
      const species = new Species<NEATContext>(defaultSpeciesOptions)
      const genome = await createSeasonedGenome()
      const organism = new Organism<NEATContext>(genome)
      species.push(organism)
      expect(species.organisms.length).toBe(1)
    })
  })

  describe('Species isCompatible', () => {
    test('should return true if they are compatible', async () => {
      const species = new Species<NEATContext>(defaultSpeciesOptions)
      const genome1 = await createSeasonedGenome()
      const genome2 = await createSeasonedGenome()
      const organism1 = new Organism<NEATContext>(genome1)
      const organism2 = new Organism<NEATContext>(genome2)
      species.push(organism1)
      const result = species.isCompatible(organism2, 1)
      expect(result).toBe(true)
    })

    test('should return false if they are not compatible', async () => {
      const species = new Species<NEATContext>(defaultSpeciesOptions)
      const genome1 = await createSeasonedGenome()
      const genome2 = await createSeasonedGenome()
      const organism1 = new Organism<NEATContext>(genome1)
      const organism2 = new Organism<NEATContext>(genome2)
      species.push(organism1)
      const result = species.isCompatible(organism2, 0)
      expect(result).toBe(false)
    })
  })

  describe('Species adjustFitness', () => {
    test('ranks scores below zero and sees them improve', async () => {
      const species = new Species<NEATContext>(defaultSpeciesOptions)
      for (const fitness of [-9, -2, -5]) {
        const organism = new Organism<NEATContext>(await createSeasonedGenome())
        organism.fitness = fitness
        species.push(organism)
      }
      species.adjustFitness()
      expect(species.organisms.map(({ fitness }) => fitness)).toEqual([
        -2, -5, -9,
      ])
      expect(species.speciesState.lifetimeBestFitness).toBe(-2)
    })
  })
})
