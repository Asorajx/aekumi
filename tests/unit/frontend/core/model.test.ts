import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiagramNode, Element, LineLook, Op, Snapshot } from '../../../../shared/schema'
import { lineKey } from '../../../../frontend/core/reducer'
import {
  addClass, addMember, addRelationship, addTask, canReconnect, closeModel, deleteElement, getModel, loadModel, markSaved, moveNodes, moveTask, pasteAsReference, pasteElements, removeElementsFromDiagram, projectName, reconnectRelationship, redo, removeMember, resizeNode, setRelationshipType, setStereotype, undo, updateElement, updateLine, updateMember,
} from '../../../../frontend/core/model'
import { settled } from './settled'


/* =========================
   Fixtures
   ========================= */

const a: Element = { id: 'a', type: 'class', name: 'Order', description: '', parentId: null, properties: { attributes: [], operations: [] } }
const b: Element = { ...a, id: 'b', name: 'Line' }
const c: Element = { ...a, id: 'c', name: 'Customer' }
const database: Element = { id: 'db', type: 'datastore', name: 'Database', description: '', parentId: null, properties: { technology: '' } }

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: [a, b],
  relationships: [{ id: 'r1', type: 'association', from: 'a', to: 'b' }],
  diagrams: [{ id: 'd1', type: 'class', name: 'Diagram 1', nodes: [{ elementId: 'a', x: 10, y: 20 }] }],
  tasks: [{ id: 't1', title: 'Build', description: '', status: 'backlog', position: 1, elementIds: ['a'] }],
}

// The store sends every change to the project file; the tests replace that with a spy.
const write = vi.fn<(ops: Op[]) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write } })
  write.mockClear()
  loadModel(structuredClone(snapshot))
})


/* =========================
   Tests
   ========================= */

// The properties of a class, or null when the element is not one.
// How the diagram draws a line.
const look = (id: string, diagramId = 'd1'): LineLook => getModel().lines[lineKey(diagramId, id)] ?? {}

const classProps = (id: string) => {
  const el = getModel().elements[id]
  return el.type === 'class' ? el.properties : null
}

