import { labelOf, layoutSequence, TOP, ROW } from '../../../../frontend/modeling/sequence'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Message } from '../../../../shared/schema'
import type { Element, Op, Operation, Snapshot } from '../../../../shared/schema'
import { addBar, addDiagram, deleteElement, deleteSequenceItems, updateMember, nudgeSequence, addMessage, deleteMessage, getModel, loadModel, placeElement, removeFromDiagram, resizeLifeline, setMessageKind, setMessageLabelWidth, undo, updateBar, updateMessage, removeMember, setCompartment, addMember, reconnectMessage, redo } from '../../../../frontend/core/model'
import { settled } from './settled'


/* =========================
   Fixtures
   ========================= */

const cls = (id: string, name: string, operations: Operation[] = []): Element => ({
  id, type: 'class', name, description: '', parentId: null, properties: { attributes: [], operations },
})
const staff: Element = { id: 'staff', type: 'actor', name: 'Grading Staff', description: '', parentId: null, properties: {} }
const useCase: Element = { id: 'uc', type: 'use_case', name: 'Grade', description: '', parentId: null, properties: {} }

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: [cls('page', 'GradePage'), cls('ctrl', 'GradeController', [{ id: 'op1', name: 'finish', params: '', type: 'double' }]), staff, useCase],
  relationships: [],
  diagrams: [],
  tasks: [],
}

const write = vi.fn<(ops: Op[]) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write } })
  write.mockClear()
  loadModel(structuredClone(snapshot))
})

// A sequence diagram with the grading staff, the page and the controller across the top.
const sequence = () => {
  const id = addDiagram('sequence')
  placeElement(id, 'staff', { x: 60, y: 20 })
  placeElement(id, 'page', { x: 260, y: 20 })
  placeElement(id, 'ctrl', { x: 460, y: 20 })
  return id
}
const operationsOf = (id: string) => {
  const el = getModel().elements[id]
  return el.type === 'class' ? el.properties.operations : []
}


/* =========================
   Sequence diagrams
   ========================= */

