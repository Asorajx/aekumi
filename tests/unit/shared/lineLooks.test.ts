import { describe, expect, it } from 'vitest'
import { LOOK_KEYS } from '../../../shared/lineLooks'


describe('LOOK_KEYS', () => {
  it('knows every part of a look', () => {
    expect([...LOOK_KEYS].sort()).toEqual(['dashed', 'drawnFrom', 'drawnTo', 'elbow', 'elbowAt', 'elbowOut', 'endEnd', 'fromAnchor', 'labelAt', 'labelWidth', 'startEnd', 'toAnchor', 'width'])
  })
})
