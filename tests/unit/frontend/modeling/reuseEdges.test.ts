import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import { reuseEdges } from '../../../../frontend/modeling/reuseEdges'

const edge = (id: string, route: number): Edge => ({ id, source: 'a', target: 'b', type: 'anchored', data: { route } })

describe('reuseEdges', () => {
  it('keeps the edge that is drawn the same, and takes the one that changed', () => {
    const before = reuseEdges([], [edge('one', 1), edge('two', 1)])
    const after = reuseEdges(before, [edge('one', 1), edge('two', 2)])
    expect(after[0]).toBe(before[0])
    expect(after[1]).not.toBe(before[1])
    expect(after[1].data).toEqual({ route: 2 })
  })

  it('gives the same answer when it is run twice on the same edges', () => {
    const before = reuseEdges([], [edge('one', 1)])
    const next = [edge('one', 2)]
    const first = reuseEdges(before, next)
    const second = reuseEdges(before, next)
    expect(first[0].data).toEqual({ route: 2 })
    expect(second[0].data).toEqual({ route: 2 })
  })

  it('keeps a pick that was made on the edge', () => {
    const before = reuseEdges([], [edge('one', 1)]).map((e) => ({ ...e, selected: true }))
    expect(reuseEdges(before, [edge('one', 1)])[0].selected).toBe(true)
    expect(reuseEdges(before, [edge('one', 2)])[0].selected).toBe(true)
  })
})