describe('sequence diagrams', () => {
  it('addDiagram makes a sequence diagram with no messages', () => {
    const id = addDiagram('sequence')
    expect(getModel().diagrams[id]).toMatchObject({ type: 'sequence', name: 'Sequence 1' })
    expect(getModel().diagrams[id].messages ?? []).toEqual([])
  })

  it('classes and actors can be on it, and nothing else', () => {
    const id = addDiagram('sequence')
    placeElement(id, 'page')
    placeElement(id, 'staff')
    placeElement(id, 'uc')
    expect(getModel().diagrams[id].nodes.map((n) => n.elementId)).toEqual(['page', 'staff'])
  })

  it('a call to a class makes the operation on that class when it does not have it, in one undo step', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', text: 'gradeItem(barcode, grade): double' })
    const [saved] = getModel().diagrams[id].messages!
    expect(saved).toMatchObject({ id: message, kind: 'call', from: 'page', to: 'ctrl' })
    const made = operationsOf('ctrl').find((o) => o.name === 'gradeItem')
    expect(made).toMatchObject({ params: 'barcode, grade', type: 'double' })
    expect(saved.operationId).toBe(made!.id)

    undo()
    expect(getModel().diagrams[id].messages ?? []).toEqual([])
    expect(operationsOf('ctrl').map((o) => o.name)).toEqual(['finish'])
  })

  it('a call to an operation the class already has uses that one', () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    expect(operationsOf('ctrl')).toHaveLength(1)
    expect(getModel().diagrams[id].messages![0].operationId).toBe('op1')
  })

  it('a call to an actor, and a return, are only text and make no operation', () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'staff', text: 'show total' })
    addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: 'total' })
    expect(operationsOf('ctrl')).toHaveLength(1)
    expect(operationsOf('page')).toHaveLength(0)
    expect(getModel().diagrams[id].messages!.map((m) => m.operationId)).toEqual([undefined, undefined])
  })

  it('a message goes where it is asked to', () => {
    const id = sequence()
    const first = addMessage(id, { from: 'staff', to: 'page', text: 'open' })
    const last = addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    const middle = addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: 'total' }, 1)
    expect(getModel().diagrams[id].messages!.map((m) => m.id)).toEqual([first, middle, last])
  })

  it('changing the text of a call changes the operation, and the other calls to it follow', () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    addMessage(id, { from: 'staff', to: 'ctrl', text: 'finish' })
    updateMessage(id, getModel().diagrams[id].messages![0].id, 'finishGrading(): double')
    expect(operationsOf('ctrl')).toEqual([{ id: 'op1', name: 'finishGrading', params: '', type: 'double', visibility: undefined }])
    expect(getModel().diagrams[id].messages!.map((m) => m.operationId)).toEqual(['op1', 'op1'])
  })

  it('changing the text of a return only changes the text', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: 'total' })
    updateMessage(id, message, 'value')
    expect(getModel().diagrams[id].messages![0].text).toBe('value')
  })

  it('a message keeps the height it was put at, and can be moved to another', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', text: 'finish', y: 300 })
    expect(getModel().diagrams[id].messages![0].y).toBe(300)
    nudgeSequence(id, { bars: [], messages: [message] }, 0, 120)
    expect(getModel().diagrams[id].messages![0].y).toBe(420)
    undo()
    expect(getModel().diagrams[id].messages![0].y).toBe(300)
  })

  it('deleting a message takes it away, and undo brings it back', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    deleteMessage(id, message)
    expect(getModel().diagrams[id].messages ?? []).toEqual([])
    undo()
    expect(getModel().diagrams[id].messages).toHaveLength(1)
  })

  it('taking a lifeline off the diagram leaves its messages where they were, joined to nothing', () => {
    const id = sequence()
    addMessage(id, { from: 'staff', to: 'page', text: 'open' })
    addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    removeFromDiagram(id, 'page')
    const [open, finish] = getModel().diagrams[id].messages!
    expect(open).toMatchObject({ from: 'staff', to: '', toX: 340 })
    expect(finish).toMatchObject({ from: '', fromX: 340, to: 'ctrl' })
    undo()
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ from: 'staff', to: 'page' })
  })

  it('a message can end at a place, joined to no lifeline', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: '', toX: 900, text: '', y: 200 })
    expect(getModel().diagrams[id].messages!.find((m) => m.id === message)).toMatchObject({ to: '', toX: 900 })
  })

  it('a bar is a part of the diagram of its own, which can be added, changed and removed', () => {
    const id = sequence()
    const bar = addBar(id, 'page', 200, 260)
    expect(getModel().diagrams[id].bars).toEqual([{ id: bar, lifeline: 'page', top: 200, bottom: 260 }])
    updateBar(id, bar, { top: 180, bottom: 300, lifeline: 'ctrl' })
    updateBar(id, bar, { width: 33 })
    expect(getModel().diagrams[id].bars![0].width).toBe(30)
    expect(getModel().diagrams[id].bars![0]).toMatchObject({ lifeline: 'ctrl', top: 180, bottom: 300 })
    deleteSequenceItems(id, { bars: [bar], messages: [] })
    expect(getModel().diagrams[id].bars ?? []).toEqual([])
    undo()
    expect(getModel().diagrams[id].bars).toHaveLength(1)
  })

  it('a message never adds a bar', () => {
    const id = sequence()
    addMessage(id, { from: 'staff', to: 'page', text: 'open', y: 200 })
    addMessage(id, { from: 'ctrl', to: 'ctrl', text: 'self', y: 500 })
    expect(getModel().diagrams[id].bars ?? []).toEqual([])
  })

  it('taking a lifeline off the diagram leaves its bars where they were', () => {
    const id = sequence()
    addBar(id, 'page', 200, 260)
    removeFromDiagram(id, 'page')
    expect(getModel().diagrams[id].bars![0]).toMatchObject({ lifeline: '', x: 340, top: 200 })
    undo()
    expect(getModel().diagrams[id].bars![0].lifeline).toBe('page')
  })

  it('a lifeline can be moved across, made wider and made longer, and undone', () => {
    const id = sequence()
    resizeLifeline(id, 'page', { x: 240, width: 220, height: 500 })
    expect(getModel().diagrams[id].nodes.find((n) => n.elementId === 'page')).toMatchObject({ x: 240, width: 220, height: 500 })
    undo()
    expect(getModel().diagrams[id].nodes.find((n) => n.elementId === 'page')!.height).toBeUndefined()
  })

  it('a call can be made a return, which is only text, and a return can be made a call to an operation', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', text: 'finish' })
    setMessageKind(id, message, 'return')
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ kind: 'return', text: 'finish' })
    expect(getModel().diagrams[id].messages![0].operationId).toBeUndefined()
    setMessageKind(id, message, 'call')
    expect(getModel().diagrams[id].messages![0].operationId).toBe('op1')
    undo()
    expect(getModel().diagrams[id].messages![0].kind).toBe('return')
  })

  it('taking a message away leaves the others at the height they were drawn at', () => {
    const id = sequence()
    addMessage(id, { from: 'staff', to: 'page', text: 'one' })
    const two = addMessage(id, { from: 'page', to: 'ctrl', text: 'two' })
    const three = addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: '' })
    deleteMessage(id, two)
    // It was the third row, two rows from the top.
    expect(getModel().diagrams[id].messages!.find((m) => m.id === three)!.y).toBe(TOP + 2 * ROW)
  })

  it('bars and messages that are picked move together by a step, and keys pressed one after the other are one undo step', () => {
    const id = sequence()
    const bar = addBar(id, 'page', 200, 260)
    const free = addBar(id, 'page', 300, 340)
    updateBar(id, free, { lifeline: '', x: 600 })
    const message = addMessage(id, { from: 'staff', to: 'page', text: 'open', y: 150 })
    nudgeSequence(id, { bars: [bar, free], messages: [message] }, 10, 20)
    nudgeSequence(id, { bars: [bar, free], messages: [message] }, 0, 10)
    const diagram = getModel().diagrams[id]
    expect(diagram.messages![0].y).toBe(180)
    expect(diagram.bars!.find((b) => b.id === bar)).toMatchObject({ top: 230, bottom: 290, lifeline: 'page' })
    expect(diagram.bars!.find((b) => b.id === bar)!.x).toBeUndefined() // A bar on a lifeline stays on it.
    expect(diagram.bars!.find((b) => b.id === free)).toMatchObject({ top: 330, bottom: 370, x: 610 }) // A free bar goes across too.
    undo()
    expect(getModel().diagrams[id].messages![0].y).toBe(150)
    expect(getModel().diagrams[id].bars!.find((b) => b.id === bar)!.top).toBe(200)
  })

  it('several bars and messages can be taken away as one undo step', () => {
    const id = sequence()
    const one = addBar(id, 'page', 200, 260)
    const two = addBar(id, 'ctrl', 200, 260)
    const message = addMessage(id, { from: 'staff', to: 'page', text: 'open', y: 150 })
    deleteSequenceItems(id, { bars: [one, two], messages: [message] })
    expect(getModel().diagrams[id].bars ?? []).toEqual([])
    expect(getModel().diagrams[id].messages ?? []).toEqual([])
    undo()
    expect(getModel().diagrams[id].bars).toHaveLength(2)
    expect(getModel().diagrams[id].messages).toHaveLength(1)
  })
})


