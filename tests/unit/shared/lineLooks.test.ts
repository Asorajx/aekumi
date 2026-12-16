import { describe, expect, it } from 'vitest'
import { LOOK_KEYS } from '../../../shared/lineLooks'
import { LineLook } from '../../../shared/schema'


describe('LOOK_KEYS', () => {
  it('keeps bends, and refuses too many or ones that are not numbers', () => {
    expect(LineLook.parse({ bends: [{ x: 10, y: 20 }] }).bends).toEqual([{ x: 10, y: 20 }])
    expect(LineLook.safeParse({ bends: Array.from({ length: 21 }, () => ({ x: 0, y: 0 })) }).success).toBe(false)
    expect(LineLook.safeParse({ bends: [{ x: Number.NaN, y: 0 }] }).success).toBe(false)
  })

  it('knows every part of a look', () => {
    expect([...LOOK_KEYS].sort()).toEqual(['bends', 'dashed', 'drawnFrom', 'drawnTo', 'elbow', 'elbowAt', 'elbowOut', 'endEnd', 'fromAnchor', 'labelAt', 'labelWidth', 'startEnd', 'toAnchor', 'width'])
  })
})
