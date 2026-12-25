import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import {
  createIrisDESHyperNEATDevelopmentProfile,
  createIrisESHyperNEATSearchProfile,
  createIrisHyperNEATSubstrateProfile,
  parseIrisAlgorithmProfile,
} from './irisAlgorithmOptions.js'
import { type IrisOracleResult, runIrisOracleMatrix } from './irisOracle.js'
import {
  createIrisReadinessSummary,
  type IrisReadinessSummary,
  type MeanInterval,
  type RateInterval,
} from './irisReadinessSummary.js'

const args = parseDemoMatrixArgs('iris', process.argv.slice(2))
if (args.algorithms.length === 0) process.exit(0)
const algorithmProfile = parseIrisAlgorithmProfile(args.algorithmProfile)

const preset = args.full
  ? {
      iterations: 500,
      populationSize: 100,
      initialMutations: 100,
    }
  : {
      iterations: 1,
      populationSize: 8,
      initialMutations: 20,
      threadCount: 1,
      taskCount: 8,
    }

console.log(`Iris demo matrix (${args.full ? 'full' : 'smoke'})`)
console.log(`  methods=${args.algorithms.join(',')}`)
console.log(`  runs=${args.runCount} base-seed=${args.seed}`)
console.log(
  `  profile=${algorithmProfile}; selection uses one standardized stratified validation split; held-out test never controls evolution`
)
console.log(
  '  achievement requires validation fitness>=0.9000 and accuracy>=90.0% after generation zero'
)
if (args.algorithms.includes('HyperNEAT')) {
  const profile = createIrisHyperNEATSubstrateProfile()
  console.log(
    `  HyperNEAT substrate=line(${profile.inputCount}) -> line(${profile.hiddenCount}) -> line(${profile.outputCount}); weight-queries=${profile.linkQueryCount} bias-queries=${profile.nodeQueryCount} coordinate-hash=${profile.hash}`
  )
}
if (args.algorithms.includes('ES-HyperNEAT')) {
  const profile = createIrisESHyperNEATSearchProfile(algorithmProfile)
  console.log(
    `  ES-HyperNEAT search=${profile.inputLayout}(${profile.inputCount}) -> ${profile.outputLayout}(${profile.outputCount}); resolution=${profile.initialResolution}..${profile.maxResolution} iterations=${profile.iterationLevel} discoveries<=${profile.maxDiscoveries} outgoing<=${profile.maxOutgoing} thresholds=${profile.varianceThreshold}/${profile.divisionThreshold}/${profile.bandThreshold} search-hash=${profile.hash}`
  )
}
if (args.algorithms.includes('DES-HyperNEAT')) {
  const profile = createIrisDESHyperNEATDevelopmentProfile(algorithmProfile)
  console.log(
    `  DES-HyperNEAT development=${profile.inputLayout}(${profile.inputCount}) -> ${profile.outputLayout}(${profile.outputCount}); resolution=${profile.initialResolution}..${profile.maxResolution} iterations=${profile.iterationLevel} discoveries<=${profile.maxDiscoveries} outgoing<=${profile.maxOutgoing} depths=${profile.maxInputSubstrateDepth}/${profile.maxHiddenSubstrateDepth}/${profile.maxOutputSubstrateDepth} static=${profile.staticSubstrateDepth} identity=${profile.enableIdentityMapping} bias=${profile.biasComposition} link=${profile.linkComposition} development-hash=${profile.hash}`
  )
}
const results: Array<{ run: number; seed: string; result: IrisOracleResult }> =
  []