/* =========================
   Deleting a lifeline from the model
   ========================= */

describe('deleting a lifeline from the model', () => {
  // Staff calls the page, the page calls the controller (which makes no operation, it already has one), and the controller returns.
  const withMessages = () => {
    loadModel({
      ...structuredClone(snapshot),
      relationships: [{ id: 'r1', type: 'association', from: 'page', to: 'ctrl' }],
      tasks: [{ id: 't1', title: 'Build page', description: '', status: 'backlog', position: 1, elementIds: ['page', 'ctrl'] }],
    })
    const id = sequence()
    addMessage(id, { from: 'staff', to: 'page', kind: 'call', text: 'open()', y: TOP })
    addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP + ROW })
    addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: 'done', y: TOP + 2 * ROW })
    addBar(id, 'page', 100)
    return id
  }

  it('takes the element, its relationships and its place, and leaves the messages joined to nothing at the lifeline it had', () => {
    const id = withMessages()
    const lifelineX = getModel().diagrams[id].nodes.find((n) => n.elementId === 'page')!.x + 80
    deleteElement('page')
    const after = getModel()
    expect(after.elements.page).toBeUndefined()
    expect(after.relationships.r1).toBeUndefined()
    expect(after.diagrams[id].nodes.map((n) => n.elementId)).toEqual(['staff', 'ctrl'])
    expect(after.tasks.t1.elementIds).toEqual(['ctrl'])
    const messages = after.diagrams[id].messages!
    expect(messages).toHaveLength(3) // None is lost.
    expect(messages.map((m) => [m.from, m.to])).toEqual([['staff', ''], ['', 'ctrl'], ['ctrl', '']])
    expect(messages[0].toX).toBe(lifelineX)
    expect(messages[1].fromX).toBe(lifelineX)
    expect(after.diagrams[id].bars![0]).toMatchObject({ lifeline: '', x: lifelineX })
    expect(messages.some((m) => m.from === 'page' || m.to === 'page')).toBe(false) // Nothing points at the element that is gone.
  })

  it('is one undo step that brings everything back as it was', () => {
    withMessages()
    const before = structuredClone(getModel())
    deleteElement('page')
    undo()
    // The boxes come back in a different order in the list, which does not matter, since lifelines are placed by where they are.
    const byId = (m: typeof before) => ({ ...m, diagrams: Object.fromEntries(Object.entries(m.diagrams).map(([k, d]) => [k, { ...d, nodes: [...d.nodes].sort((x, y) => x.elementId.localeCompare(y.elementId)) }])) })
    expect(byId(getModel())).toEqual(byId(before))
  })

  it('writes the same changes to the project file, once', async () => {
    withMessages()
    await settled()
    write.mockClear()
    deleteElement('page')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['elementDelete', 'diagram'])
  })
})


