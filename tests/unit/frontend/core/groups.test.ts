import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Element, Snapshot } from '../../../../shared/schema'
import { getModel, groupNodes, loadModel, moveNodes, pasteAsReference, redo, ungroupNodes, undo } from '../../../../frontend/core/model'


/* =========================
   Fixtures
   ========================= */

const cls = (id: string): Element => ({ id, type: 'class', name: id.toUpperCase(), description: '', parentId: null, properties: { attributes: [], operations: [] } })
const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: ['a', 'b', 'c', 'd'].map(cls),
  relationships: [],
  diagrams: [
    { id: 'd1', type: 'class', name: 'One', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 200, y: 0 }, { elementId: 'c', x: 400, y: 0 }, { elementId: 'd', x: 600, y: 0 }] },
    { id: 'd2', type: 'class', name: 'Two', nodes: [] },
  ],
  lines: [],
  tasks: [],
}
// The store sends every change to the project file; the tests replace that.
beforeEach(() => vi.stubGlobal('window', { aekumi: { write: async () => {} } }))

const groupOf = (diagramId: string, id: string) => getModel().diagrams[diagramId].nodes.find((n) => n.elementId === id)?.groupId


/* =========================
   Group and ungroup
   ========================= */

describe('groupNodes', () => {
  beforeEach(() => loadModel(structuredClone(snapshot)))

  it('puts the boxes in one group and leaves the others out', () => {
    groupNodes('d1', ['a', 'b'])
    expect(groupOf('d1', 'a')).toBeTruthy()
    expect(groupOf('d1', 'a')).toBe(groupOf('d1', 'b'))
    expect(groupOf('d1', 'c')).toBeUndefined()
  })

  it('does nothing for fewer than two boxes', () => {
    expect(groupNodes('d1', ['a'])).toEqual([])
    expect(groupOf('d1', 'a')).toBeUndefined()
  })

  it('takes in the whole of a group that a box is in, and has no group left over', () => {
    groupNodes('d1', ['a', 'b'])
    groupNodes('d1', ['b', 'c'])
    expect(new Set(['a', 'b', 'c'].map((id) => groupOf('d1', id))).size).toBe(1)
    expect(groupOf('d1', 'd')).toBeUndefined()
  })

  it('is one undo step, and redo puts it back', () => {
    groupNodes('d1', ['a', 'b', 'c'])
    const group = groupOf('d1', 'a')
    undo()
    expect(['a', 'b', 'c'].map((id) => groupOf('d1', id))).toEqual([undefined, undefined, undefined])
    redo()
    expect(['a', 'b', 'c'].map((id) => groupOf('d1', id))).toEqual([group, group, group])
  })

  it('keeps the group when boxes are moved', () => {
    groupNodes('d1', ['a', 'b'])
    const group = groupOf('d1', 'a')
    moveNodes('d1', [{ elementId: 'a', x: 20, y: 30 }])
    expect(groupOf('d1', 'a')).toBe(group)
  })

  it('is not carried into another diagram when the boxes are put there', () => {
    groupNodes('d1', ['a', 'b'])
    pasteAsReference('d1', ['a', 'b'], 'd2', 20)
    expect(groupOf('d2', 'a')).toBeUndefined()
  })
})

describe('ungroupNodes', () => {
  beforeEach(() => loadModel(structuredClone(snapshot)))

  it('frees every box of the groups that the boxes are in', () => {
    groupNodes('d1', ['a', 'b', 'c'])
    ungroupNodes('d1', ['a'])
    expect(['a', 'b', 'c'].map((id) => groupOf('d1', id))).toEqual([undefined, undefined, undefined])
  })

  it('leaves other groups alone, and is one undo step', () => {
    groupNodes('d1', ['a', 'b'])
    groupNodes('d1', ['c', 'd'])
    const other = groupOf('d1', 'c')
    ungroupNodes('d1', ['a'])
    expect(groupOf('d1', 'c')).toBe(other)
    undo()
    expect(groupOf('d1', 'a')).toBeTruthy()
  })

  it('does nothing when no box is in a group', () => {
    expect(ungroupNodes('d1', ['a'])).toEqual([])
  })
})
