/**
 * How the search picks the hidden points of a network from what the CPPN paints. The painted weights
 * are between -1 and 1, and the thresholds are made for that.
 */
export interface SearchOptions {
  /** A region whose weights vary less than this becomes one point. Lower gives more points. */
  varianceThreshold: number
  /** A region is divided again when its weights vary more than this. Lower searches finer. */
  divisionThreshold: number
  /** How much a point has to differ from its neighbors to be kept. 0 keeps all of them. */
  bandThreshold: number
  /** The search always looks at a grid with 2^(depth - 1) points a side: 4 is 8 by 8. */
  initialSearchDepth: number
  /** The finest grid that the search may use, counted in the same way: 5 is 16 by 16. */
  maxSearchDepth: number
  /** Stop the search from one point after this many finds. 0 is no limit. */
  maxDiscoveries: number
  /** Keep only this many of the strongest links of a point. 0 is no limit. */
  maxOutgoing: number
}

export const defaultSearchOptions: SearchOptions = {
  varianceThreshold: 0.03,
  divisionThreshold: 0.03,
  bandThreshold: 0.03,
  initialSearchDepth: 3,
  maxSearchDepth: 3,
  maxDiscoveries: 256,
  maxOutgoing: 32,
}