/* =========================
   The operation of a call whose receiver is deleted
   ========================= */

describe('a call whose receiving lifeline is deleted from the model', () => {
  const call = (id: string) => getModel().diagrams[id].messages!.find((m) => m.to === 'ctrl' || (m.to === '' && m.kind === 'call' && m.text.startsWith('finish')))!
  const setUp = () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP })
    return id
  }

  it('forgets the operation, which went with the class, and keeps the arrow and the words', () => {
    const id = setUp()
    const before = getModel().diagrams[id].messages![0]
    expect(before.operationId).toBe('op1')
    const label = labelOf(before, operationsOf('ctrl'))
    deleteElement('ctrl')
    const after = getModel().diagrams[id].messages![0]
    expect(after.operationId).toBeUndefined() // Nothing is left pointing at an operation that is gone.
    expect(after).toMatchObject({ from: 'page', to: '', kind: 'call', id: before.id }) // Still an arrow, free at the end.
    expect(labelOf(after, [])).toBe(label)
    expect(call(id).text).toBe(label)
  })

  it('keeps the words that were showing when the operation had been renamed since the message was written', () => {
    const id = setUp()
    updateMember('ctrl', 'operations', 'op1', { name: 'complete' })
    const label = labelOf(getModel().diagrams[id].messages![0], operationsOf('ctrl'))
    expect(label).toContain('complete')
    deleteElement('ctrl')
    expect(labelOf(getModel().diagrams[id].messages![0], [])).toBe(label)
  })

  it('is one undo step that brings back the operation and the original words', () => {
    const id = setUp()
    const before = structuredClone(getModel().diagrams[id].messages)
    deleteElement('ctrl')
    undo()
    expect(getModel().diagrams[id].messages).toEqual(before)
    expect(getModel().diagrams[id].messages![0].operationId).toBe('op1')
  })

  it('forgets it too when the lifeline was taken off the diagram first and the class is deleted afterwards', () => {
    const id = setUp()
    const label = labelOf(getModel().diagrams[id].messages![0], operationsOf('ctrl'))
    removeFromDiagram(id, 'ctrl')
    deleteElement('ctrl')
    const after = getModel().diagrams[id].messages![0]
    expect(after.operationId).toBeUndefined()
    expect(after.text).toBe(label)
    undo()
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ to: '', operationId: 'op1' }) // Back to a message whose lifeline was only taken off.
  })

  it('keeps the operation when the lifeline is only taken off the diagram, because the class is still there', () => {
    const id = setUp()
    removeFromDiagram(id, 'ctrl')
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ to: '', operationId: 'op1' })
  })

  it('keeps the operation of a call when the sender is deleted, because the receiver is still there', () => {
    const id = setUp()
    deleteElement('page')
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ from: '', to: 'ctrl', operationId: 'op1' })
  })

  it('leaves a return, which has no operation, as it was', () => {
    const id = sequence()
    addMessage(id, { from: 'ctrl', to: 'page', kind: 'return', text: 'done', y: TOP })
    deleteElement('page')
    expect(getModel().diagrams[id].messages![0]).toMatchObject({ kind: 'return', text: 'done', from: 'ctrl', to: '' })
  })
})


