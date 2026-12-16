import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lineKey } from '../../../../frontend/core/reducer'
import type { Element, Op, Snapshot } from '../../../../shared/schema'
import { Relationship } from '../../../../shared/schema'
import { canReverse, getModel, loadModel, pasteAsReference, pasteElements, resetRoute, reverseRelationship, setStereotype, undo, updateElement, updateLine, updateRelationship } from '../../../../frontend/core/model'


/* =========================
   Fixtures
   ========================= */

const cls = (id: string, name: string): Element => ({ id, type: 'class', name, description: '', parentId: null, properties: { attributes: [], operations: [] } })
const container: Element = { id: 'app', type: 'container', name: 'App', description: '', parentId: null, properties: { technology: '' } }
const store: Element = { id: 'db', type: 'datastore', name: 'Database', description: '', parentId: null, properties: { technology: '' } }

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: [cls('a', 'Order'), cls('b', 'Line'), container, store],
  relationships: [
    { id: 'r1', type: 'composition', from: 'a', to: 'b' },
    { id: 'r2', type: 'uses', from: 'app', to: 'db' },
  ],
  diagrams: [
    { id: 'd1', type: 'class', name: 'One', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 300, y: 0 }] },
    { id: 'd2', type: 'class', name: 'Two', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 0, y: 300 }] },
  ],
  tasks: [],
}

const write = vi.fn<(ops: Op[]) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write } })
  write.mockClear()
  loadModel(structuredClone(snapshot))
})

const relationship = (id = 'r1') => getModel().relationships[id]
const line = (diagram: string, id = 'r1') => getModel().lines[lineKey(diagram, id)]


/* =========================
   Text on a relationship
   ========================= */

describe('the text on a relationship', () => {
  it('can have a label, a role and a multiplicity at each end', () => {
    expect(Relationship.parse({ id: 'r', type: 'association', from: 'a', to: 'b', label: 'places', fromRole: 'buyer', toRole: 'order', fromMultiplicity: '1', toMultiplicity: '0..*' })).toMatchObject({ label: 'places', toMultiplicity: '0..*' })
    expect(Relationship.parse({ id: 'r', type: 'association', from: 'a', to: 'b' }).label).toBeUndefined() // Old projects have none.
  })

  it('is saved on the relationship, and undo puts it back', () => {
    updateRelationship('r1', { label: 'contains', fromMultiplicity: '1', toMultiplicity: '1..*' })
    expect(relationship()).toMatchObject({ type: 'composition', from: 'a', to: 'b', label: 'contains', fromMultiplicity: '1', toMultiplicity: '1..*' })
    undo()
    expect(relationship()).toEqual({ id: 'r1', type: 'composition', from: 'a', to: 'b' })
  })

  it('clears a field that is made empty, so nothing blank is kept', () => {
    updateRelationship('r1', { label: 'contains', fromRole: 'whole' })
    updateRelationship('r1', { label: '' })
    expect(relationship()).not.toHaveProperty('label')
    expect(relationship().fromRole).toBe('whole')
  })

  it('makes typing one undo step', () => {
    updateRelationship('r1', { label: 'c' })
    updateRelationship('r1', { label: 'co' })
    updateRelationship('r1', { label: 'con' })
    undo()
    expect(relationship()).not.toHaveProperty('label')
  })

  it('writes nothing when nothing changes, and ignores a relationship that is not there', () => {
    updateRelationship('r1', { label: 'x' })
    write.mockClear()
    updateRelationship('r1', { label: 'x' })
    updateRelationship('nowhere', { label: 'x' })
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps the kind and the ends when the text changes', () => {
    updateRelationship('r1', { toRole: 'lines' })
    expect(relationship()).toMatchObject({ type: 'composition', from: 'a', to: 'b' })
  })
})


/* =========================
   Reversing a relationship
   ========================= */

describe('reverseRelationship', () => {
  it('swaps the two ends, with their roles and multiplicities', () => {
    updateRelationship('r1', { label: 'contains', fromRole: 'whole', toRole: 'part', fromMultiplicity: '1', toMultiplicity: '*' })
    reverseRelationship('r1')
    expect(relationship()).toEqual({ id: 'r1', type: 'composition', from: 'b', to: 'a', label: 'contains', fromRole: 'part', toRole: 'whole', fromMultiplicity: '*', toMultiplicity: '1' })
  })

  it('keeps each end where it was drawn in every diagram, so the line does not jump', () => {
    updateLine('d1', 'r1', { fromAnchor: { side: 'right', offset: 0.25 }, drawnTo: { side: 'left', offset: 0.75 }, elbowAt: 0.25, dashed: true, labelAt: 0.25, labelWidth: 90 })
    updateLine('d2', 'r1', { toAnchor: { side: 'top', offset: 0.5 } })
    reverseRelationship('r1')
    expect(line('d1')).toMatchObject({ toAnchor: { side: 'right', offset: 0.25 }, drawnFrom: { side: 'left', offset: 0.75 }, elbowAt: 0.75, dashed: true, labelAt: 0.75, labelWidth: 90 })
    expect(line('d1').fromAnchor).toBeUndefined()
    expect(line('d1').drawnTo).toBeUndefined()
    expect(line('d2')).toMatchObject({ fromAnchor: { side: 'top', offset: 0.5 } })
    expect(line('d2').toAnchor).toBeUndefined()
  })

  it('is one undo step that puts back the relationship and every line', () => {
    updateRelationship('r1', { fromRole: 'whole' })
    updateLine('d1', 'r1', { fromAnchor: { side: 'right', offset: 0.25 }, elbowAt: 0.25 })
    updateLine('d2', 'r1', { toAnchor: { side: 'top', offset: 0.5 } })
    const before = structuredClone(getModel())
    reverseRelationship('r1')
    undo()
    expect(getModel().relationships).toEqual(before.relationships)
    expect(getModel().lines).toEqual(before.lines)
  })

  it('keeps the kind when the other direction allows it, which a line between classes always does', () => {
    reverseRelationship('r1')
    expect(relationship().type).toBe('composition')
  })

  it('is refused when the rules do not allow the other direction, and changes nothing', () => {
    expect(canReverse('r2')).toBe(false) // A datastore cannot use a container.
    write.mockClear()
    reverseRelationship('r2')
    expect(relationship('r2')).toEqual({ id: 'r2', type: 'uses', from: 'app', to: 'db' })
    expect(write).not.toHaveBeenCalled()
  })

  it('says a line between classes can be reversed, and one that is not there cannot', () => {
    expect(canReverse('r1')).toBe(true)
    expect(canReverse('nowhere')).toBe(false)
  })
})


