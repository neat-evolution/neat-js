import type { TrainableExecutor } from '@neat-evolution/executor'

type StubDevelopmentEpoch = Pick<
  TrainableExecutor,
  'createRedevelopedCandidate' | 'getDevelopmentMetrics'
>

/** Development-epoch surface for learner unit tests that never finalize a candidate. */
export function createStubDevelopmentEpoch(): StubDevelopmentEpoch {
  return {
    createRedevelopedCandidate() {
      throw new Error('Redevelopment is outside this learner unit test')
    },
    getDevelopmentMetrics: () => ({
      numericRefreshCount: 0,
      fullRedevelopmentCount: 0,
      zeroGradientUpdateCount: 0,
      zeroDisplacementUpdateCount: 0,
    }),
  }
}
