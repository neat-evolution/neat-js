import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import { drawMatches } from '../src/drawMatches.ts'
import { pickChampion } from '../src/pickChampion.ts'
import { pickReplays } from '../src/pickReplays.ts'
import { shareCredit } from '../src/shareCredit.ts'

describe('shareCredit', () => {
  test('divides the worth of a match among its winners', () => {
    const credit = shareCredit([
      [1, 1, 1, 0],
      [0, 0, 0, 1],
    ])
    expect(credit[3]).toBeCloseTo(2)
    expect(credit[0]).toBeCloseTo(2 / 3)
  })

  test('gives 1 on average, and nothing for a match that everybody lost', () => {
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
    expect(sum(shareCredit([[1, 0.8, 0.2]]))).toBeCloseTo(3)
    expect(shareCredit([[0, 0]])).toEqual([0, 0])
    expect(shareCredit([])).toEqual([])
  })
})

describe('pickReplays', () => {
  // Players 0 and 1 are the good ones of eight.
  const credit = [4, 3, 1, 1, 1, 1, 1, 1]
  const others = [0, 0, 0, 0, 0]

  test('picks what the good players lost and another one did not, worst first', () => {
    const results = [
      [1, 1, 0, ...others],
      [0, 1, 0, ...others],
      [0, 0, 0.8, ...others],
    ]
    expect(pickReplays(results, credit, 10)).toEqual([2, 1])
    expect(pickReplays(results, credit, 1)).toEqual([2])
  })

  test('leaves out a match that nobody did better in', () => {
    expect(pickReplays([new Array(8).fill(0)], credit, 10)).toEqual([])
  })

  test('leaves out a match where they are only a little behind', () => {
    expect(pickReplays([[0.8, 0.8, 1, ...others]], credit, 10)).toEqual([])
    expect(pickReplays([[0.4, 0.4, 1, ...others]], credit, 10)).toEqual([0])
  })
})

describe('drawMatches', () => {
  const draw = (seats: number, champions: string[], count = 200) =>
    drawMatches({ count, seats, champions }, createRNG('draw'))

  test('plays every game from each seat, with the same luck and opponents', () => {
    const [first, second, third, next] = draw(3, ['a', 'b'])
    expect([first?.seat, second?.seat, third?.seat]).toEqual([0, 1, 2])
    expect(second).toEqual({ ...first, seat: 1 })
    expect(third).toEqual({ ...first, seat: 2 })
    expect(next?.seed).not.toBe(first?.seed)
  })

  test('fills the other seats with champions and with random players', () => {
    const opponents = draw(4, ['a', 'b']).map((match) => match.opponents)
    expect(opponents.every((others) => others.length === 3)).toBe(true)
    expect(new Set(opponents.flat())).toEqual(new Set(['a', 'b', undefined]))
  })

  test('needs no champions and no opponents', () => {
    expect(new Set(draw(2, []).flatMap((match) => match.opponents))).toEqual(
      new Set([undefined])
    )
    expect(draw(1, ['a'])[0]?.opponents).toEqual([])
  })

  test('gives as many matches as asked, and the same for the same seed', () => {
    expect(draw(2, ['a'], 7)).toHaveLength(7)
    expect(draw(2, ['a'])).toEqual(draw(2, ['a']))
  })
})

describe('pickChampion', () => {
  test('takes the fewest lost matches before the most won ones', () => {
    const results = [
      [1, 0.8, 0.8],
      [1, 0.8, 1],
      [0, 0.8, 0.8],
    ]
    expect(pickChampion(results)).toBe(2)
    expect(pickChampion([])).toBe(-1)
  })

  test('breaks exact ties with the optional tiebreaker', () => {
    const results = [
      [1, 0.5],
      [0.5, 1],
    ]
    expect(pickChampion(results, [0.8, 1.4])).toBe(1)
    expect(pickChampion(results, [1.4, 0.8])).toBe(0)
  })
})