describe('store actions', () => {
  it('addClass can make a boundary, control or entity class', () => {
    const id = addClass('d1', undefined, 'boundary')
    const el = getModel().elements[id]
    expect(el.name).toBe('NewBoundary')
    expect(classProps(id)?.stereotype).toBe('boundary')
  })

  it('attributes and operations are separate lists that undo together with the rest', () => {
    const attribute = addMember('a', 'attributes', { name: 'total', type: 'number', visibility: 'private' })
    const operation = addMember('a', 'operations', { name: 'pay', params: 'amount', type: 'void' })
    const props = () => classProps('a')
    expect(props()?.attributes.map((m) => m.id)).toEqual([attribute])
    expect(props()?.operations.map((m) => m.id)).toEqual([operation])

    updateMember('a', 'operations', operation, { name: 'refund' })
    expect(props()?.operations[0].name).toBe('refund')
    removeMember('a', 'attributes', attribute)
    expect(props()?.attributes).toEqual([])

    undo()
    expect(props()?.attributes).toHaveLength(1)
  })

  it('a stereotype can be set and removed', () => {
    setStereotype('a', 'entity')
    expect(classProps('a')?.stereotype).toBe('entity')
    setStereotype('a')
    expect(classProps('a')?.stereotype).toBeUndefined()
  })

  it('setRelationshipType changes the kind of a line and drops the changes made to how it looks', () => {
    updateLine('d1', 'r1', { dashed: true, endEnd: 'open' })
    setRelationshipType('r1', 'composition')
    expect(getModel().relationships.r1).toMatchObject({ type: 'composition' })
    expect(look('r1').dashed).toBeUndefined()
    expect(look('r1').endEnd).toBeUndefined()
  })

  it('setRelationshipType ignores a kind the two elements cannot have', () => {
    setRelationshipType('r1', 'uses')
    expect(getModel().relationships.r1.type).toBe('association')
  })

  it('a new line keeps the crosses it was drawn between', () => {
    addRelationship('d1', 'b', 'a', { drawnFrom: { side: 'right', offset: 0.25 }, drawnTo: { side: 'left', offset: 0.75 } })
    const id = Object.values(getModel().relationships).find((r) => r.from === 'b')!.id
    expect(look(id).drawnFrom).toEqual({ side: 'right', offset: 0.25 })
    expect(look(id).drawnTo).toEqual({ side: 'left', offset: 0.75 })
  })

  it('moving a box keeps the crosses its lines were drawn to, and saves the ends it is given as one step', () => {
    updateLine('d1', 'r1', { drawnTo: { side: 'left', offset: 0.25 } })
    moveNodes('d1', [{ elementId: 'a', x: 500, y: 500 }])
    expect(look('r1').drawnTo).toEqual({ side: 'left', offset: 0.25 })
    moveNodes('d1', [{ elementId: 'a', x: 600, y: 600 }], { r1: { drawnFrom: { side: 'top', offset: 0.5 }, drawnTo: undefined } })
    expect(look('r1').drawnTo).toBeUndefined()
    expect(look('r1').drawnFrom).toEqual({ side: 'top', offset: 0.5 })
    undo()
    expect(look('r1').drawnTo).toEqual({ side: 'left', offset: 0.25 })
    expect(look('r1').drawnFrom).toBeUndefined()
  })

  describe('reconnectRelationship', () => {
    beforeEach(() => loadModel({ ...structuredClone(snapshot), elements: [a, b, c, database] }))

    it('moves one end of a line to another class, and undo puts it back', () => {
      updateLine('d1', 'r1', { fromAnchor: { side: 'top', offset: 0.5 }, drawnTo: { side: 'left', offset: 0.25 } })
      reconnectRelationship('d1', 'r1', 'to', 'c', { drawnTo: { side: 'bottom', offset: 0.75 } })
      const line = getModel().relationships.r1
      expect([line.from, line.to]).toEqual(['a', 'c'])
      expect(look('r1').drawnTo).toEqual({ side: 'bottom', offset: 0.75 })
      expect(look('r1').fromAnchor).toEqual({ side: 'top', offset: 0.5 }) // The other end is left as it was.
      undo()
      expect(getModel().relationships.r1.to).toBe('b')
      expect(look('r1').drawnTo).toEqual({ side: 'left', offset: 0.25 })
    })

    it('lets go of the crosses of the end that moved, unless it is given new ones', () => {
      updateLine('d1', 'r1', { toAnchor: { side: 'left', offset: 0.5 }, drawnTo: { side: 'left', offset: 0.25 } })
      reconnectRelationship('d1', 'r1', 'to', 'c', {})
      expect(look('r1').toAnchor).toBeUndefined()
      expect(look('r1').drawnTo).toBeUndefined()
    })

    it('can put the same end on another cross of the same class', () => {
      reconnectRelationship('d1', 'r1', 'from', 'a', { drawnFrom: { side: 'bottom', offset: 0.25 } })
      expect(look('r1').drawnFrom).toEqual({ side: 'bottom', offset: 0.25 })
    })

    it('ignores two elements the rules do not allow', () => {
      write.mockClear()
      reconnectRelationship('d1', 'r1', 'to', 'db', {})
      expect(getModel().relationships.r1.to).toBe('b')
      expect(write).not.toHaveBeenCalled()
    })

    it('says which classes an end can be moved to', () => {
      expect(canReconnect('r1', 'to', 'c')).toBe(true)
      expect(canReconnect('r1', 'to', 'a')).toBe(true) // A line from a class to itself, which a class can have.
      expect(canReconnect('r1', 'to', 'db')).toBe(false) // The rules do not allow it.
      expect(canReconnect('r1', 'to', 'nowhere')).toBe(false)
    })

    it('keeps the kind and the look of the line', () => {
      setRelationshipType('r1', 'composition')
      updateLine('d1', 'r1', { dashed: true, width: 3 })
      reconnectRelationship('d1', 'r1', 'from', 'c', {})
      expect(getModel().relationships.r1).toMatchObject({ type: 'composition', from: 'c' })
      expect(look('r1')).toMatchObject({ dashed: true, width: 3 })
    })
  })

  it('a refused connection changes nothing, writes nothing and leaves the undo history alone', () => {
    loadModel({ ...structuredClone(snapshot), elements: [a, b, database] })
    updateLine('d1', 'r1', { width: 3 })
    const before = structuredClone(getModel())
    write.mockClear()
    expect(addRelationship('d1', 'a', 'db')).toBe('') // The rules do not allow it.
    expect(addRelationship('d1', 'db', 'db')).toBe('') // Nor does a line from a datastore to itself.
    reconnectRelationship('d1', 'r1', 'to', 'db', {})
    expect(write).not.toHaveBeenCalled()
    expect(getModel()).toEqual(before)
    undo() // The one change that was made is the one that is undone.
    expect(look('r1').width).toBeUndefined()
    expect(getModel().relationships.r1).toEqual(before.relationships.r1)
  })

  it('updateRelationship saves where an elbow line bends, and undo puts it back', () => {
    updateLine('d1', 'r1', { elbowAt: 0.25 })
    expect(look('r1').elbowAt).toBe(0.25)
    undo()
    expect(look('r1').elbowAt).toBeUndefined()
  })

  it('updateRelationship changes how a line looks, and undo puts it back', () => {
    updateLine('d1', 'r1', { width: 3, elbow: true })
    expect(look('r1')).toMatchObject({ width: 3, elbow: true })
    undo()
    expect(look('r1').width).toBeUndefined()
  })

  it('pasteElements copies elements and the connection between them, and undo removes the copies', () => {
    const added = pasteElements('d1', ['a', 'b'], 'd1', 20)
    const m = getModel()
    expect(added).toHaveLength(2)
    expect(added.map((id) => m.elements[id].name)).toEqual(['Order copy', 'Line copy'])
    expect(m.diagrams.d1.nodes.find((n) => n.elementId === added[0])).toMatchObject({ x: 30, y: 40 })
    const copies = Object.values(m.relationships).filter((r) => r.id !== 'r1')
    expect(copies).toHaveLength(1)
    expect([copies[0].from, copies[0].to]).toEqual(added)

    undo()
    expect(Object.keys(getModel().elements).sort()).toEqual(['a', 'b'])
    expect(Object.keys(getModel().relationships)).toEqual(['r1'])
  })

  it('addClass puts the new node where it was asked to', () => {
    const id = addClass('d1', { x: 300, y: 200 })
    expect(getModel().diagrams.d1.nodes.find((n) => n.elementId === id)).toMatchObject({ x: 300, y: 200 })
  })

  it('addClass creates an element and its node, and undo and redo move between the two states', () => {
    const id = addClass('d1')
    expect(getModel().elements[id].name).toBe('NewClass')
    expect(getModel().diagrams.d1.nodes.map((n) => n.elementId)).toContain(id)

    undo()
    expect(getModel().elements[id]).toBeUndefined()
    expect(getModel().diagrams.d1.nodes.map((n) => n.elementId)).not.toContain(id)

    redo()
    expect(getModel().elements[id]).toBeDefined()
  })

  it('deleting an element and undoing restores its relationships, nodes and task links', () => {
    const before = structuredClone(getModel())
    deleteElement('a')
    expect(getModel().relationships).toEqual({})
    expect(getModel().tasks.t1.elementIds).toEqual([])

    undo()
    expect(getModel()).toEqual(before)
  })

  it('typing in one field within a second is a single undo step', () => {
    updateElement('a', { name: 'O' }, true)
    updateElement('a', { name: 'Or' }, true)
    updateElement('a', { name: 'Ord' }, true)
    expect(getModel().elements.a.name).toBe('Ord')

    undo()
    expect(getModel().elements.a.name).toBe('Order')
  })

  it('moving a task to another column puts it last and can be undone', () => {
    const id = addTask('ready')
    moveTask('t1', 'ready')
    expect(getModel().tasks.t1.status).toBe('ready')
    expect(getModel().tasks.t1.position).toBeGreaterThan(getModel().tasks[id].position)

    undo()
    expect(getModel().tasks.t1).toEqual(snapshot.tasks[0])
  })

  it('puts a task before another one in a column, or at the end, and can be undone', () => {
    const order = (status: string) => Object.values(getModel().tasks).filter((t) => t.status === status).sort((a, b) => a.position - b.position).map((t) => t.id)
    const a = addTask('ready')
    const b = addTask('ready')
    const c = addTask('ready')
    moveTask(c, 'ready', a)
    expect(order('ready')).toEqual([c, a, b])
    moveTask(c, 'ready', b)
    expect(order('ready')).toEqual([a, c, b])
    moveTask(a, 'ready', null)
    expect(order('ready')).toEqual([c, b, a])
    moveTask('t1', 'ready', b)
    expect(order('ready')).toEqual([c, 't1', b, a])
    undo()
    expect(order('ready')).toEqual([c, b, a])
  })

  it('changes nothing when a task is dropped where it already is', () => {
    const a = addTask('ready')
    const b = addTask('ready')
    const steps = write.mock.calls.length
    moveTask(a, 'ready', b)
    moveTask(b, 'ready', null)
    expect(write.mock.calls.length).toBe(steps)
  })

  it('sends the forward ops to storage for a change, and the inverse ops for an undo', async () => {
    deleteElement('a')
    expect(write).toHaveBeenLastCalledWith([{ t: 'elementDelete', id: 'a' }])

    await settled()
    undo()
    const restored = write.mock.lastCall![0]
    expect(restored[0]).toEqual({ t: 'element', element: a })
    expect(restored.map((op) => op.t)).toEqual(['element', 'relationship', 'node', 'task'])
  })

  it('undo does nothing after the project is closed and reopened', () => {
    deleteElement('a')
    closeModel()
    loadModel(structuredClone(snapshot))
    write.mockClear()

    undo()
    expect(write).not.toHaveBeenCalled()
  })
})

