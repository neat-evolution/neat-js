import type { AlgorithmContext } from '@neat-evolution/core'
import type { Population } from '@neat-evolution/evolution'

export interface SpeciesGenerationTelemetry {
  activeSpecies: number
  extinctSpecies: number
  effectiveSpecies: number
  largestSpeciesShare: number
  speciationThreshold: number
}

export interface SpeciesStabilitySummary {
  initialActiveSpecies: number
  finalActiveSpecies: number
  minimumActiveSpecies: number
  meanActiveSpecies: number
  cumulativeExtinctSpecies: number
  minimumEffectiveSpecies: number
  meanEffectiveSpecies: number
  maximumLargestSpeciesShare: number
  meanLargestSpeciesShare: number
  finalSpeciationThreshold: number
  meanSpeciationThreshold: number
  generationsAtOrBelowTwoSpecies: number
}

export function readSpeciesGenerationTelemetry<Ctx extends AlgorithmContext>(
  population: Population<Ctx>
): SpeciesGenerationTelemetry {
  const speciesSizes = Array.from(
    population.species.values(),
    (species) => species.size
  )
  const populationSize = speciesSizes.reduce((sum, size) => sum + size, 0)
  let concentration = 0
  let largestSpeciesShare = 0
  for (const size of speciesSizes) {
    const share = populationSize === 0 ? 0 : size / populationSize
    concentration += share * share
    largestSpeciesShare = Math.max(largestSpeciesShare, share)
  }
  return {
    activeSpecies: population.species.size,
    extinctSpecies: population.extinctSpecies.size,
    effectiveSpecies: concentration === 0 ? 0 : 1 / concentration,
    largestSpeciesShare,
    speciationThreshold: population.populationOptions.speciationThreshold,
  }
}

export function summarizeSpeciesStability<
  Generation extends SpeciesGenerationTelemetry,
>(generations: readonly Generation[]): SpeciesStabilitySummary {
  const first = generations[0]
  const last = generations[generations.length - 1]
  if (first == null || last == null) {
    throw new Error('Species telemetry requires at least one generation')
  }
  const evolved = generations.length > 1 ? generations.slice(1) : generations
  const mean = (select: (generation: Generation) => number): number =>
    evolved.reduce((sum, generation) => sum + select(generation), 0) /
    evolved.length
  return {
    initialActiveSpecies: first.activeSpecies,
    finalActiveSpecies: last.activeSpecies,
    minimumActiveSpecies: Math.min(
      ...evolved.map(({ activeSpecies }) => activeSpecies)
    ),
    meanActiveSpecies: mean(({ activeSpecies }) => activeSpecies),
    cumulativeExtinctSpecies: last.extinctSpecies,
    minimumEffectiveSpecies: Math.min(
      ...evolved.map(({ effectiveSpecies }) => effectiveSpecies)
    ),
    meanEffectiveSpecies: mean(({ effectiveSpecies }) => effectiveSpecies),
    maximumLargestSpeciesShare: Math.max(
      ...evolved.map(({ largestSpeciesShare }) => largestSpeciesShare)
    ),
    meanLargestSpeciesShare: mean(
      ({ largestSpeciesShare }) => largestSpeciesShare
    ),
    finalSpeciationThreshold: last.speciationThreshold,
    meanSpeciationThreshold: mean(
      ({ speciationThreshold }) => speciationThreshold
    ),
    generationsAtOrBelowTwoSpecies: evolved.filter(
      ({ activeSpecies }) => activeSpecies <= 2
    ).length,
  }
}
