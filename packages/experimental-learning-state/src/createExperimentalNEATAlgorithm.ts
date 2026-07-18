import { type Algorithm, defaultNEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import {
  Population,
  type PopulationCreator,
  type PopulationFactoryOptions,
  type PopulationOptions,
  type ReproducerFactory,
} from '@neat-evolution/evolution'
import {
  defaultBackpropNEATGenomeOptions,
  NEATAlgorithm,
  type NEATContext,
  type NEATGenome,
  type NEATGenomeFactoryOptions,
  type NEATGenomeOptions,
} from '@neat-evolution/neat'
import type { ExperimentalNEATGenomeFactoryOptions } from './ExperimentalNEATContext.js'
import { ExperimentalNEATGenome } from './ExperimentalNEATGenome.js'
import type { ExperimentalReproductionPolicy } from './types.js'

export interface CreateExperimentalNEATAlgorithmOptions {
  reproduction: ExperimentalReproductionPolicy
}

export type ExperimentalNEATPopulation = Population<NEATContext>

export function createExperimentalNEATAlgorithm(
  options: CreateExperimentalNEATAlgorithmOptions
): Algorithm<NEATContext> & PopulationCreator<NEATContext> {
  const reproduction = { ...options.reproduction }
  const algorithm: Algorithm<NEATContext> & PopulationCreator<NEATContext> = {
    ...NEATAlgorithm,
    id: 'experimental-neat-learning-state',
    name: 'Experimental NEAT learning state',
    moduleSpecifier: '@neat-evolution/experimental-learning-state',
    defaultOptions: defaultBackpropNEATGenomeOptions,
    createGenome(
      configProvider: NEATContext['Config']['Type'],
      stateProvider: NEATContext['State']['Type'],
      genomeOptions: NEATGenomeOptions,
      initConfig: NEATContext['Genome']['Type']['initConfig'],
      factoryOptions?: NEATGenomeFactoryOptions
    ): NEATGenome {
      const experimentalFactoryOptions = factoryOptions as
        | ExperimentalNEATGenomeFactoryOptions
        | undefined
      const base = NEATAlgorithm.createGenome(
        configProvider,
        stateProvider,
        genomeOptions,
        initConfig,
        experimentalFactoryOptions
      )
      return new ExperimentalNEATGenome(
        base,
        reproduction,
        experimentalFactoryOptions?.experimentalPPOState
      ) as unknown as NEATGenome
    },
    createPhenotype(genome: NEATGenome) {
      return requireExperimentalGenome(genome).createExperimentalPhenotype()
    },
    applyGenomeUpdate(
      genome: NEATGenome,
      update: Parameters<typeof NEATAlgorithm.applyGenomeUpdate>[1]
    ) {
      requireExperimentalGenome(genome).applyExperimentalGenomeUpdate(update)
    },
    createPopulation(
      createReproducer: ReproducerFactory<ExperimentalNEATPopulation>,
      evaluator: Evaluator,
      configData: NEATContext['Config']['Data'],
      populationOptions: PopulationOptions,
      genomeOptions: NEATGenomeOptions,
      populationFactoryOptions?: PopulationFactoryOptions<
        NEATContext['Config']['Data'],
        NEATContext['State']['Data'],
        NEATContext['Node']['HiddenData'],
        NEATContext['Link']['Data'],
        NEATContext['Genome']['FactoryOptions'],
        NEATContext['Genome']['Options']
      >
    ) {
      const configProvider = algorithm.createConfig(
        configData ?? { neat: defaultNEATConfigOptions }
      )
      return new Population<NEATContext>(
        createReproducer,
        evaluator,
        algorithm,
        configProvider,
        populationOptions,
        genomeOptions,
        evaluator.environment.description,
        populationFactoryOptions
      )
    },
  }
  return algorithm
}

function requireExperimentalGenome(genome: NEATGenome): ExperimentalNEATGenome {
  if (!(genome instanceof ExperimentalNEATGenome)) {
    throw new Error('Experimental algorithm received a production NEAT genome')
  }
  return genome
}
