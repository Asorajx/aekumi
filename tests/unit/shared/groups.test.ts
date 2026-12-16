import { describe, expect, it } from 'vitest'
import { groupMates, groupsOf } from '../../../shared/groups'
import type { DiagramNode } from '../../../shared/schema'


/* =========================
   Fixtures
   ========================= */

const node = (elementId: string, groupId?: string): DiagramNode => ({ elementId, x: 0, y: 0, ...(groupId && { groupId }) })
const nodes = [node('a', 'g1'), node('b', 'g1'), node('c'), node('d', 'g2'), node('e', 'g2'), node('f', 'g2')]


/* =========================
   Boxes that go together
   ========================= */

describe('groupMates', () => {
  it('adds the other boxes of a group to a box that is in one', () => {
    expect(groupMates(nodes, ['a']).sort()).toEqual(['a', 'b'])
  })

  it('adds the boxes of every group that is touched, and keeps boxes that are in none', () => {
    expect(groupMates(nodes, ['b', 'c', 'e']).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })

  it('leaves out a box that is not on the diagram, and does nothing for no boxes', () => {
    expect(groupMates(nodes, ['zzz'])).toEqual(['zzz'])
    expect(groupMates(nodes, [])).toEqual([])
  })
})

describe('groupsOf', () => {
  it('lists the groups that the boxes are in, once each', () => {
    expect(groupsOf(nodes, ['a', 'b', 'c', 'e']).sort()).toEqual(['g1', 'g2'])
    expect(groupsOf(nodes, ['c'])).toEqual([])
  })
})