/* =========================
   An operation that is deleted
   ========================= */

describe('a call to an operation that is deleted', () => {
  const setUp = () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP })
    addMessage(id, { from: 'staff', to: 'page', kind: 'call', text: 'open()', y: TOP + ROW })
    return id
  }
  const calls = (id: string) => getModel().diagrams[id].messages!

  it('forgets the operation, which is gone, and keeps the arrow and the words', () => {
    const id = setUp()
    const before = calls(id)[0]
    const label = labelOf(before, operationsOf('ctrl'))
    removeMember('ctrl', 'operations', 'op1')
    expect(operationsOf('ctrl')).toEqual([])
    expect(calls(id)[0].operationId).toBeUndefined() // Nothing is left pointing at the operation.
    expect(calls(id)[0]).toMatchObject({ id: before.id, from: 'page', to: 'ctrl', kind: 'call' }) // The arrow stays on its lifelines.
    expect(labelOf(calls(id)[0], operationsOf('ctrl'))).toBe(label)
  })

  it('keeps the words that were showing when the operation had been renamed since the message was written', () => {
    const id = setUp()
    updateMember('ctrl', 'operations', 'op1', { name: 'complete' })
    const label = labelOf(calls(id)[0], operationsOf('ctrl'))
    expect(label).toContain('complete')
    removeMember('ctrl', 'operations', 'op1')
    expect(labelOf(calls(id)[0], operationsOf('ctrl'))).toBe(label)
  })

  it('is one undo step that brings back the operation and the original reference', () => {
    const id = setUp()
    const messages = structuredClone(calls(id))
    removeMember('ctrl', 'operations', 'op1')
    undo()
    expect(calls(id)).toEqual(messages)
    expect(calls(id)[0].operationId).toBe('op1')
    expect(operationsOf('ctrl').map((o) => o.id)).toEqual(['op1'])
  })

  it('does the same when the operations are hidden, which clears them all', () => {
    const id = setUp()
    const label = labelOf(calls(id)[0], operationsOf('ctrl'))
    setCompartment('ctrl', 'operations', false)
    expect(calls(id)[0].operationId).toBeUndefined()
    expect(labelOf(calls(id)[0], [])).toBe(label)
    undo()
    expect(calls(id)[0].operationId).toBe('op1')
  })

  it('leaves the calls to other operations, and the other messages, as they were', () => {
    const id = setUp()
    const other = addMember('ctrl', 'operations', { name: 'cancel', params: '', type: 'void' })
    addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'cancel(): void', y: TOP + 2 * ROW })
    removeMember('ctrl', 'operations', 'op1')
    expect(calls(id)[1]).toMatchObject({ from: 'staff', to: 'page', text: 'open()' })
    expect(calls(id)[2].operationId).toBe(other)
  })

  it('is written with the class in one go, and an operation that no call uses writes only the class', async () => {
    const id = setUp()
    const extra = addMember('ctrl', 'operations', { name: 'unused', params: '', type: '' })
    await settled()
    write.mockClear()
    removeMember('ctrl', 'operations', extra)
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['element'])
    await settled()
    write.mockClear()
    removeMember('ctrl', 'operations', 'op1')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['element', 'diagram'])
    expect(calls(id)).toHaveLength(2)
  })

  it('does not touch the messages when an attribute is deleted', async () => {
    setUp()
    const attribute = addMember('ctrl', 'attributes', { name: 'count', type: 'int' })
    await settled()
    write.mockClear()
    removeMember('ctrl', 'attributes', attribute)
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['element'])
  })
})


