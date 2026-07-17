export interface RuntimeConfig {
  /** Module that exports createEnvironment. Required when runtime hydration is used. */
  taskModuleSpecifier?: string

  /** Module specifier for the executor factory.
   *  Default: '@neat-evolution/executor' */
  executorModuleSpecifier?: string

  /** Map of runtime-option fields to module specifiers for hydration.
   *  Each entry is dynamically imported and injected into
   *  EnvironmentRuntimeOptions under the given field name. */
  runtimeModuleSpecifiers?: Record<string, string>

  /** Serializable runtime data merged into EnvironmentRuntimeOptions.
   *  Use for factory options and config blobs.
   *  Functions (factories) go via runtimeModuleSpecifiers instead. */
  runtimeData?: Record<string, unknown>
}