describe('untitled projects', () => {
  it('names an untitled project Untitled and a saved one after its file', () => {
    expect(projectName({ file: 'C:\\work\\Shop.aekumi', untitled: false })).toBe('Shop')
    expect(projectName({ file: 'C:\\temp\\untitled-1.aekumi', untitled: true })).toBe('Untitled')
  })

  it('saving keeps the work, the screen state and the undo history', () => {
    loadModel({ ...structuredClone(snapshot), untitled: true })
    deleteElement('a')
    const session = getModel().session

    markSaved('C:\\work\\Shop.aekumi')
    expect(getModel()).toMatchObject({ file: 'C:\\work\\Shop.aekumi', untitled: false, session })

    undo()
    expect(getModel().elements.a).toBeDefined()
  })
})

describe('moving nodes', () => {
  it('nodes moved together are one undo step', () => {
    addClass('d1') // A second node, so there are two to move.
    const [first, second] = getModel().diagrams.d1.nodes
    const before = structuredClone(getModel().diagrams.d1.nodes)

    moveNodes('d1', [{ ...first, x: 500, y: 500 }, { ...second, x: 600, y: 600 }])
    expect(getModel().diagrams.d1.nodes.map((n) => [n.x, n.y])).toEqual([[500, 500], [600, 600]])

    undo()
    expect(getModel().diagrams.d1.nodes).toEqual(before)
  })

  it('ignores nodes that are not on the diagram, and saves nothing for them', () => {
    write.mockClear()
    moveNodes('d1', [{ elementId: 'nowhere', x: 1, y: 1 }])
    expect(write).not.toHaveBeenCalled()
  })

  it('a move that changes nothing is not saved, so a drag reported twice is one undo step', () => {
    const [node] = getModel().diagrams.d1.nodes
    moveNodes('d1', [{ ...node, x: 300, y: 300 }])
    write.mockClear()

    moveNodes('d1', [{ ...node, x: 300, y: 300 }])
    expect(write).not.toHaveBeenCalled()

    undo()
    expect(getModel().diagrams.d1.nodes[0]).toEqual(node)
  })
})