/* =========================
   Asynchronous messages
   ========================= */

describe('an asynchronous message', () => {
  const messagesOf = (id: string) => getModel().diagrams[id].messages!

  it('is a kind of message the diagram can hold', () => {
    expect(Message.parse({ id: 'm', from: 'a', to: 'b', kind: 'async', text: 'notify()' }).kind).toBe('async')
    expect(() => Message.parse({ id: 'm', from: 'a', to: 'b', kind: 'other', text: '' })).toThrow()
  })

  it('is a call to an operation of the class that gets it, so it makes the operation, like a call', () => {
    const id = sequence()
    addMessage(id, { from: 'page', to: 'ctrl', kind: 'async', text: 'notify(): void', y: TOP })
    expect(messagesOf(id)[0]).toMatchObject({ kind: 'async', to: 'ctrl' })
    expect(messagesOf(id)[0].operationId).toBeDefined()
    expect(operationsOf('ctrl').map((o) => o.name)).toContain('notify')
  })

  it('can be made from a call and back, and keeps its operation and its place', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP + ROW })
    const operation = messagesOf(id)[0].operationId
    setMessageKind(id, message, 'async')
    expect(messagesOf(id)[0]).toMatchObject({ id: message, kind: 'async', operationId: operation, y: TOP + ROW })
    setMessageKind(id, message, 'call')
    expect(messagesOf(id)[0]).toMatchObject({ kind: 'call', operationId: operation })
  })

  it('is a return when made a return, which has no operation, and undo brings the operation back', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', kind: 'async', text: 'finish(): double', y: TOP })
    const operation = messagesOf(id)[0].operationId
    setMessageKind(id, message, 'return')
    expect(messagesOf(id)[0].operationId).toBeUndefined()
    undo()
    expect(messagesOf(id)[0]).toMatchObject({ kind: 'async', operationId: operation })
  })

  it('follows the operation when its words are changed, as a call does', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', kind: 'async', text: 'finish(): double', y: TOP })
    updateMessage(id, message, 'complete(): void')
    expect(operationsOf('ctrl').map((o) => o.name)).toContain('complete')
    expect(messagesOf(id)[0].text).toBe('complete(): void')
  })

  it('changing the kind is one undo step', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'page', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP })
    setMessageKind(id, message, 'async')
    undo()
    expect(messagesOf(id)[0].kind).toBe('call')
  })
})


/* =========================
   Reconnecting a message
   ========================= */

