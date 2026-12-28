import { describe, expect, it } from 'vite-plus/test'

import {
  CONTROL_PRESET,
  FAST_CONVERGENCE_PRESET,
  LONG_HORIZON_PRESET,
  PRESETS,
  TABULAR_PRESET,
} from '../src/presets.ts'

describe('session presets', () => {
  it('exposes balanced presets for tabular, control, longHorizon, and fastConvergence workloads', () => {
    expect(PRESETS.tabular).toBe(TABULAR_PRESET)
    expect(PRESETS.control).toBe(CONTROL_PRESET)
    expect(PRESETS.longHorizon).toBe(LONG_HORIZON_PRESET)
    expect(PRESETS.fastConvergence).toBe(FAST_CONVERGENCE_PRESET)

    expect(TABULAR_PRESET.population?.speciesTarget).toBe(4)
    expect(CONTROL_PRESET.population?.speciesTarget).toBe(6)
    expect(LONG_HORIZON_PRESET.population?.speciesTarget).toBe(8)
    expect(LONG_HORIZON_PRESET.population?.populationSize).toBe(160)
    expect(LONG_HORIZON_PRESET.config?.neat?.removeLinkProbability).toBe(0.08)
    expect(FAST_CONVERGENCE_PRESET.population?.speciesTarget).toBe(1)
  })
})
