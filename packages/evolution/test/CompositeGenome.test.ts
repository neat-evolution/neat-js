import {
  type AnyErasedAlgorithm,
  type AnyErasedGenome,
  defaultNEATConfigOptions,
  type GenomeUpdate,
} from '@neat-evolution/core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vitest'

import { applyCompositeGenomeUpdates } from '../src/composite/CompositeAlgorithm.js'
import { CompositeGenome } from '../src/composite/CompositeGenome.js'
import type { CompositeGenomeOptions } from '../src/composite/CompositeGenomeTypes.js'
import {
  CompositeConfigProvider,
  CompositeStateProvider,
} from '../src/composite/CompositeProviders.js'

interface RecordingGenome {
  id: string
  crossoverCalls: Array<{ mate: string; rng: RNG }>
  mutationSeeds: string[]
  distanceValue: number
}

function createRecordingGenome(
  id: string,
  distanceValue: number
): AnyErasedGenome & RecordingGenome {
  const record: RecordingGenome = {
    id,
    crossoverCalls: [],
    mutationSeeds: [],
    distanceValue,
  }
  const genome = {
    ...record,
    config: {},
    state: {},
    genomeOptions: {},
    initConfig: { inputs: 1, outputs: 1 },
    revision: 0,
    inputs: new Map(),
    hiddenNodes: new Map(),
    outputs: new Map(),
    links: new Map(),
    clone: () => createRecordingGenome(`${id}:clone`, distanceValue),
    crossover(
      other: AnyErasedGenome,
      _fitness: number,
      _otherFitness: number,
      rng: RNG
    ) {
      const mate = other as AnyErasedGenome & RecordingGenome
      genome.crossoverCalls.push({ mate: mate.id, rng })
      return createRecordingGenome(`${id}+${mate.id}`, distanceValue)
    },
    async mutate(rng: RNG) {
      genome.mutationSeeds.push(rng.toSeed())
    },
    commitUpdateRevision: vi.fn(),
    distance: () => distanceValue,
    insertLink: vi.fn(),
    toJSON: () => ({
      config: { neat: defaultNEATConfigOptions },
      state: { neat: null },
      genomeOptions: {},
      factoryOptions: { hiddenNodes: [], links: [], revision: 0 },
    }),
    toFactoryOptions: () => ({ hiddenNodes: [], links: [], revision: 0 }),
  }
  return genome as unknown as AnyErasedGenome & RecordingGenome
}

function createAlgorithm(id: string): AnyErasedAlgorithm {
  return {
    id,
    applyGenomeUpdate(genome: AnyErasedGenome, update: GenomeUpdate) {
      if (update.algorithm === 'reject') {
        throw new Error('rejected component update')
      }
      const recording = genome as AnyErasedGenome & RecordingGenome
      recording.id = `${recording.id}:updated`
    },
  } as unknown as AnyErasedAlgorithm
}

function createUpdate(algorithm: string): GenomeUpdate {
  return {
    version: 2,
    algorithm,
    sourceRevision: 0,
    successorRevision: 1,
    structuralSignature: 'structure',
    parameterSignature: 'parameters',
    sourceParameterContentSignature: 'content',
    parameters: [],
  }
}