let printedSplitDigest: string | undefined
for (let run = 0; run < args.runCount; run++) {
  const seed = args.runCount === 1 ? args.seed : `${args.seed}:run:${run}`
  if (args.runCount > 1)
    console.log(`run=${run + 1}/${args.runCount} seed=${seed}`)
  const runResults = await runIrisOracleMatrix({
    ...preset,
    algorithms: args.algorithms,
    seed,
    profile: algorithmProfile,
    ...(args.generations == null ? {} : { iterations: args.generations }),
    ...(args.populationSize == null
      ? {}
      : { populationSize: args.populationSize }),
    ...(args.initialMutations == null
      ? {}
      : { initialMutations: args.initialMutations }),
    ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
    ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
    ...(args.pageSize == null ? {} : { pageSize: args.pageSize }),
    stopOnTarget: args.full && !args.fixedWork,
  })
  for (const result of runResults) {
    results.push({ run, seed, result })
    if (
      result.status === 'completed' &&
      result.datasetManifest.splitDigest !== printedSplitDigest
    ) {
      printDatasetManifest(result)
      printedSplitDigest = result.datasetManifest.splitDigest
    }
    printResult(result)
  }
}

const readiness = createIrisReadinessSummary(results)
if (args.runCount > 1) {
  printAggregates(results.map(({ result }) => result))
  printReadinessSummary(readiness)
}