/* =========================
   The grid
   ========================= */

describe('places and sizes are always on the grid', () => {
  it('a new box, a move and a resize are rounded to the grid', () => {
    const id = addClass('d1', { x: 13, y: 27 })
    expect(getModel().diagrams.d1.nodes.find((n) => n.elementId === id)).toMatchObject({ x: 10, y: 30 })
    moveNodes('d1', [{ elementId: id, x: 114, y: 96 }])
    expect(getModel().diagrams.d1.nodes.find((n) => n.elementId === id)).toMatchObject({ x: 110, y: 100 })
    resizeNode('d1', id, { x: 0, y: 0, width: 243, height: 117 })
    expect(getModel().diagrams.d1.nodes.find((n) => n.elementId === id)).toMatchObject({ width: 240, height: 120 })
  })
})


/* =========================
   The same relationship in two diagrams
   ========================= */

describe('how a diagram draws a relationship', () => {
  // A second class diagram that shows the same two classes, and so the same relationship.
  const second = () => {
    loadModel({ ...structuredClone(snapshot), diagrams: [...structuredClone(snapshot).diagrams, { id: 'd2', type: 'class', name: 'Diagram 2', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 300, y: 0 }] }] })
  }

  it('is its own in each diagram, so changing one leaves the other as it was', () => {
    second()
    updateLine('d1', 'r1', { dashed: true, elbowAt: 0.2, fromAnchor: { side: 'top', offset: 0.5 } })
    expect(look('r1', 'd1')).toMatchObject({ dashed: true, elbowAt: 0.2 })
    expect(look('r1', 'd2')).toEqual({})
    updateLine('d2', 'r1', { width: 4 })
    expect(look('r1', 'd1').width).toBeUndefined()
    expect(look('r1', 'd2').width).toBe(4)
  })

  it('leaves the meaning of the relationship alone, whichever diagram it is drawn in', () => {
    second()
    updateLine('d1', 'r1', { dashed: true })
    expect(getModel().relationships.r1).toEqual({ id: 'r1', type: 'association', from: 'a', to: 'b' })
  })

  it('a line with nothing set is not kept, and a look can be taken back', () => {
    updateLine('d1', 'r1', { dashed: true })
    expect(Object.keys(getModel().lines)).toHaveLength(1)
    updateLine('d1', 'r1', { dashed: undefined })
    expect(Object.keys(getModel().lines)).toHaveLength(0)
  })

  it('changing the kind drops the changes made to how it looks in every diagram', () => {
    second()
    updateLine('d1', 'r1', { dashed: true, width: 3 })
    updateLine('d2', 'r1', { endEnd: 'open' })
    setRelationshipType('r1', 'composition')
    expect(look('r1', 'd1')).toEqual({ diagramId: 'd1', relationshipId: 'r1', width: 3 })
    expect(look('r1', 'd2')).toEqual({})
    undo()
    expect(look('r1', 'd2').endEnd).toBe('open')
  })

  it('moving an end moves it in every diagram, and every diagram lets go of the crosses that end had', () => {
    loadModel({ ...structuredClone(snapshot), elements: [a, b, c, database], diagrams: [...structuredClone(snapshot).diagrams, { id: 'd2', type: 'class', name: 'Diagram 2', nodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 300, y: 0 }, { elementId: 'c', x: 0, y: 300 }] }] })
    updateLine('d1', 'r1', { drawnTo: { side: 'left', offset: 0.25 } })
    updateLine('d2', 'r1', { drawnTo: { side: 'right', offset: 0.75 }, drawnFrom: { side: 'top', offset: 0.5 } })
    reconnectRelationship('d1', 'r1', 'to', 'c', {})
    expect(getModel().relationships.r1.to).toBe('c')
    expect(look('r1', 'd2').drawnTo).toBeUndefined()
    expect(look('r1', 'd2').drawnFrom).toEqual({ side: 'top', offset: 0.5 }) // The other end is left as it was.
    undo()
    expect(look('r1', 'd2').drawnTo).toEqual({ side: 'right', offset: 0.75 })
  })

  it('deleting a relationship takes its lines in every diagram, and undo brings them back', () => {
    second()
    updateLine('d1', 'r1', { dashed: true })
    updateLine('d2', 'r1', { width: 4 })
    removeElementsFromDiagram('d1', [], ['r1'])
    expect(Object.keys(getModel().lines)).toHaveLength(0)
    undo()
    expect(look('r1', 'd1').dashed).toBe(true)
    expect(look('r1', 'd2').width).toBe(4)
  })

  it('deleting an element takes the lines of its relationships, and undo brings them back', () => {
    updateLine('d1', 'r1', { dashed: true })
    deleteElement('a')
    expect(Object.keys(getModel().lines)).toHaveLength(0)
    undo()
    expect(look('r1').dashed).toBe(true)
  })

  it('a pasted relationship is drawn the way the original was', () => {
    updateLine('d1', 'r1', { dashed: true, width: 2 })
    const added = pasteElements('d1', ['a', 'b'], 'd1', 20)
    const copy = Object.values(getModel().relationships).find((r) => r.id !== 'r1' && r.from === added[0])!
    expect(look(copy.id)).toMatchObject({ dashed: true, width: 2 })
  })

  it('a new line starts with the crosses it was drawn between only in the diagram it was drawn in', () => {
    second()
    addRelationship('d1', 'b', 'a', { drawnFrom: { side: 'right', offset: 0.25 } })
    const id = Object.values(getModel().relationships).find((r) => r.from === 'b')!.id
    expect(look(id, 'd1').drawnFrom).toEqual({ side: 'right', offset: 0.25 })
    expect(look(id, 'd2')).toEqual({})
  })
})


