import type { MetricSink } from '@neat-evolution/telemetry'
import type { Handler } from '@neat-evolution/worker-runtime'
import type { GenomeFactoryConfig } from './GenomeFactoryConfig.js'
import type { ThreadInfo } from './ThreadInfo.js'

export interface ThreadContext {
  threadInfo?: ThreadInfo
  genomeFactoryConfig?: GenomeFactoryConfig
  /** Worker's Handler instance, available for plugin registration. */
  handler?: Handler
  /** Telemetry recorder bridged to the main thread via fire-and-forget messages. */
  telemetry?: MetricSink
}