if (args.reportPath != null) {
  const reportPath = resolve(
    process.env.INIT_CWD ?? process.cwd(),
    args.reportPath
  )
  await mkdir(dirname(reportPath), { recursive: true })
  await writeFile(
    reportPath,
    `${JSON.stringify(
      {
        version: 3,
        generatedAt: new Date().toISOString(),
        gitRevision: readGitRevision(),
        command: [process.execPath, ...process.argv.slice(1)],
        hardware: {
          availableParallelism: availableParallelism(),
          architecture: process.arch,
          platform: process.platform,
          node: process.version,
        },
        task: 'iris',
        preset: args.full ? 'full' : 'smoke',
        profile: algorithmProfile,
        seed: args.seed,
        runCount: args.runCount,
        algorithms: args.algorithms,
        controls: {
          generations: args.generations ?? preset.iterations,
          populationSize: args.populationSize ?? preset.populationSize,
          initialMutations: args.initialMutations ?? preset.initialMutations,
          threadCount: args.threadCount ?? null,
          taskCount: args.taskCount ?? null,
          pageSize: args.pageSize ?? null,
          fixedWork: args.fixedWork,
        },
        readiness,
        results,
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  console.log(`report=${reportPath}`)
}

function printReadinessSummary(summary: IrisReadinessSummary): void {
  console.log('Readiness diagnostics')
  for (const arm of summary.arms) {
    console.log(
      `  ${arm.algorithm.padEnd(16)} target-rate=${formatRate(arm.target)} heldout-accuracy=${formatMean(arm.heldOutAccuracy)} species-collapse=${arm.speciesCollapseRuns}`
    )
  }
}

function formatRate({ rate, lower95, upper95 }: RateInterval): string {
  return `${(100 * rate).toFixed(1)}%[${(100 * lower95).toFixed(1)},${(100 * upper95).toFixed(1)}]`
}

function formatMean(interval: MeanInterval | undefined): string {
  return interval == null
    ? 'n/a'
    : `${(100 * interval.mean).toFixed(1)}%[${(100 * interval.lower95).toFixed(1)},${(100 * interval.upper95).toFixed(1)}]`
}

if (args.strict && results.some(({ result }) => result.status === 'failed')) {
  process.exitCode = 1
}

function printResult(result: IrisOracleResult): void {
  const label = result.algorithm.padEnd(16)
  if (result.status === 'failed') {
    console.log(`  ${label} FAILED ${result.error}`)
    return
  }
  const solved =
    result.firstTargetGeneration == null
      ? 'not-solved'
      : `solved-gen=${result.firstTargetGeneration}`
  const species = result.speciesStability
  console.log(
    `  ${label} selection=${result.selectionFitness.toFixed(4)}/${(100 * result.selectionAccuracy).toFixed(1)}% heldout=${result.heldOutFitness.toFixed(4)}/${(100 * result.heldOutAccuracy).toFixed(1)}% ${solved} species=${species.initialActiveSpecies}->${species.finalActiveSpecies} min=${species.minimumActiveSpecies} effective-min=${species.minimumEffectiveSpecies.toFixed(2)} extinct=${species.cumulativeExtinctSpecies} largest<=${(100 * species.maximumLargestSpeciesShare).toFixed(1)}% threshold=${species.finalSpeciationThreshold.toFixed(2)} pages=${result.performance.pages} live<=${result.performance.maximumLiveExecutorsPerWorker} page-p95=${result.performance.pageLatencyP95Ms.toFixed(1)}ms worker-util=${(100 * result.performance.approximateUtilization).toFixed(1)}% rss<=${formatBytes(result.performance.peakObservedRssBytes)} evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
}

function printDatasetManifest(
  result: Extract<IrisOracleResult, { status: 'completed' }>
): void {
  const manifest = result.datasetManifest
  console.log(
    `  dataset=${manifest.sourceDigest.slice(0, 12)} split=${manifest.splitDigest.slice(0, 12)} train=${manifest.trainingCount}[${manifest.trainingClassCounts.join(',')}] validation=${manifest.validationCount}[${manifest.validationClassCounts.join(',')}] test=${manifest.testCount}[${manifest.testClassCounts.join(',')}]`
  )
  console.log(
    `  input-zscore mean=[${manifest.inputMeans.map((value) => value.toFixed(4)).join(',')}] std=[${manifest.inputStandardDeviations.map((value) => value.toFixed(4)).join(',')}] loss=${manifest.loss} fitness=${manifest.fitness} selection=${manifest.selectionSplit} target=${manifest.targetFitness.toFixed(4)}/${(100 * manifest.targetAccuracy).toFixed(1)}% minimum-generation=${manifest.minimumTargetGeneration}`
  )
}

function printAggregates(results: readonly IrisOracleResult[]): void {
  console.log('Run aggregates')
  for (const algorithm of args.algorithms) {
    const completed = results.filter(
      (result): result is Extract<IrisOracleResult, { status: 'completed' }> =>
        result.status === 'completed' && result.algorithm === algorithm
    )
    if (completed.length === 0) continue
    const solved = completed.flatMap((result) =>
      result.firstTargetGeneration == null ? [] : [result.firstTargetGeneration]
    )
    const accuracy =
      completed.reduce((sum, result) => sum + result.heldOutAccuracy, 0) /
      completed.length
    const elapsed = median(completed.map((result) => result.elapsedMs))
    const pageLatency = median(
      completed.map(({ performance }) => performance.pageLatencyP95Ms)
    )
    const utilization = median(
      completed.map(({ performance }) => performance.approximateUtilization)
    )
    const peakRss = Math.max(
      ...completed.map(({ performance }) => performance.peakObservedRssBytes)
    )
    const generation = solved.length === 0 ? 'n/a' : median(solved).toFixed(1)
    const label = algorithm.padEnd(16)
    console.log(
      `  ${label} completed=${completed.length}/${args.runCount} target-rate=${((100 * solved.length) / args.runCount).toFixed(1)}% median-gen=${generation} mean-test-accuracy=${(100 * accuracy).toFixed(1)}% median-page-p95=${pageLatency.toFixed(1)}ms median-util=${(100 * utilization).toFixed(1)}% rss<=${formatBytes(peakRss)} median-elapsed=${(elapsed / 1000).toFixed(2)}s`
    )
  }
}

function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle]
  if (upper == null) return Number.NaN
  if (sorted.length % 2 === 1) return upper
  const lower = sorted[middle - 1]
  return lower == null ? upper : (lower + upper) / 2
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0B'
  const units = ['B', 'KiB', 'MiB', 'GiB'] as const
  let scaled = value
  let index = 0
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024
    index++
  }
  return `${scaled.toFixed(index === 0 ? 0 : 1)}${units[index]}`
}

function readGitRevision(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: process.env.INIT_CWD ?? process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}