/* =========================
   Several elements at once
   ========================= */

describe('several elements at once', () => {
  // Two diagrams, the first with both classes and their line, the second with neither.
  const two = () => {
    const base = structuredClone(snapshot)
    loadModel({
      ...base,
      diagrams: [
        { id: 'd1', type: 'class', name: 'Diagram 1', nodes: [{ elementId: 'a', x: 10, y: 20 }, { elementId: 'b', x: 310, y: 20, width: 200 }] },
        { id: 'd2', type: 'class', name: 'Diagram 2', nodes: [] },
      ],
    })
  }

  it('taking several off a diagram is one undo step', () => {
    two()
    removeElementsFromDiagram('d1', ['a', 'b'])
    expect(getModel().diagrams.d1.nodes).toEqual([])
    expect(Object.keys(getModel().elements)).toHaveLength(2) // The model keeps them.
    undo()
    expect(getModel().diagrams.d1.nodes.map((n) => n.elementId)).toEqual(['a', 'b'])
  })

  it('placing them in another diagram as references keeps their identity, their sizes and where they were to each other', () => {
    two()
    updateLine('d1', 'r1', { dashed: true })
    const placed = pasteAsReference('d1', ['a', 'b'], 'd2', 0, { x: 100, y: 100 })
    expect(placed).toEqual(['a', 'b'])
    expect(Object.keys(getModel().elements)).toHaveLength(2)
    const [first, second] = getModel().diagrams.d2.nodes
    expect([first.x, first.y, second.x, second.y]).toEqual([100, 100, 400, 100])
    expect(second.width).toBe(200)
    expect(look('r1', 'd2').dashed).toBe(true) // The line is drawn there the way it was.
    undo()
    expect(getModel().diagrams.d2.nodes).toEqual([])
  })

  it('leaves out an element that is already on the diagram', () => {
    two()
    expect(pasteAsReference('d1', ['a', 'b'], 'd1', 20)).toEqual([])
  })

  it('moves coalesce while the same key is used, so holding an arrow key is one undo step', () => {
    moveNodes('d1', [{ elementId: 'a', x: 20, y: 20 }], {}, 'nudge')
    moveNodes('d1', [{ elementId: 'a', x: 30, y: 20 }], {}, 'nudge')
    expect(getModel().diagrams.d1.nodes[0]).toMatchObject({ x: 30, y: 20 })
    undo()
    expect(getModel().diagrams.d1.nodes[0]).toMatchObject({ x: 10, y: 20 })
  })
})


