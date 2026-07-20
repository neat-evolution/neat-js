import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import { gunzipSync, gzipSync } from 'node:zlib'
import {
  type AsteroidsPPOCampaignCheckpoint,
  type AsteroidsPPOCampaignPhase,
  type AsteroidsPPOCampaignRunReport,
  asteroidsPPOCampaignSeeds,
  runAsteroidsPPOCampaignRun,
} from '../asteroids/AsteroidsPPOCampaign.js'

interface Args {
  campaignId: string
  phase: AsteroidsPPOCampaignPhase
  runSeed?: string
  allSeeds: boolean
  totalDecisions?: number
  validationIntervalDecisions?: number
  validationEpisodes?: number
  heldOutEpisodes?: number
  evaluationMaxEpisodeSteps?: number
  frozenConfigurationHash?: string
  outputDirectory: string
  resumePath?: string
}

const args = parseArgs(process.argv.slice(2))
const root = resolve(
  process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
  args.outputDirectory
)
await mkdir(root, { recursive: true })
const runSeeds = args.allSeeds
  ? asteroidsPPOCampaignSeeds(args.phase)
  : [args.runSeed ?? asteroidsPPOCampaignSeeds(args.phase)[0] ?? 'smoke-00']
if (args.resumePath != null && runSeeds.length !== 1) {
  throw new Error('Campaign resume requires exactly one run seed')
}

const reports: AsteroidsPPOCampaignRunReport[] = []
for (const runSeed of runSeeds) {
  const checkpointPath = resolve(root, `${runSeed}.checkpoint.bin.gz`)
  const reportPath = resolve(root, `${runSeed}.report.json`)
  const resume =
    args.resumePath == null
      ? undefined
      : (deserialize(
          Uint8Array.from(
            gunzipSync(
              Uint8Array.from(await readFile(resolve(args.resumePath)))
            )
          )
        ) as AsteroidsPPOCampaignCheckpoint)
  console.log(
    `Asteroids PPO campaign=${args.campaignId} phase=${args.phase} seed=${runSeed}`
  )
  const report = await runAsteroidsPPOCampaignRun({
    campaignId: args.campaignId,
    phase: args.phase,
    runSeed,
    ...(args.totalDecisions == null
      ? {}
      : { totalDecisions: args.totalDecisions }),
    ...(args.validationIntervalDecisions == null
      ? {}
      : {
          validationIntervalDecisions: args.validationIntervalDecisions,
        }),
    ...(args.validationEpisodes == null
      ? {}
      : { validationEpisodes: args.validationEpisodes }),
    ...(args.heldOutEpisodes == null
      ? {}
      : { heldOutEpisodes: args.heldOutEpisodes }),
    ...(args.evaluationMaxEpisodeSteps == null
      ? {}
      : { evaluationMaxEpisodeSteps: args.evaluationMaxEpisodeSteps }),
    ...(args.frozenConfigurationHash == null
      ? {}
      : { frozenConfigurationHash: args.frozenConfigurationHash }),
    ...(resume == null ? {} : { resume }),
    onProgress(progress) {
      const eta = Number.isFinite(progress.estimatedRemainingMs)
        ? `${(progress.estimatedRemainingMs / 60_000).toFixed(1)}m`
        : 'unknown'
      console.log(
        `  ${(100 * progress.fractionComplete).toFixed(1)}% decisions=${progress.decisions}/${progress.totalDecisions} frames=${progress.emulatorFrames} rate=${progress.decisionsPerSecond.toFixed(1)}/s eta=${eta}`
      )
    },
    async onCheckpoint(checkpoint) {
      await writeCheckpointAtomic(checkpointPath, checkpoint)
    },
  })
  reports.push(report)
  await writeReport(reportPath, report)
  console.log(
    `  selected=${report.selection.decisions}:${report.selection.validationMeanReturn.toFixed(1)} held-out=${report.heldOut.meanReturn.toFixed(1)} frozen=${report.frozenInitialHeldOut.meanReturn.toFixed(1)} delta=${(report.heldOut.meanReturn - report.frozenInitialHeldOut.meanReturn).toFixed(1)} config=${report.configurationHash} elapsed=${(report.elapsedMs / 60_000).toFixed(1)}m`
  )
}

await writeFile(
  resolve(root, 'manifest.json'),
  `${JSON.stringify(
    {
      version: 1,
      campaignId: args.campaignId,
      phase: args.phase,
      configurationHashes: Array.from(
        new Set(reports.map(({ configurationHash }) => configurationHash))
      ),
      heldOutSummary: summarize(
        reports.map(({ heldOut }) => heldOut.meanReturn)
      ),
      frozenInitialHeldOutSummary: summarize(
        reports.map(
          ({ frozenInitialHeldOut }) => frozenInitialHeldOut.meanReturn
        )
      ),
      pairedHeldOutImprovementSummary: summarize(
        reports.map(
          ({ frozenInitialHeldOut, heldOut }) =>
            heldOut.meanReturn - frozenInitialHeldOut.meanReturn
        )
      ),
      validationCurve: aggregateValidationCurve(reports),
      runs: reports.map((report) => ({
        runSeed: report.runSeed,
        report: `${report.runSeed}.report.json`,
        checkpoint: `${report.runSeed}.checkpoint.bin.gz`,
        heldOutMeanReturn: report.heldOut.meanReturn,
        frozenInitialHeldOutMeanReturn: report.frozenInitialHeldOut.meanReturn,
        heldOutImprovement:
          report.heldOut.meanReturn - report.frozenInitialHeldOut.meanReturn,
        selectedDecisions: report.selection.decisions,
        selectedValidationMeanReturn: report.selection.validationMeanReturn,
        elapsedMs: report.elapsedMs,
      })),
    },
    null,
    2
  )}\n`,
  'utf8'
)

