import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Element, Op, Snapshot } from '../../../../shared/schema'
import { arrangeNodes, getModel, loadModel, redo, undo } from '../../../../frontend/core/model'
import { lineKey } from '../../../../frontend/core/reducer'


/* =========================
   Fixtures
   ========================= */

const cls = (id: string): Element => ({ id, type: 'class', name: id, description: '', parentId: null, properties: { attributes: [], operations: [] } })
const anchor = (side: 'left' | 'right' | 'top' | 'bottom') => ({ side, offset: 0.5 })

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: ['a', 'b', 'c'].map(cls),
  relationships: [{ id: 'r1', type: 'association', from: 'a', to: 'b' }, { id: 'r2', type: 'association', from: 'b', to: 'c' }],
  diagrams: [{ id: 'd1', type: 'class', name: 'One', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 400, y: 0, width: 200, height: 120 }, { elementId: 'c', x: 800, y: 0 }] }],
  lines: [
    { diagramId: 'd1', relationshipId: 'r1', fromAnchor: anchor('right'), drawnFrom: anchor('right'), toAnchor: anchor('left'), dashed: true },
    { diagramId: 'd1', relationshipId: 'r2', drawnTo: anchor('top') },
  ],
  tasks: [],
}

const written: Op[][] = []

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write: vi.fn(async (ops: Op[]) => { written.push(ops) }) } })
  written.length = 0
  loadModel(structuredClone(snapshot))
})

const nodes = () => getModel().diagrams.d1.nodes
const line = (id: string) => getModel().lines[lineKey('d1', id)]


/* =========================
   Arranging boxes
   ========================= */

describe('arrangeNodes', () => {
  it('moves the boxes, keeps the size of one that is not given a size, and is one undo step', () => {
    arrangeNodes('d1', [{ id: 'a', x: 100, y: 200 }, { id: 'b', x: 300, y: 400 }], {})
    expect(nodes().find((n) => n.elementId === 'a')).toEqual({ elementId: 'a', x: 100, y: 200 })
    expect(nodes().find((n) => n.elementId === 'b')).toEqual({ elementId: 'b', x: 300, y: 400, width: 200, height: 120 })
    expect(nodes().find((n) => n.elementId === 'c')).toEqual({ elementId: 'c', x: 800, y: 0 })
    expect(written).toHaveLength(1)
    undo()
    expect(nodes()).toEqual(snapshot.diagrams[0].nodes)
    redo()
    expect(nodes().find((n) => n.elementId === 'a')).toMatchObject({ x: 100, y: 200 })
  })

  it('gives a boundary the size it needs', () => {
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 0, width: 300, height: 200 }, { id: 'c', x: 10, y: 10 }], {})
    expect(nodes().find((n) => n.elementId === 'a')).toEqual({ elementId: 'a', x: 0, y: 0, width: 300, height: 200 })
    undo()
    expect(nodes()).toEqual(snapshot.diagrams[0].nodes)
  })

  it('lets go of the ends of the lines that were given, and Undo puts the lines back exactly', () => {
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 100 }], { r1: { fromAnchor: null, drawnFrom: null } })
    expect(line('r1')).toEqual({ diagramId: 'd1', relationshipId: 'r1', toAnchor: anchor('left'), dashed: true })
    expect(line('r2')).toEqual(snapshot.lines![1])
    undo()
    expect(line('r1')).toEqual(snapshot.lines![0])
    expect(nodes()).toEqual(snapshot.diagrams[0].nodes)
  })

  it('stores the ends Tidy picked with the new places, as one undo step, over the ends that were let go', () => {
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 100 }], { r1: { fromAnchor: null, drawnFrom: null } }, { r1: { drawnFrom: anchor('bottom') }, r2: { drawnFrom: anchor('top') } })
    expect(nodes().find((n) => n.elementId === 'a')).toMatchObject({ y: 100 })
    expect(line('r1')).toEqual({ diagramId: 'd1', relationshipId: 'r1', toAnchor: anchor('left'), dashed: true, drawnFrom: anchor('bottom') })
    expect(line('r2')).toMatchObject({ drawnFrom: anchor('top'), drawnTo: anchor('top') })
    expect(written).toHaveLength(1)
    undo()
    expect(line('r1')).toEqual(snapshot.lines![0])
    expect(line('r2')).toEqual(snapshot.lines![1])
    expect(nodes()).toEqual(snapshot.diagrams[0].nodes)
  })

  it('stores the ends Tidy picked even when no box moved, but does nothing when there are none', () => {
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 0 }], {}, {})
    expect(written).toHaveLength(0)
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 0 }], {}, { r2: { drawnFrom: anchor('bottom') } })
    expect(line('r2')).toMatchObject({ drawnFrom: anchor('bottom') })
    expect(written).toHaveLength(1)
  })

  it('removes the line when nothing is left on it, and Undo brings it back', () => {
    arrangeNodes('d1', [{ id: 'c', x: 800, y: 100 }], { r2: { drawnTo: null } })
    expect(line('r2')).toBeUndefined()
    undo()
    expect(line('r2')).toEqual(snapshot.lines![1])
  })

  it('leaves boxes that are not given exactly as they were', () => {
    arrangeNodes('d1', [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 60, y: 60 }], {})
    expect(nodes().find((n) => n.elementId === 'c')).toEqual(snapshot.diagrams[0].nodes[2])
  })

  it('does nothing, and records no step, when nothing would change', () => {
    arrangeNodes('d1', [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 400, y: 0 }], {})
    expect(written).toHaveLength(0)
    undo()
    expect(nodes()).toEqual(snapshot.diagrams[0].nodes)
  })

  it('skips a box that is not on the diagram', () => {
    arrangeNodes('d1', [{ id: 'nobody', x: 1, y: 1 }, { id: 'a', x: 10, y: 10 }], {})
    expect(nodes()).toHaveLength(3)
    expect(nodes().find((n) => n.elementId === 'a')).toMatchObject({ x: 10, y: 10 })
  })
})
