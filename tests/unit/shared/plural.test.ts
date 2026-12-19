import { describe, expect, it } from 'vitest'
import { plural } from '../../../shared/plural'

describe('plural', () => {
  it('writes one without an s', () => {
    expect(plural(1, 'task')).toBe('1 task')
  })

  it('adds an s for zero and for many', () => {
    expect(plural(0, 'task')).toBe('0 tasks')
    expect(plural(3, 'task')).toBe('3 tasks')
  })
})
