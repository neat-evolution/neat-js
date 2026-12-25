export const hardwareConcurrency = Math.max(
  1,
  globalThis.navigator?.hardwareConcurrency ?? 1
)
