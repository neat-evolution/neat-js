import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import { NEATAlgorithm, type NEATContext } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  createEvolutionSessionConfig,
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  deserializeOrganism,
  EVOLUTION_SESSION_CHECKPOINT_VERSION,
  EvolutionSession,
  type EvolutionSessionOptions,
  getBuiltInEvolutionAlgorithmDefinition,
  organismToExecutor,
  SUPPORTED_EVOLUTION_ALGORITHMS,
  serializedToExecutor,
} from '../src/index.js'
import { createEnvironment } from '../src/xorTask.js'

describe('EvolutionSession', () => {
  const environment = createEnvironment(null)
  const slotConfig: EvolutionSessionOptions<NEATContext> = {
    algorithm: {
      name: 'NEAT',
    },
    task: {
      kind: 'module',
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
    },
  }

  test('constructs the standard module and independent worker contracts', () => {
    expect(
      createModuleEvaluationTaskConfig({
        descriptor: environment,
        moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
      })
    ).toEqual(slotConfig.task)
    expect(
      createIndependentWorkerEvaluationConfig({
        seedMode: 'shared',
        threadCount: 2,
        taskCount: 8,
      })
    ).toEqual({
      schedule: { kind: 'independent', seedMode: 'shared' },
      backend: { kind: 'workers', threadCount: 2, taskCount: 8 },
    })
  })

  function createManager(
    overrides: Partial<EvolutionSessionOptions<NEATContext>> = {}
  ): EvolutionSession<NEATContext> {
    return new EvolutionSession({
      ...slotConfig,
      ...overrides,
      algorithm: {
        ...slotConfig.algorithm,
        ...(overrides.algorithm ?? {}),
      },
      task: {
        ...slotConfig.task,
        ...(overrides.task ?? {}),
      },
    })
  }

  describe('constructor validation', () => {
    test('throws on missing algorithm', () => {
      expect(
        () =>
          new EvolutionSession({
            ...slotConfig,
            algorithm: undefined as never,
          })
      ).toThrow('EvolutionSession requires an algorithm')
    })

    test('throws on missing task', () => {
      expect(
        () =>
          new EvolutionSession({
            ...slotConfig,
            task: undefined as never,
          })
      ).toThrow('task.kind must be "module"')
    })

    test('constructs successfully with valid slot config', () => {
      const manager = createManager()
      expect(manager).toBeDefined()
    })
  })

  describe('config normalization', () => {
    test('derives algorithm and genome defaults from the built-in catalog', () => {
      const config = createEvolutionSessionConfig(slotConfig)

      expect(config.algorithm).toBe(NEATAlgorithm)
      expect(config.taskModuleSpecifier).toBe(
        '@neat-evolution/evolution-session/xor-task'
      )
      expect(config.genomeOptions).toEqual(NEATAlgorithm.defaultOptions)
      expect(config.configData).toEqual({
        neat: expect.any(Object),
      })
    })

    test('allows direct definitions from the shared catalog', () => {
      const definition = getBuiltInEvolutionAlgorithmDefinition('HyperNEAT')
      const config = createEvolutionSessionConfig({
        algorithm: {
          definition,
        },
        task: {
          kind: 'module',
          descriptor: environment,
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
      })

      expect(config.algorithm).toBe(definition.algorithm)
      expect(config.genomeOptions).toEqual(
        definition.createDefaultGenomeOptions()
      )
      expect(config.configData).toEqual(definition.createDefaultConfigData())
    })

    test.each(
      SUPPORTED_EVOLUTION_ALGORITHMS
    )('%s supplies complete default configuration', (name) => {
      const config = createEvolutionSessionConfig({
        algorithm: { name },
        task: {
          kind: 'module',
          descriptor: environment,
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
      })
      const configProvider = config.algorithm.createConfig(
        config.configData as never
      )

      expect(configProvider.neat()).toEqual(expect.any(Object))
      expect(configProvider.node()).toEqual(expect.any(Object))
      expect(configProvider.link()).toEqual(expect.any(Object))
    })

    test.each(
      SUPPORTED_EVOLUTION_ALGORITHMS
    )('%s initializes and evaluates from catalog defaults', async (name) => {
      const manager = new EvolutionSession({
        algorithm: { name },
        task: {
          kind: 'module',
          descriptor: environment,
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
        population: { options: { populationSize: 2 } },
        evolution: { initialMutations: 0 },
      })

      try {
        await manager.initializePopulation()
        expect(manager.currentPopulation?.best()?.fitness).toEqual(
          expect.any(Number)
        )
      } finally {
        await manager.terminate()
      }
    })

    test('normalizes separate backend, schedule, and learner contracts', () => {
      const config = createEvolutionSessionConfig({
        ...slotConfig,
        evaluation: {
          backend: {
            kind: 'workers',
            threadCount: 2,
          },
          schedule: { kind: 'independent', pageSize: 3 },
        },
        learner: {
          kind: 'module',
          moduleSpecifier: '@neat-evolution/rl-core/experimental/actor-critic',
          inheritance: 'lamarckian',
          options: {
            learningRate: 0.1,
          },
        },
      })

      expect(config.backend).toEqual({
        kind: 'workers',
        executorModuleSpecifier: '@neat-evolution/executor/backprop',
        threadCount: 2,
      })
      expect(config.learner).toEqual({
        kind: 'module',
        moduleSpecifier: '@neat-evolution/rl-core/experimental/actor-critic',
        inheritance: 'lamarckian',
        options: { learningRate: 0.1 },
      })
      expect(config.schedule).toBeInstanceOf(IndependentEvaluationSchedule)
      expect((config.schedule as IndependentEvaluationSchedule).pageSize).toBe(
        3
      )
    })

    test('defaults learned independent work to one organism per lane', () => {
      const learned = createEvolutionSessionConfig({
        ...slotConfig,
        learner: createModuleLearnerConfig({
          moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
          inheritance: 'lamarckian',
          options: { optimizer: { kind: 'sgd', learningRate: 0.1 }, epochs: 1 },
        }),
      })
      const vanilla = createEvolutionSessionConfig(slotConfig)

      expect((learned.schedule as IndependentEvaluationSchedule).pageSize).toBe(
        1
      )
      expect(
        (vanilla.schedule as IndependentEvaluationSchedule).pageSize
      ).toBeUndefined()
    })

    test('constructs and validates module learners before session creation', () => {
      expect(
        createModuleLearnerConfig({
          moduleSpecifier: '@neat-evolution/rl-core/ppo',
          inheritance: 'baldwinian',
          options: { config: { epochs: 4 } },
        })
      ).toEqual({
        kind: 'module',
        moduleSpecifier: '@neat-evolution/rl-core/ppo',
        inheritance: 'baldwinian',
        options: { config: { epochs: 4 } },
      })
    })

    test('preserves an explicit custom executor for a learner', () => {
      const config = createEvolutionSessionConfig({
        ...slotConfig,
        learner: createModuleLearnerConfig({
          moduleSpecifier: 'custom-learner',
          inheritance: 'lamarckian',
        }),
        evaluation: {
          backend: {
            kind: 'workers',
            executorModuleSpecifier: 'custom-trainable-executor',
          },
        },
      })

      expect(config.backend.executorModuleSpecifier).toBe(
        'custom-trainable-executor'
      )
    })

    test.each([
      [
        { ...slotConfig, task: { ...slotConfig.task, kind: 'invalid' } },
        'task.kind',
      ],
      [
        {
          ...slotConfig,
          evaluation: { backend: { kind: 'workers', threadCount: 0 } },
        },
        'threadCount',
      ],
      [
        {
          ...slotConfig,
          learner: {
            kind: 'module',
            moduleSpecifier: '@neat-evolution/rl-core/ppo',
            inheritance: 'lamarckian',
            options: { inheritance: 'baldwinian' },
          },
        },
        'derived from learner.inheritance',
      ],
      [
        {
          ...slotConfig,
          learner: {
            kind: 'module',
            moduleSpecifier: '@neat-evolution/rl-core/ppo',
            inheritance: 'baldwinian',
            options: { callback: () => {} },
          },
        },
        'structured-cloneable',
      ],
    ])('rejects invalid composition before initialization', (value, message) => {
      expect(() => createEvolutionSessionConfig(value as never)).toThrow(
        message as string
      )
    })
  })

  describe('currentPopulation', () => {
    test('returns undefined before init', () => {
      const manager = createManager()
      expect(manager.currentPopulation).toBeUndefined()
    })

    test('returns population after init', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
      })
      await manager.init()
      expect(manager.currentPopulation).toBeDefined()
      await manager.terminate()
    })
  })

  describe('init() idempotency', () => {
    test('calling init() twice does not recreate population', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
      })
      await manager.init()
      const pop1 = manager.currentPopulation
      await manager.init()
      const pop2 = manager.currentPopulation
      expect(pop1).toBe(pop2)
      await manager.terminate()
    })
  })

  describe('local mode (no evaluation options)', () => {
    test('creates population with local evaluator and reproducer', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
      })
      await manager.init()
      const population = manager.currentPopulation
      expect(population).toBeDefined()
      if (population == null) {
        throw new Error('Population not created')
      }
      expect(population.species.size).toBeGreaterThan(0)
      await manager.terminate()
    })
  })

  describe('initializePopulation()', () => {
    test('runs initial mutations and first evaluation', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: { initialMutations: 5 },
      })
      await manager.initializePopulation()
      const population = manager.currentPopulation
      if (population == null) {
        throw new Error('Population not created')
      }
      expect(population.best()).toBeDefined()
      expect(population.best()?.fitness).not.toBeNull()
      await manager.terminate()
    })

    test('is idempotent', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: { initialMutations: 3 },
      })
      await manager.initializePopulation()
      const best1 = manager.currentPopulation?.best()?.fitness
      await manager.initializePopulation()
      const best2 = manager.currentPopulation?.best()?.fitness
      expect(best1).toBe(best2)
      await manager.terminate()
    })
  })

  describe('evolve()', () => {
    test('auto-inits when called without explicit init()', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      const best = await manager.evolve()
      expect(best).toBeDefined()
      expect(best?.fitness).not.toBeNull()
      expect(manager.currentPopulation).toBeDefined()
      await manager.terminate()
    })

    test('returns best organism after evolution', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 2,
          initialMutations: 5,
        },
      })
      const best = await manager.evolve()
      expect(best).toBeDefined()
      expect(typeof best?.fitness).toBe('number')
      await manager.terminate()
    })

    test('per-call options override constructor options', async () => {
      let afterEvaluateCount = 0
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 5,
          initialMutations: 3,
        },
      })
      await manager.evolve({
        iterations: 1,
        afterEvaluate: () => {
          afterEvaluateCount++
        },
      })
      expect(afterEvaluateCount).toBe(1)
      await manager.terminate()
    })
  })

  describe('initialMutations', () => {
    test('applied during initializePopulation, not during evolve', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 10,
        },
      })
      await manager.initializePopulation()

      const population = manager.currentPopulation
      if (population == null) {
        throw new Error('Population not created')
      }

      let afterEvaluateCount = 0
      await manager.evolve({
        iterations: 1,
        afterEvaluate: () => {
          afterEvaluateCount++
        },
      })
      expect(afterEvaluateCount).toBe(1)
      await manager.terminate()
    })
  })

  describe('terminate() + re-init', () => {
    test('terminate resets state, init() can be called again', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
      })
      await manager.init()
      const pop1 = manager.currentPopulation
      expect(pop1).toBeDefined()

      await manager.terminate()
      expect(manager.currentPopulation).toBeUndefined()

      await manager.init()
      const pop2 = manager.currentPopulation
      expect(pop2).toBeDefined()
      expect(pop2).not.toBe(pop1)
      await manager.terminate()
    })
  })

  describe('getBestExecutor()', () => {
    test('throws before population is initialized', () => {
      const manager = createManager()
      expect(() => manager.getBestExecutor()).toThrow(
        'Population not initialized'
      )
    })

    test('returns executor even before evaluation', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
      })
      await manager.init()
      const executor = manager.getBestExecutor()
      expect(executor).toBeDefined()
      await manager.terminate()
    })

    test('returns executor after evolution', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      await manager.evolve()
      const executor = manager.getBestExecutor()
      const output = executor.forward([0, 1])
      expect(output).toHaveLength(1)
      expect(typeof output[0]).toBe('number')
      await manager.terminate()
    })
  })

  describe('organismToExecutor()', () => {
    test('converts organism to a working executor', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      await manager.evolve()
      const best = manager.currentPopulation?.best()
      if (best == null) {
        throw new Error('No best organism')
      }
      const executor = manager.organismToExecutor(best)
      const output = executor.forward([1, 0])
      expect(output).toHaveLength(1)
      expect(typeof output[0]).toBe('number')
      await manager.terminate()
    })
  })

  describe('getPopulationData()', () => {
    test('throws before population is initialized', () => {
      const manager = createManager()
      expect(() => manager.getPopulationData()).toThrow(
        'Population not initialized'
      )
    })

    test('returns PopulationData after evolution', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      await manager.evolve()
      const data = manager.getPopulationData()
      expect(data.algorithmId).toBe('neat')
      expect(data.factoryOptions.species.length).toBeGreaterThan(0)
      await manager.terminate()
    })
  })

  describe('createOrganism()', () => {
    test('round-trips: organism.toJSON() -> createOrganism()', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 5,
        },
      })
      await manager.evolve()
      const best = manager.currentPopulation?.best()
      if (best == null) {
        throw new Error('No best organism')
      }

      const organismData = best.toJSON()
      const restored = manager.createOrganism(organismData)
      expect(restored.generation).toBe(best.generation)
      expect(restored.fitness).toBe(best.fitness)

      const originalExecutor = manager.organismToExecutor(best)
      const restoredExecutor = manager.organismToExecutor(restored)
      const input = [0.5, 0.5]
      const originalOutput = originalExecutor.forward(input)
      const restoredOutput = restoredExecutor.forward(input)

      expect(restoredOutput).toHaveLength(originalOutput.length)
      for (let i = 0; i < originalOutput.length; i++) {
        expect(restoredOutput[i]).toBeCloseTo(originalOutput[i] ?? 0, 2)
      }
      await manager.terminate()
    })
  })

  describe('population factory restore', () => {
    test('restores population and continues evolving', async () => {
      const manager1 = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 2,
          initialMutations: 5,
        },
      })
      await manager1.evolve()
      const savedData = manager1.getPopulationData()
      await manager1.terminate()

      const manager2 = createManager({
        population: {
          options: { populationSize: 10 },
          factoryOptions: savedData.factoryOptions,
        },
        evolution: {
          iterations: 1,
          initialMutations: 0,
        },
      })
      await manager2.evolve()
      const population2 = manager2.currentPopulation
      if (population2 == null) {
        throw new Error('Population not created')
      }
      expect(population2.best()).toBeDefined()
      expect(population2.best()?.fitness).not.toBeNull()
      expect(population2.species.size).toBeGreaterThan(0)
      await manager2.terminate()
    })

    test('full round-trip: getPopulationData -> JSON -> restore', async () => {
      const manager1 = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 5,
        },
      })
      await manager1.evolve()
      const savedData = manager1.getPopulationData()
      const parsed = JSON.parse(JSON.stringify(savedData))

      const manager2 = createManager({
        population: {
          options: { populationSize: 10 },
          factoryOptions: parsed.factoryOptions,
        },
        evolution: {
          iterations: 1,
          initialMutations: 0,
        },
      })
      await manager2.evolve()
      expect(manager2.currentPopulation?.best()?.fitness).not.toBeNull()
      await manager2.terminate()
    })
  })

  describe('safe-boundary checkpoints', () => {
    test('rejects uninitialized and in-flight checkpoint requests', async () => {
      const manager = createManager({
        population: { options: { populationSize: 2 } },
        evolution: { initialMutations: 0, iterations: 1, quiet: true },
        evaluation: {
          backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
        },
        rng: createRNG('checkpoint-lifecycle'),
      })

      expect(() => manager.createCheckpoint()).toThrow(/initialized/i)
      const evolving = manager.evolve()
      expect(() => manager.createCheckpoint()).toThrow(/evolving/i)
      await evolving
      expect(manager.createCheckpoint().version).toBe(
        EVOLUTION_SESSION_CHECKPOINT_VERSION
      )
      await manager.terminate()
    })

    test.each([
      'NEAT',
      'HyperNEAT',
    ] as const)('%s resumes to the same population as uninterrupted execution', async (name) => {
      const baseOptions: EvolutionSessionOptions = {
        algorithm: { name },
        task: {
          kind: 'module',
          descriptor: environment,
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
        population: { options: { populationSize: 4 } },
        evolution: { initialMutations: 1, quiet: true },
        evaluation: {
          backend: { kind: 'workers', threadCount: 1, taskCount: 4 },
        },
        rng: createRNG(`checkpoint-equivalence:${name}`),
      }
      const uninterrupted = new EvolutionSession(baseOptions)
      const interrupted = new EvolutionSession({
        ...baseOptions,
        rng: createRNG(`checkpoint-equivalence:${name}`),
      })

      try {
        await uninterrupted.evolve({ iterations: 2 })
        await interrupted.evolve({ iterations: 1 })
        const checkpoint = structuredClone(interrupted.createCheckpoint())
        expect(checkpoint).toMatchObject({
          version: EVOLUTION_SESSION_CHECKPOINT_VERSION,
          algorithmId: name === 'NEAT' ? 'neat' : 'hyperneat',
          nextEvolutionIteration: 1,
          populationInitialized: true,
          optimizerStateLifetime: 'evaluation-local-reset',
        })

        const resumeOptions = { ...baseOptions }
        delete resumeOptions.rng
        const resumed = new EvolutionSession({
          ...resumeOptions,
          checkpoint,
        })
        try {
          await resumed.evolve({ iterations: 1 })
          expect(resumed.getPopulationData()).toEqual(
            uninterrupted.getPopulationData()
          )
        } finally {
          await resumed.terminate()
        }
      } finally {
        await interrupted.terminate()
        await uninterrupted.terminate()
      }
    }, 30_000)

    test('resumes with the same learner configuration', async () => {
      const learner = {
        kind: 'module' as const,
        moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
        inheritance: 'lamarckian' as const,
        options: {
          optimizer: { kind: 'sgd' as const, learningRate: 0.001 },
          epochs: 1,
        },
      }
      const task = createEnvironment({
        training: 'lamarckian',
        learningRate: 0.001,
      })
      const source = new EvolutionSession({
        algorithm: { name: 'NEAT' },
        task: {
          kind: 'module',
          descriptor: task,
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
        learner,
        evaluation: {
          backend: {
            kind: 'workers',
            executorModuleSpecifier: '@neat-evolution/executor/backprop',
            threadCount: 1,
          },
        },
        population: { options: { populationSize: 2 } },
        evolution: { iterations: 1, initialMutations: 0, quiet: true },
      })

      try {
        await source.evolve()
        const checkpoint = source.createCheckpoint()
        const resumed = new EvolutionSession({
          algorithm: { name: 'NEAT' },
          task: {
            kind: 'module',
            descriptor: task,
            moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
          },
          learner,
          evaluation: {
            backend: {
              kind: 'workers',
              executorModuleSpecifier: '@neat-evolution/executor/backprop',
              threadCount: 1,
            },
          },
          evolution: { iterations: 1, initialMutations: 0, quiet: true },
          checkpoint,
        })
        try {
          await resumed.evolve({ iterations: 1 })
        } finally {
          await resumed.terminate()
        }
      } finally {
        await source.terminate()
      }
    })

    test('rejects incompatible checkpoint identities before initialization', async () => {
      const source = createManager({
        population: { options: { populationSize: 2 } },
        evolution: { initialMutations: 0, quiet: true },
        evaluation: {
          backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
        },
        rng: createRNG('checkpoint-identity'),
      })
      await source.initializePopulation()
      const checkpoint = source.createCheckpoint()
      await source.terminate()

      expect(
        () =>
          new EvolutionSession({
            ...slotConfig,
            task: {
              ...slotConfig.task,
              moduleSpecifier: 'different-task',
            },
            checkpoint,
          })
      ).toThrow(/task/i)
      expect(
        () =>
          new EvolutionSession({
            ...slotConfig,
            checkpoint: { ...checkpoint, version: 999 as never },
          })
      ).toThrow(/version/i)
    })

    test('rejects a checkpoint after a generation fails during evaluation', async () => {
      const manager = createManager({
        population: { options: { populationSize: 2 } },
        evolution: { initialMutations: 0, iterations: 1, quiet: true },
        evaluation: {
          backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
        },
        rng: createRNG('checkpoint-failed-evaluation'),
      })

      try {
        await manager.initializePopulation()
        const population = manager.currentPopulation
        if (population == null) throw new Error('Population not created')
        population.evaluate = async () => {
          throw new Error('fixture evaluation failed')
        }

        await expect(manager.evolve()).rejects.toThrow(
          'fixture evaluation failed'
        )
        expect(() => manager.createCheckpoint()).toThrow(/safe/i)
      } finally {
        await manager.terminate()
      }
    })
  })

  describe('standalone utilities', () => {
    test('deserializeOrganism() works without a manager', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      await manager.evolve()
      const best = manager.currentPopulation?.best()
      if (best == null) {
        throw new Error('No best organism')
      }
      const organismData = best.toJSON()
      await manager.terminate()

      const restored = deserializeOrganism(
        NEATAlgorithm,
        organismData,
        environment.description
      )
      expect(restored.generation).toBe(best.generation)
      expect(restored.fitness).toBe(best.fitness)

      const executor = organismToExecutor(NEATAlgorithm, restored)
      expect(executor.forward([0, 1])).toHaveLength(1)
    })

    test('serializedToExecutor() converts data directly to executor', async () => {
      const manager = createManager({
        population: { options: { populationSize: 10 } },
        evolution: {
          iterations: 1,
          initialMutations: 3,
        },
      })
      await manager.evolve()
      const best = manager.currentPopulation?.best()
      if (best == null) {
        throw new Error('No best organism')
      }
      const organismData = best.toJSON()

      const originalExecutor = manager.organismToExecutor(best)
      const input = [0.3, 0.7]
      const expectedOutput = originalExecutor.forward(input)
      await manager.terminate()

      const executor = serializedToExecutor(
        NEATAlgorithm,
        organismData,
        environment.description
      )
      expect(executor.forward(input)).toEqual(expectedOutput)
    })
  })
})
