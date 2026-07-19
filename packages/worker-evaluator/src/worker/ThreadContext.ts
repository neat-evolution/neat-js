import type { MetricSink } from '@neat-evolution/telemetry'
import type { Handler } from '@neat-evolution/worker-runtime'
import type QuickLRU from 'quick-lru'
import type { CachedExecutorEntry } from './createCachedExecutorEntry.js'
import type { GenomeFactoryConfig } from './GenomeFactoryConfig.js'
import type { ThreadInfo } from './ThreadInfo.js'

export interface ThreadContext {
  threadInfo?: ThreadInfo
  genomeFactoryConfig?: GenomeFactoryConfig
  executorCache: QuickLRU<string, CachedExecutorEntry> | undefined
  /** Worker's Handler instance, available for plugin registration. */
  handler?: Handler
  /** Telemetry recorder bridged to the main thread via fire-and-forget messages. */
  telemetry?: MetricSink
}