describe('reconnecting a message', () => {
  // The grading staff, the page and the controller. The controller has an operation, finish(): double.
  const setUp = (kind: 'call' | 'async' | 'return' = 'call') => {
    const id = sequence()
    const message = addMessage(id, { from: 'staff', to: 'ctrl', kind, text: 'finish(): double', y: TOP })
    return { id, message }
  }
  const messageOf = (id: string, message: string) => getModel().diagrams[id].messages!.find((m) => m.id === message)!
  const labelNow = (id: string, message: string) => {
    const m = messageOf(id, message)
    return labelOf(m, operationsOf(m.to))
  }

  for (const kind of ['call', 'async'] as const) {
    it(`moves the receiving end of ${kind === 'call' ? 'a call' : 'an asynchronous message'} to the operation of the same name on the new class, which it makes, keeping the words`, () => {
      const { id, message } = setUp(kind)
      const before = labelNow(id, message)
      expect(operationsOf('page')).toEqual([])
      reconnectMessage(id, message, 'to', 'page')
      const after = messageOf(id, message)
      expect(after).toMatchObject({ from: 'staff', to: 'page', kind, y: TOP })
      expect(operationsOf('page').map((o) => o.name)).toEqual(['finish'])
      expect(after.operationId).toBe(operationsOf('page')[0].id) // It is a call to the new class's operation.
      expect(labelNow(id, message)).toBe(before)
      expect(operationsOf('ctrl').map((o) => o.id)).toEqual(['op1']) // The old class keeps its operation.
    })
  }

  it('is a call to the operation the new class already has with that definition, and makes no other', () => {
    loadModel({ ...structuredClone(snapshot), elements: [cls('page', 'GradePage', [{ id: 'p1', name: 'finish', params: '', type: 'double' }]), snapshot.elements[1], staff, useCase] })
    const id = sequence()
    const message = addMessage(id, { from: 'staff', to: 'ctrl', kind: 'call', text: 'finish(): double', y: TOP })
    reconnectMessage(id, message, 'to', 'page')
    expect(messageOf(id, message).operationId).toBe('p1')
    expect(operationsOf('page')).toHaveLength(1)
  })

  it('leaves a return with no operation, and keeps its words', () => {
    const { id, message } = setUp('return')
    reconnectMessage(id, message, 'to', 'page')
    expect(messageOf(id, message)).toMatchObject({ kind: 'return', to: 'page', text: 'finish(): double' })
    expect(messageOf(id, message).operationId).toBeUndefined()
    expect(operationsOf('page')).toEqual([])
  })

  it('moving the sending end changes nothing about the operation or the words', () => {
    const { id, message } = setUp()
    const before = messageOf(id, message)
    reconnectMessage(id, message, 'from', 'page')
    expect(messageOf(id, message)).toEqual({ ...before, from: 'page' })
    expect(operationsOf('page')).toEqual([])
  })

  it('forgets the operation when the new receiver is not a class, and keeps the words the message was showing', () => {
    const { id, message } = setUp()
    const before = labelNow(id, message)
    reconnectMessage(id, message, 'to', 'staff')
    expect(messageOf(id, message).operationId).toBeUndefined()
    expect(messageOf(id, message).to).toBe('staff')
    expect(labelOf(messageOf(id, message), [])).toBe(before)
  })

  it('keeps the words that were showing when the operation had been renamed since the message was written', () => {
    const { id, message } = setUp()
    updateMember('ctrl', 'operations', 'op1', { name: 'complete' })
    const before = labelNow(id, message)
    expect(before).toContain('complete')
    reconnectMessage(id, message, 'to', 'page')
    expect(labelNow(id, message)).toBe(before)
  })

  it('joins an end that was free to the lifeline it is dropped on, and its place across is let go of', () => {
    const id = sequence()
    const message = addMessage(id, { from: 'staff', to: '', toX: 333, kind: 'call', text: 'finish(): double', y: TOP })
    reconnectMessage(id, message, 'to', 'ctrl')
    const after = messageOf(id, message)
    expect(after).toMatchObject({ to: 'ctrl', from: 'staff' })
    expect(after.toX).toBeUndefined()
    expect(after.operationId).toBeDefined()
  })

  it('can make a call to itself, when both ends are on one lifeline', () => {
    const { id, message } = setUp()
    reconnectMessage(id, message, 'from', 'ctrl')
    expect(messageOf(id, message)).toMatchObject({ from: 'ctrl', to: 'ctrl' })
  })

  it('does nothing for the lifeline it is already on, a lifeline that is not on the diagram, or a message that is not there', () => {
    const { id, message } = setUp()
    write.mockClear()
    reconnectMessage(id, message, 'to', 'ctrl')
    reconnectMessage(id, message, 'to', 'uc') // A use case is not a lifeline.
    reconnectMessage(id, message, 'to', 'nowhere')
    reconnectMessage(id, 'nowhere', 'to', 'page')
    expect(write).not.toHaveBeenCalled()
  })

  it('is one undo step that puts back the message and takes away the operation it made, and redo does it again', () => {
    const { id, message } = setUp()
    const before = structuredClone(getModel())
    reconnectMessage(id, message, 'to', 'page')
    const after = structuredClone(getModel())
    undo()
    expect(getModel().diagrams[id].messages).toEqual(before.diagrams[id].messages)
    expect(getModel().elements).toEqual(before.elements)
    redo()
    expect(getModel().diagrams[id].messages).toEqual(after.diagrams[id].messages)
    expect(getModel().elements).toEqual(after.elements)
  })

  it('is written in one go: the class that got the operation, and the diagram', async () => {
    const { id, message } = setUp()
    await settled()
    write.mockClear()
    reconnectMessage(id, message, 'to', 'page')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['element', 'diagram'])
    await settled()
    write.mockClear()
    reconnectMessage(id, message, 'from', 'page')
    expect(write.mock.calls[0][0].map((op) => op.t)).toEqual(['diagram']) // Nothing was made.
  })
})


