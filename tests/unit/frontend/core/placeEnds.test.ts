import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Element, Op, Snapshot } from '../../../../shared/schema'
import { getModel, loadModel, placeEnds, redo, undo } from '../../../../frontend/core/model'
import { lineKey } from '../../../../frontend/core/reducer'


/* =========================
   Fixtures
   ========================= */

const part = (id: string): Element => ({ id, type: 'component', name: id, description: '', parentId: null, properties: { technology: 'Service' } })
const anchor = (side: 'left' | 'right' | 'top' | 'bottom', offset = 0.5) => ({ side, offset })

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: ['a', 'b', 'c'].map(part),
  relationships: [{ id: 'r1', type: 'uses', from: 'a', to: 'b' }, { id: 'r2', type: 'uses', from: 'b', to: 'c' }],
  diagrams: [{ id: 'd1', type: 'architecture', name: 'One', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 400, y: 0 }, { elementId: 'c', x: 800, y: 0 }] }],
  lines: [{ diagramId: 'd1', relationshipId: 'r1', dashed: true }],
  tasks: [],
}

const written: Op[][] = []

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write: vi.fn(async (ops: Op[]) => { written.push(ops) }) } })
  written.length = 0
  loadModel(structuredClone(snapshot))
})

const line = (id: string) => getModel().lines[lineKey('d1', id)]


/* =========================
   Placing ends
   ========================= */

describe('placeEnds', () => {
  it('stores the ends like ends drawn by hand, keeps how the line looks, and is one undo step', () => {
    placeEnds('d1', { r1: { drawnFrom: anchor('bottom', 0.25) }, r2: { drawnFrom: anchor('top', 0.75), drawnTo: anchor('left') } })
    expect(line('r1')).toEqual({ diagramId: 'd1', relationshipId: 'r1', dashed: true, drawnFrom: anchor('bottom', 0.25) })
    expect(line('r2')).toMatchObject({ drawnFrom: anchor('top', 0.75), drawnTo: anchor('left') })
    expect(written).toHaveLength(1)
    undo()
    expect(line('r1')).toEqual(snapshot.lines![0])
    expect(line('r2')).toBeUndefined()
    redo()
    expect(line('r2')).toMatchObject({ drawnTo: anchor('left') })
  })

  it('does nothing when no line is given', () => {
    placeEnds('d1', {})
    placeEnds('d1', { missing: { drawnFrom: anchor('top') } })
    expect(written).toHaveLength(0)
  })
})
