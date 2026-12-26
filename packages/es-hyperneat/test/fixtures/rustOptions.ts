import type { SearchOptions } from '../../src/index.ts'

/** What the Rust version searched with when it made these files. */
export const rustOptions: SearchOptions = {
  varianceThreshold: 0.2,
  divisionThreshold: 0.2,
  bandThreshold: 0.3,
  initialSearchDepth: 4,
  maxSearchDepth: 5,
  maxDiscoveries: 256,
  maxOutgoing: 32,
}