/* =========================
   Stereotype
   ========================= */

describe('a stereotype', () => {
  const stereotype = () => {
    const el = getModel().elements.a
    return el.type === 'class' ? el.properties.stereotype : undefined
  }

  it('can be any text, as well as boundary, control and entity', () => {
    setStereotype('a', 'service')
    expect(stereotype()).toBe('service')
    setStereotype('a', 'boundary')
    expect(stereotype()).toBe('boundary')
  })

  it('is left off when it is blank, and the text around it is trimmed', () => {
    setStereotype('a', '  value object ')
    expect(stereotype()).toBe('value object')
    setStereotype('a', '   ')
    expect(stereotype()).toBeUndefined()
    setStereotype('a')
    expect(stereotype()).toBeUndefined()
  })

  it('is one undo step', () => {
    setStereotype('a', 'service')
    undo()
    expect(stereotype()).toBeUndefined()
  })

  it('is kept when the class is renamed and described', () => {
    setStereotype('a', 'service')
    updateElement('a', { name: 'Basket', description: 'What is bought' })
    expect(stereotype()).toBe('service')
    expect(getModel().elements.a).toMatchObject({ name: 'Basket', description: 'What is bought' })
  })
})


/* =========================
   Reset route
   ========================= */

describe('resetRoute', () => {
  beforeEach(() => loadModel(snapshot))

  it('puts the route of a line back, and keeps how it looks and where its name is', () => {
    updateLine('d1', 'r1', { bends: [{ x: 100, y: 100 }], elbowAt: 0.25, elbowOut: 30, fromAnchor: { side: 'right', offset: 0.25 }, toAnchor: { side: 'left', offset: 0.5 }, drawnFrom: { side: 'right', offset: 0.5 }, dashed: true, labelAt: 0.3 })
    resetRoute('d1', 'r1')
    expect(getModel().lines[lineKey('d1', 'r1')]).toMatchObject({ dashed: true, labelAt: 0.3 })
    const look = getModel().lines[lineKey('d1', 'r1')]
    for (const key of ['bends', 'elbowAt', 'elbowOut', 'fromAnchor', 'toAnchor', 'drawnFrom', 'drawnTo'] as const) expect(look[key]).toBeUndefined()
  })

  it('is one undo step', () => {
    vi.useFakeTimers()
    updateLine('d1', 'r1', { bends: [{ x: 100, y: 100 }], elbowAt: 0.25 })
    vi.advanceTimersByTime(1100) // Changes to one line within a second are one step.
    resetRoute('d1', 'r1')
    undo()
    vi.useRealTimers()
    expect(getModel().lines[lineKey('d1', 'r1')].bends).toEqual([{ x: 100, y: 100 }])
  })
})


/* =========================
   Paste with bends
   ========================= */

describe('pasting a line with bends', () => {
  const bent = [{ x: 100, y: 100 }, { x: 200, y: 140 }]

  it('moves the bends of a copy with the boxes', () => {
    loadModel(snapshot)
    updateLine('d1', 'r1', { bends: bent })
    pasteElements('d1', ['a', 'b'], 'd1', 20)
    const copy = Object.values(getModel().relationships).find((r) => r.id !== 'r1' && r.type === 'composition')!
    expect(getModel().lines[lineKey('d1', copy.id)].bends).toEqual([{ x: 120, y: 120 }, { x: 220, y: 160 }])
    expect(getModel().lines[lineKey('d1', 'r1')].bends).toEqual(bent)
  })

  it('moves the bends of a line that is put into another diagram with the boxes', () => {
    loadModel({ ...snapshot, diagrams: [...snapshot.diagrams, { id: 'd3', type: 'class', name: 'Three', nodes: [] }] })
    updateLine('d1', 'r1', { bends: bent })
    pasteAsReference('d1', ['a', 'b'], 'd3', 20)
    expect(getModel().lines[lineKey('d3', 'r1')].bends).toEqual([{ x: 120, y: 120 }, { x: 220, y: 160 }])
  })
})