/* =========================
   Cut and paste keep the model whole
   ========================= */

describe('cut and paste keep the model whole', () => {
  // Cutting takes the elements off the diagram, and pasting places the same ones. This is what the keys do.
  // The places the elements had are kept when they are cut, as the clipboard does.
  let spots: DiagramNode[] = []
  const cut = (diagramId: string, ids: string[]) => {
    spots = structuredClone(getModel().diagrams[diagramId].nodes.filter((n) => ids.includes(n.elementId)))
    removeElementsFromDiagram(diagramId, ids)
  }

  const setup = () => {
    const base = structuredClone(snapshot)
    loadModel({
      ...base,
      elements: [a, b, database],
      diagrams: [
        { id: 'd1', type: 'class', name: 'Diagram 1', nodes: [{ elementId: 'a', x: 10, y: 20 }, { elementId: 'b', x: 310, y: 20 }] },
        { id: 'd2', type: 'class', name: 'Diagram 2', nodes: [] },
        { id: 'd3', type: 'architecture', name: 'Architecture 3', nodes: [] },
      ],
    })
    updateLine('d1', 'r1', { dashed: true, elbowAt: 0.3 })
  }

  it('cutting leaves every element, relationship, task link and line look in the model, and only takes them off the diagram', () => {
    setup()
    const before = structuredClone(getModel())
    cut('d1', ['a', 'b'])
    const m = getModel()
    expect(m.diagrams.d1.nodes).toEqual([])
    expect(m.elements).toEqual(before.elements)
    expect(m.relationships).toEqual(before.relationships)
    expect(m.tasks).toEqual(before.tasks)
    expect(m.lines).toEqual(before.lines)
  })

  it('pasting back puts the same elements where they were, and the line between them is drawn again the way it was', () => {
    setup()
    cut('d1', ['a', 'b'])
    expect(pasteAsReference('d1', ['a', 'b'], 'd1', 0, { x: 10, y: 20 }, spots)).toEqual(['a', 'b'])
    expect(getModel().diagrams.d1.nodes.map((n) => [n.elementId, n.x, n.y])).toEqual([['a', 10, 20], ['b', 310, 20]])
    expect(look('r1')).toMatchObject({ dashed: true, elbowAt: 0.3 })
  })

  it('undo and redo go through cut and paste one step at a time, and leave nothing behind', () => {
    setup()
    const original = structuredClone(getModel().diagrams.d1.nodes)
    cut('d1', ['a', 'b'])
    pasteAsReference('d1', ['a', 'b'], 'd2', 20, undefined, spots)
    undo() // The paste.
    expect(getModel().diagrams.d2.nodes).toEqual([])
    expect(getModel().diagrams.d1.nodes).toEqual([])
    undo() // The cut.
    expect(getModel().diagrams.d1.nodes).toEqual(original)
    redo()
    expect(getModel().diagrams.d1.nodes).toEqual([])
    redo()
    expect(getModel().diagrams.d2.nodes.map((n) => n.elementId)).toEqual(['a', 'b'])
    expect(Object.keys(getModel().elements)).toHaveLength(3) // No element was ever made or lost.
  })

  it('pasting on a diagram that cannot hold the elements places nothing, and the elements stay in the model', () => {
    setup()
    cut('d1', ['a', 'b'])
    expect(pasteAsReference('d1', ['a', 'b'], 'd3', 20, undefined, spots)).toEqual([])
    expect(getModel().diagrams.d3.nodes).toEqual([])
    expect(getModel().elements.a).toBeDefined()
    expect(getModel().tasks.t1.elementIds).toEqual(['a']) // Its task is still linked, though it is on no diagram.
  })

  it('cutting only one end of a line leaves the line in the model, and pasting it back shows the line again', () => {
    setup()
    cut('d1', ['a'])
    expect(getModel().relationships.r1).toBeDefined()
    pasteAsReference('d1', ['a'], 'd1', 0, { x: 10, y: 20 }, spots)
    expect(getModel().diagrams.d1.nodes.map((n) => n.elementId).sort()).toEqual(['a', 'b'])
    expect(look('r1').dashed).toBe(true)
  })

  it('pasting into another diagram draws the line the way the diagram it came from drew it, and does not change that diagram', () => {
    setup()
    pasteAsReference('d1', ['a', 'b'], 'd2', 20)
    updateLine('d2', 'r1', { dashed: false })
    expect(look('r1', 'd1').dashed).toBe(true)
    expect(look('r1', 'd2').dashed).toBe(false)
  })
})