async function writeCheckpointAtomic(
  path: string,
  checkpoint: AsteroidsPPOCampaignCheckpoint
): Promise<void> {
  const temporaryPath = `${path}.tmp-${process.pid}`
  await writeFile(
    temporaryPath,
    Uint8Array.from(
      gzipSync(Uint8Array.from(serialize(checkpoint)), { level: 6 })
    )
  )
  await rename(temporaryPath, path)
}

async function writeReport(
  path: string,
  report: AsteroidsPPOCampaignRunReport
): Promise<void> {
  const { finalCheckpoint, ...boundedReport } = report
  await writeFile(
    path,
    `${JSON.stringify(
      {
        ...boundedReport,
        finalCheckpoint: {
          version: finalCheckpoint.version,
          decisions: finalCheckpoint.session.decisions,
          continuation: finalCheckpoint.session.continuation,
          learnerVersion: finalCheckpoint.session.learner.version,
          optimizerUpdateStep:
            finalCheckpoint.session.learner.trainer.optimizer.updateStep,
          selection: {
            decisions: finalCheckpoint.selection.decisions,
            validationMeanReturn:
              finalCheckpoint.selection.validationMeanReturn,
          },
        },
      },
      null,
      2
    )}\n`,
    'utf8'
  )
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    campaignId: 'asteroids-ppo-v1',
    phase: 'smoke',
    allSeeds: false,
    outputDirectory: 'artifacts/asteroids-ppo-v1',
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--all-seeds') {
      args.allSeeds = true
    } else if (arg === '--campaign' && next != null) {
      args.campaignId = next
      index++
    } else if (arg === '--phase' && next != null) {
      args.phase = campaignPhase(next)
      index++
    } else if (arg === '--seed' && next != null) {
      args.runSeed = next
      index++
    } else if (arg === '--decisions' && next != null) {
      args.totalDecisions = positiveInteger(next, 'decisions')
      index++
    } else if (arg === '--validation-interval' && next != null) {
      args.validationIntervalDecisions = positiveInteger(
        next,
        'validation interval'
      )
      index++
    } else if (arg === '--validation-episodes' && next != null) {
      args.validationEpisodes = positiveInteger(next, 'validation episodes')
      index++
    } else if (arg === '--held-out-episodes' && next != null) {
      args.heldOutEpisodes = positiveInteger(next, 'held-out episodes')
      index++
    } else if (arg === '--evaluation-steps' && next != null) {
      args.evaluationMaxEpisodeSteps = positiveInteger(next, 'evaluation steps')
      index++
    } else if (arg === '--frozen-config-hash' && next != null) {
      args.frozenConfigurationHash = next
      index++
    } else if (arg === '--output' && next != null) {
      args.outputDirectory = next
      index++
    } else if (arg === '--resume' && next != null) {
      args.resumePath = next
      index++
    } else {
      throw new Error(`Unknown Asteroids PPO campaign argument: ${arg}`)
    }
  }
  return args
}

function campaignPhase(value: string): AsteroidsPPOCampaignPhase {
  if (
    value !== 'smoke' &&
    value !== 'development' &&
    value !== 'confirmation'
  ) {
    throw new Error(`Unknown Asteroids PPO campaign phase: ${value}`)
  }
  return value
}

function positiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer`)
  }
  return parsed
}

function aggregateValidationCurve(
  reports: readonly AsteroidsPPOCampaignRunReport[]
) {
  const byDecision = new Map<number, number[]>()
  for (const report of reports) {
    for (const validation of report.validations) {
      const scores = byDecision.get(validation.decisions) ?? []
      scores.push(validation.result.meanReturn)
      byDecision.set(validation.decisions, scores)
    }
  }
  return Array.from(byDecision, ([decisions, scores]) => ({
    decisions,
    ...summarize(scores),
  })).sort((left, right) => left.decisions - right.decisions)
}

function summarize(values: readonly number[]) {
  if (values.length === 0) {
    return {
      count: 0,
      mean: 0,
      standardDeviation: 0,
      median: 0,
      confidence95: [0, 0] as const,
    }
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance =
    values.length <= 1
      ? 0
      : values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
        (values.length - 1)
  const standardDeviation = Math.sqrt(variance)
  const margin = 1.96 * (standardDeviation / Math.sqrt(values.length))
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0
      ? ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
      : (sorted[middle] as number)
  return {
    count: values.length,
    mean,
    standardDeviation,
    median,
    confidence95: [mean - margin, mean + margin] as const,
  }
}
