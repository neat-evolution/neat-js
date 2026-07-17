import { describe, expect, test } from 'vitest'
import { resolveLearningInheritance } from '../src/index.js'

describe('learning inheritance runtime metadata', () => {
  test('retains Lamarckian behavior for direct factory use', () => {
    expect(resolveLearningInheritance(undefined)).toBe('lamarckian')
  })

  test('preserves explicit session inheritance', () => {
    expect(resolveLearningInheritance('baldwinian')).toBe('baldwinian')
    expect(resolveLearningInheritance('lamarckian')).toBe('lamarckian')
  })

  test('rejects invalid runtime inheritance', () => {
    expect(() => resolveLearningInheritance('darwinian')).toThrow(
      'inheritance must be'
    )
  })
})