/* =========================
   Moving several messages together
   ========================= */

describe('moving several messages together', () => {
  const setUp = () => {
    const id = sequence()
    const ids = [0, 1, 2, 3].map((i) => addMessage(id, { from: 'staff', to: 'page', kind: 'call', text: `step${i}()`, y: TOP + i * ROW }))
    return { id, ids }
  }
  const heights = (id: string) => getModel().diagrams[id].messages!.map((m) => m.y)

  it('moves the picked messages by the same distance and leaves the others', () => {
    const { id, ids } = setUp()
    nudgeSequence(id, { bars: [], messages: [ids[0], ids[1]] }, 0, 100)
    expect(heights(id)).toEqual([TOP + 100, TOP + ROW + 100, TOP + 2 * ROW, TOP + 3 * ROW])
  })

  it('moves messages and bars together, as one undo step', () => {
    const { id, ids } = setUp()
    const bar = addBar(id, 'page', 140, 200)
    const before = structuredClone(getModel().diagrams[id])
    nudgeSequence(id, { bars: [bar], messages: [ids[1], ids[2]] }, 0, 30)
    const after = getModel().diagrams[id]
    expect(after.bars![0]).toMatchObject({ top: 170, bottom: 230 })
    expect(after.messages!.map((m) => m.y)).toEqual([TOP, TOP + ROW + 30, TOP + 2 * ROW + 30, TOP + 3 * ROW])
    undo()
    expect(getModel().diagrams[id]).toEqual(before)
  })

  it('draws them in the order they now lie in, when they are moved past the others', () => {
    const { id, ids } = setUp()
    nudgeSequence(id, { bars: [], messages: [ids[0], ids[1]] }, 0, 4 * ROW)
    const lifelines = [{ id: 'staff', x: 60 }, { id: 'page', x: 260 }]
    const drawn = layoutSequence(lifelines, getModel().diagrams[id].messages!).messages.map((m) => m.id)
    expect(drawn).toEqual([ids[2], ids[3], ids[0], ids[1]])
  })

  it('is a step of its own for a drag, and joins the steps of the arrow keys', () => {
    const { id, ids } = setUp()
    nudgeSequence(id, { bars: [], messages: [ids[0]] }, 0, 10, false)
    nudgeSequence(id, { bars: [], messages: [ids[0]] }, 0, 10, false)
    undo()
    expect(heights(id)[0]).toBe(TOP + 10) // Two drags are two steps.
    undo()
    nudgeSequence(id, { bars: [], messages: [ids[0]] }, 0, 10)
    nudgeSequence(id, { bars: [], messages: [ids[0]] }, 0, 10)
    undo()
    expect(heights(id)[0]).toBe(TOP) // Two key presses are one.
  })

  it('keeps the heights on the grid', () => {
    const { id, ids } = setUp()
    nudgeSequence(id, { bars: [], messages: ids }, 0, 47)
    for (const y of heights(id)) expect((y as number) % 10).toBe(0)
  })
})

describe('setMessageLabelWidth', () => {
  it('keeps a width for the words, lets go of it, and undoes as one step', () => {
    const id = addDiagram('sequence')
    const message = addMessage(id, { from: '', to: '', kind: 'call', text: 'done', fromX: 100, toX: 300, y: TOP })
    setMessageLabelWidth(id, message, 120)
    expect(getModel().diagrams[id].messages![0].labelWidth).toBe(120)
    setMessageLabelWidth(id, message, undefined)
    expect(getModel().diagrams[id].messages![0].labelWidth).toBeUndefined()
    undo()
    expect(getModel().diagrams[id].messages![0].labelWidth).toBe(120)
  })
})
