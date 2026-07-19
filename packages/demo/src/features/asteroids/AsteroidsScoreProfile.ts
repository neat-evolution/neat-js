export type AsteroidsScoreProfileName = 'smoke' | 'development' | 'standard'

export interface AsteroidsScoreProfile {
  name: AsteroidsScoreProfileName
  episodes: number
  validationEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
  fitnessNormalizerScore: number
  achievementScore: number | null
}

export const ASTEROIDS_SMOKE_SCORE_PROFILE: AsteroidsScoreProfile = {
  name: 'smoke',
  episodes: 4,
  validationEpisodes: 4,
  testEpisodes: 20,
  maxEpisodeSteps: 512,
  fitnessNormalizerScore: 10_000,
  achievementScore: null,
}

export const ASTEROIDS_DEVELOPMENT_SCORE_PROFILE: AsteroidsScoreProfile = {
  name: 'development',
  episodes: 4,
  validationEpisodes: 8,
  testEpisodes: 20,
  maxEpisodeSteps: 4_096,
  fitnessNormalizerScore: 10_000,
  achievementScore: 9_500,
}

export const ASTEROIDS_STANDARD_SCORE_PROFILE: AsteroidsScoreProfile = {
  name: 'standard',
  episodes: 16,
  validationEpisodes: 16,
  testEpisodes: 100,
  maxEpisodeSteps: 27_000,
  fitnessNormalizerScore: 100_000,
  achievementScore: 95_000,
}

export function parseAsteroidsScoreProfile(
  value: string | undefined,
  fallback: AsteroidsScoreProfileName
): AsteroidsScoreProfile {
  const name = value ?? fallback
  if (name === 'smoke') return ASTEROIDS_SMOKE_SCORE_PROFILE
  if (name === 'development') return ASTEROIDS_DEVELOPMENT_SCORE_PROFILE
  if (name === 'standard') return ASTEROIDS_STANDARD_SCORE_PROFILE
  throw new Error(
    `Unknown Asteroids fitness profile: ${name}; expected smoke, development, or standard`
  )
}