function createComposite(
  ids: readonly string[],
  distances: readonly number[] = ids.map(() => 0)
): CompositeGenome {
  const algorithms = ids.map((id) => createAlgorithm(`algorithm-${id}`))
  const options: CompositeGenomeOptions = {
    version: 1,
    components: ids.map((id, index) => ({
      key: id,
      algorithmId: algorithms[index]?.id ?? '',
      genomeOptions: {},
    })),
  }
  const config = new CompositeConfigProvider(
    algorithms.map(() => ({
      neat: () => defaultNEATConfigOptions,
      node: () => defaultNEATConfigOptions,
      link: () => defaultNEATConfigOptions,
      toJSON: () => ({ neat: defaultNEATConfigOptions }),
    })),
    {
      neat: defaultNEATConfigOptions,
      version: 1,
      components: options.components.map((component) => ({
        key: component.key,
        algorithmId: component.algorithmId,
        configData: { neat: defaultNEATConfigOptions },
      })),
    }
  )
  const state = new CompositeStateProvider(
    algorithms.map(() => ({
      neat: () => ({
        getSplitInnovation: () => 0,
        getConnectInnovation: () => 0,
        toJSON: () => ({ neat: null }),
      }),
      node: () => null,
      link: () => null,
      toJSON: () => ({ neat: null }),
    })),
    {
      neat: null,
      version: 1,
      components: options.components.map((component) => ({
        key: component.key,
        algorithmId: component.algorithmId,
        stateData: { neat: null },
      })),
    }
  )
  return new CompositeGenome({
    components: ids.map((id, index) => ({
      key: id,
      algorithm: algorithms[index] as AnyErasedAlgorithm,
      genome: createRecordingGenome(id, distances[index] ?? 0),
    })),
    config,
    state,
    genomeOptions: options,
  })
}

describe('CompositeGenome evolution', () => {
  test('crosses each component with the matching component from one mate', () => {
    const mother = createComposite(['actor', 'critic'])
    const father = createComposite(['actor', 'critic'])

    const child = mother.crossover(father, 4, 3, createRNG('crossover'))

    expect(
      child.genomes.map(
        (genome) => (genome as AnyErasedGenome & RecordingGenome).id
      )
    ).toEqual(['actor+actor', 'critic+critic'])
    expect(
      mother.components.map(({ genome }) =>
        (genome as AnyErasedGenome & RecordingGenome).crossoverCalls.map(
          ({ mate }) => mate
        )
      )
    ).toEqual([['actor'], ['critic']])
  })

  test('mutates every component with stable component-specific streams', async () => {
    const genome = createComposite(['actor', 'critic', 'auxiliary'])
    const rng = createRNG('mutation')

    await genome.mutate(rng)

    expect(
      genome.components.map(
        ({ genome: component }) =>
          (component as AnyErasedGenome & RecordingGenome).mutationSeeds
      )
    ).toEqual([
      [rng.derive('component:actor').toSeed()],
      [rng.derive('component:critic').toSeed()],
      [rng.derive('component:auxiliary').toSeed()],
    ])
  })

  test('uses the complete tuple for species distance', () => {
    const left = createComposite(['actor', 'critic'], [2, 8])
    const right = createComposite(['actor', 'critic'])

    expect(left.distance(right)).toBe(5)
  })

  test('preserves the original random stream for a one-genome composite', async () => {
    const mother = createComposite(['primary'])
    const father = createComposite(['primary'])
    const crossoverRng = createRNG('single-crossover')
    const mutationRng = createRNG('single-mutation')

    mother.crossover(father, 1, 1, crossoverRng)
    await mother.mutate(mutationRng)

    const primary = mother.primary as AnyErasedGenome & RecordingGenome
    expect(primary.crossoverCalls[0]?.rng).toBe(crossoverRng)
    expect(primary.mutationSeeds).toEqual([mutationRng.toSeed()])
  })

  test('rejects crossover when component schemas differ', () => {
    const actorCritic = createComposite(['actor', 'critic'])
    const actorAuxiliary = createComposite(['actor', 'auxiliary'])

    expect(() =>
      actorCritic.crossover(actorAuxiliary, 1, 1, createRNG('mismatch'))
    ).toThrow('Composite genome schema mismatch')
  })

  test('validates every component update before committing any component', () => {
    const genome = createComposite(['actor', 'critic'])

    expect(() =>
      applyCompositeGenomeUpdates(genome, [
        { key: 'actor', update: createUpdate('accept') },
        { key: 'critic', update: createUpdate('reject') },
      ])
    ).toThrow('rejected component update')

    expect(
      genome.components.map(
        ({ genome: component }) =>
          (component as AnyErasedGenome & RecordingGenome).id
      )
    ).toEqual(['actor', 'critic'])
    expect(genome.revision).toBe(0)
  })
})
