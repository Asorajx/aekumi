import { useSyncExternalStore } from 'react'
import { allowedRelationshipTypes, canPlaceInDiagram, refusal } from '../../shared/relationshipRules'
import { pendingClasses, suggestClasses } from '../../shared/derive'
import { planSequence } from '../../shared/deriveSequence'
import type { SuggestedClass } from '../../shared/derive'
import { DIAGRAM_KINDS } from '../../shared/diagramKinds'
import { groupMates } from '../../shared/groups'
import { LOOK_KEYS } from '../../shared/lineLooks'
import { isNote, isOwned, isUseCaseType, USE_CASE_TYPES } from '../../shared/schema'
import { deviceOf, DEVICES, WIRE } from '../../shared/wireKinds'
import type { Device, WireKind } from '../../shared/wireKinds'
import { descendants, parentFor } from '../../shared/wireframe'
import { controlledSizes, LAYOUT_PADDING, layoutParts, natural } from '../../shared/wireLayout'
import type { LayoutIn } from '../../shared/wireLayout'
import { planPattern } from '../../shared/wirePatterns'
import { formatOperation, parseOperation } from '../modeling/attributeText'
import { apartFrom, LOOP_FROM, LOOP_TO, sameCross } from '../modeling/loop'
import { labelOf } from '../modeling/sequence'
import { onGrid, STEP } from '../../shared/grid'
import { moveFragment, newFragment, tidyFragment } from '../../shared/fragments'
import { matchOperation } from '../../shared/operationMatch'
import type { Box } from '../../shared/fragments'
import { ROW, TOP } from '../../shared/sequenceRows'
import type { WireProps, ArchType, Attribute, Bar, ClassProps, Diagram, DiagramLine, DiagramNode, Fragment, FragmentKind, Message, DiagramType, Element, LineLook, NoteStyle, Op, Operation, Relationship, RelationshipType, Snapshot, Status, Stereotype, Task, UseCaseType } from '../../shared/schema'
import { emptyHistory, record, redoStep, undoStep } from './history'
import { emptyModel, fromSnapshot, lineKey, reduce } from './reducer'
import type { Model } from './reducer'
import { forgetHeldWrites, retryWrite, writeToFile } from './saveStatus'
import { showToast } from './toast'


/* =========================
   Store
   ========================= */

// A new id is eight characters of a random id. One that is only digits would be read as a number by an object that holds things by id, which then puts it first,
// before the things that were made earlier, so a line made later could be drawn, and found, first. Such an id is never used.
const uid = () => {
  let id: string
  do id = crypto.randomUUID().slice(0, 8)
  while (/^\d+$/.test(id))
  return id
}
export const newId = uid

let model = emptyModel
let history = emptyHistory

const listeners = new Set<() => void>()

function set(next: typeof model) {
  model = next
  listeners.forEach((l) => l())
}

export const subscribe = (cb: () => void) => (listeners.add(cb), () => listeners.delete(cb))

export const getModel = () => model

export const useModel = () => useSyncExternalStore(subscribe, getModel)

// Whether there is anything to undo or redo, for the buttons. The counts are joined into a string so React can tell when they change.
export function useHistoryState() {
  const counts = useSyncExternalStore(subscribe, () => `${history.undo.length}:${history.redo.length}`)
  const [undos, redos] = counts.split(':').map(Number)
  return { canUndo: undos > 0, canRedo: redos > 0 }
}

let session = 0

export function loadModel(s: Snapshot) {
  forgetHeldWrites()
  history = emptyHistory
  set(fromSnapshot(s, ++session))
}

export function closeModel() {
  forgetHeldWrites()
  history = emptyHistory
  set({ ...emptyModel, session: ++session })
}

// The untitled project was saved to a file. Work and undo history carry on unchanged, and changes that could not be written go to the new file.
export function markSaved(file: string) {
  set({ ...model, file, untitled: false })
  retryWrite()
}

export const windowTitle = (m: Pick<Model, 'file' | 'untitled'>) =>
  m.file ? `${projectName(m)} - Aekumi` : 'Aekumi'

export const projectName = (m: Pick<Model, 'file' | 'untitled'>) =>
  m.untitled || !m.file ? 'Untitled' : m.file.split(/[\\/]/).pop()!.replace(/\.aekumi$/, '')


/* =========================
   Saving and history
   ========================= */

// Updates the screen, then sends the same changes to the project file.
function apply(ops: Op[]) {
  set(ops.reduce(reduce, model))
  writeToFile(ops)
}

// A group of actions that is one step in the history and one write to the file. The actions run one after the other, and each sees what the ones
// before it did, but nothing is shown or saved until they have all run. If one fails, everything is put back as it was and nothing is saved.
let group: { forward: Op[]; inverse: Op[][] } | null = null

export function batch(actions: () => void) {
  if (group) return actions()
  const before = model
  group = { forward: [], inverse: [] }
  try {
    actions()
  } catch (error) {
    model = before
    group = null
    throw error
  }
  const { forward, inverse } = group
  group = null
  if (forward.length === 0) return
  history = record(history, { time: Date.now(), forward, inverse: inverse.reverse().flat() })
  set(model)
  writeToFile(forward)
}

function run(forward: Op[], inverse: Op[], key?: string) {
  if (group) {
    group.forward.push(...forward)
    group.inverse.push(inverse)
    model = forward.reduce(reduce, model)
    return
  }
  // The history is updated first, so anything listening sees it along with the change.
  history = record(history, { key, time: Date.now(), forward, inverse })
  apply(forward)
}

export function undo() {
  const step = undoStep(history)
  if (!step) return
  history = step.history
  apply(step.ops)
}

export function redo() {
  const step = redoStep(history)
  if (!step) return
  history = step.history
  apply(step.ops)
}


/* =========================
   Actions
   ========================= */

// Every place and size is on the grid, whatever made it: a drag, a paste, a new box or an arrangement.
// The size of an actor is a whole number and not on the grid, so it keeps its shape: its own size, 54 by 64, is not on the grid either.
// A size that a box already has is kept as it is, so a size that was typed stays when the box is moved. "exact" keeps a new size as it is too.
const nodeOp = (diagramId: string, node: DiagramNode, exact = false): Op => {
  const grid = model.elements[node.elementId]?.type === 'actor' ? Math.round : onGrid
  const was = model.diagrams[diagramId]?.nodes.find((n) => n.elementId === node.elementId)
  const sized = (size: number, before?: number) => (exact ? Math.round(size) : size === before ? size : grid(size))
  return {
    t: 'node',
    diagramId,
    node: { ...node, x: onGrid(node.x), y: onGrid(node.y), ...(node.width === undefined ? {} : { width: sized(node.width, was?.width) }), ...(node.height === undefined ? {} : { height: sized(node.height, was?.height) }) },
  }
}

// The changes that put boxes back on a diagram in the order they were drawn in. A box that is put back goes on top, so the ones that were
// drawn after the first of them are put back after it, in their order.
const restoreNodes = (diagramId: string, before: DiagramNode[], gone: DiagramNode[]): Op[] => {
  const first = before.findIndex((n) => gone.some((g) => g.elementId === n.elementId))
  if (first === -1) return []
  return before.slice(first).flatMap((n): Op[] => (gone.some((g) => g.elementId === n.elementId) ? [nodeOp(diagramId, n)] : [{ t: 'nodeDelete', diagramId, elementId: n.elementId }, nodeOp(diagramId, n)]))
}

// How a diagram draws a relationship. A line with nothing set is not kept, and is drawn the automatic way.
const tidyLine = (line: DiagramLine): DiagramLine | undefined => {
  const kept = Object.fromEntries(Object.entries(line).filter(([k, v]) => v !== undefined && !((LOOK_KEYS as readonly string[]).includes(k) && v === null))) as DiagramLine
  return LOOK_KEYS.some((k) => kept[k] !== undefined) ? kept : undefined
}

// The change that gives a diagram's line for a relationship a different look, and the change that undoes it.
function lineChange(diagramId: string, relationshipId: string, patch: LineLook): { op: Op; back: Op } {
  const before = model.lines[lineKey(diagramId, relationshipId)]
  const next = tidyLine({ ...before, ...patch, diagramId, relationshipId })
  return {
    op: next ? { t: 'line', line: next } : { t: 'lineDelete', diagramId, relationshipId },
    back: before ? { t: 'line', line: before } : { t: 'lineDelete', diagramId, relationshipId },
  }
}

// Every diagram's line for a relationship, and the diagrams that show both of its ends.
const linesOf = (relationshipId: string) => Object.values(model.lines).filter((l) => l.relationshipId === relationshipId)
const showing = (from: string, to: string) =>
  Object.values(model.diagrams).filter((d) => d.nodes.some((n) => n.elementId === from) && d.nodes.some((n) => n.elementId === to)).map((d) => d.id)

type ElementPatch = { name?: string; description?: string; properties?: Element['properties'] }

// The properties must suit the element's type; storage checks this with Zod.
export function updateElement(id: string, patch: ElementPatch, coalesce = false) {
  const before = model.elements[id]
  run([{ t: 'element', element: { ...before, ...patch } as Element }], [{ t: 'element', element: before }], coalesce ? `element:${id}` : undefined)
}

const classProps = (elementId: string) => {
  const el = model.elements[elementId]
  if (el.type !== 'class') throw new Error('Only a class has attributes and operations')
  return el.properties
}

// Attributes and operations are edited the same way, so one set of functions serves both lists.
export type ListName = 'attributes' | 'operations'
type Member = Attribute | Operation

const membersOf = (elementId: string, list: ListName): Member[] => classProps(elementId)[list]

const setMembers = (elementId: string, list: ListName, members: Member[], coalesce = false) =>
  updateElement(elementId, { properties: { ...classProps(elementId), [list]: members } as ClassProps }, coalesce)

export function addMember(elementId: string, list: ListName, member: Omit<Attribute, 'id'> | Omit<Operation, 'id'>) {
  const id = uid()
  setMembers(elementId, list, [...membersOf(elementId, list), { id, ...member } as Member])
  return id
}

export const updateMember = (elementId: string, list: ListName, memberId: string, patch: Partial<Attribute> | Partial<Operation>) =>
  setMembers(elementId, list, membersOf(elementId, list).map((m) => (m.id === memberId ? { ...m, ...patch } : m)), true)

// The messages that call an operation that is about to be deleted forget it and keep the words they were showing, so nothing is left
// pointing at it. Returns the changes to the diagrams, and what undoes them. An operation no message calls changes nothing.
function forgetCalls(gone: Operation[]): { ops: Op[]; back: Op[] } {
  const ids = new Set(gone.map((o) => o.id))
  const calls = (m: Message) => !!m.operationId && ids.has(m.operationId)
  const changed = Object.values(model.diagrams).filter((d) => d.messages?.some(calls))
  const forget = (m: Message): Message => {
    if (!calls(m)) return m
    const { operationId: _gone, ...kept } = m
    return { ...kept, text: labelOf(m, gone) }
  }
  return {
    ops: changed.map((d): Op => ({ t: 'diagram', diagram: { ...omitNodes(d), messages: d.messages!.map(forget) } })),
    back: changed.map((d): Op => ({ t: 'diagram', diagram: omitNodes(d) })),
  }
}

// Changes a class, and the calls to the operations it no longer has, as one undo step.
function updateClass(elementId: string, properties: ClassProps, gone: Operation[]) {
  const before = model.elements[elementId]
  const extra = forgetCalls(gone)
  run([{ t: 'element', element: { ...before, properties } as Element }, ...extra.ops], [{ t: 'element', element: before }, ...extra.back])
}

export const removeMember = (elementId: string, list: ListName, memberId: string) =>
  updateClass(
    elementId,
    { ...classProps(elementId), [list]: membersOf(elementId, list).filter((m) => m.id !== memberId) } as ClassProps,
    list === 'operations' ? classProps(elementId).operations.filter((o) => o.id === memberId) : [],
  )

// Hiding a list also clears it, so a hidden list never holds lines nobody can see. Undo brings both back.
export const setCompartment = (elementId: string, list: ListName, shown: boolean) =>
  updateClass(
    elementId,
    {
      ...classProps(elementId),
      ...(shown ? {} : { [list]: [] }),
      [list === 'attributes' ? 'hideAttributes' : 'hideOperations']: shown ? undefined : true,
    } as ClassProps,
    !shown && list === 'operations' ? classProps(elementId).operations : [],
  )

// A class with no stereotype is a plain class. The text can be anything, and a blank one is left off.
export const setStereotype = (elementId: string, stereotype?: string, coalesce = false) =>
  updateElement(elementId, { properties: { ...classProps(elementId), stereotype: stereotype?.trim() || undefined } }, coalesce)

export const setTechnology = (elementId: string, technology: string) =>
  updateElement(elementId, { properties: { technology } }, true)

// Each kind is numbered on its own, from one more than how many of that kind there are, past any name already used.
export function addDiagram(type: DiagramType = 'class') {
  const id = uid()
  const names = new Set(Object.values(model.diagrams).map((d) => d.name))
  let n = Object.values(model.diagrams).filter((d) => d.type === type).length + 1
  while (names.has(`${DIAGRAM_KINDS[type].name} ${n}`)) n++
  const diagram = { id, type, name: `${DIAGRAM_KINDS[type].name} ${n}` }
  run([{ t: 'diagram', diagram }], [{ t: 'diagramDelete', id }])
  return id
}

// A class diagram that follows a use case diagram: it suggests the boundary and control classes for what is drawn there.
// It starts out empty, and the suggestions are accepted into it one by one. Returns '' for any other kind of diagram.
export function createDerivedDiagram(sourceId: string) {
  const source = model.diagrams[sourceId]
  if (source?.type !== 'usecase') return ''
  const id = uid()
  const diagram = { id, type: 'class' as const, name: `Classes for ${source.name}`, sourceId }
  run([{ t: 'diagram', diagram }], [{ t: 'diagramDelete', id }])
  return id
}

// The class a suggestion was accepted as, by the id of the actor or use case it came from.
const acceptedClasses = () =>
  new Map(Object.values(model.elements).flatMap((e) => (e.type === 'class' && e.properties.derivedFrom ? [[e.properties.derivedFrom, e.id] as const] : [])))

// What the use case diagram this diagram follows suggests, leaving out what was accepted or dismissed.
const suggestionsOf = (diagramId: string) => {
  const diagram = model.diagrams[diagramId]
  const source = diagram?.sourceId ? model.diagrams[diagram.sourceId] : undefined
  if (!diagram || !source) return { diagram, classes: [], lines: [] }
  return { diagram, ...suggestClasses({ elements: model.elements, relationships: Object.values(model.relationships), onDiagram: source.nodes.map((n) => n.elementId) }) }
}

export function suggestionsFor(diagramId: string): SuggestedClass[] {
  const { diagram, classes } = suggestionsOf(diagramId)
  return diagram ? pendingClasses(classes, new Set(acceptedClasses().keys()), diagram.dismissed ?? []) : []
}

// Suggestions become real classes, placed where they were shown, with the lines the use case diagram had between them.
// A line is drawn once both of its classes exist. One undo takes it all back.
export function acceptSuggestions(diagramId: string, keys: string[], spots: Record<string, Point>) {
  const { classes, lines } = suggestionsOf(diagramId)
  const have = acceptedClasses()
  const fresh = classes.filter((c) => keys.includes(c.key) && !have.has(c.key))
  if (fresh.length === 0) return

  const made = new Map<string, string>()
  const ops: Op[] = []
  fresh.forEach((c, i) => {
    const id = uid()
    made.set(c.key, id)
    const element: Element = {
      id, type: 'class', name: c.name, description: '', parentId: null,
      properties: { attributes: [], operations: [], stereotype: c.stereotype, derivedFrom: c.key },
    }
    ops.push({ t: 'element', element }, nodeOp(diagramId, { elementId: id, ...(spots[c.key] ?? { x: 60 + i * 30, y: 60 + i * 30 }) }))
  })
  for (const line of lines) {
    const from = made.get(line.from) ?? have.get(line.from)
    const to = made.get(line.to) ?? have.get(line.to)
    if (!from || !to || !(made.has(line.from) || made.has(line.to))) continue
    const exists = Object.values(model.relationships).some((r) => r.type === line.type && ((r.from === from && r.to === to) || (r.from === to && r.to === from)))
    if (!exists) ops.push({ t: 'relationship', relationship: { id: uid(), type: line.type, from, to } })
  }
  run(ops, [...made.values()].map((id) => ({ t: 'elementDelete' as const, id })))
}

// A sequence diagram for one use case: the actor, the page and the controller across, the call going down and the answers coming
// back, and a controller for each use case it includes. The page and the controllers are the classes that were accepted for the
// use case diagram, and are made when they are not there yet, so the class diagram fills in at the same time. Every call is made an
// operation of the class that gets it. One undo takes it all back. Returns '' for anything that is not a use case.
export function createSequenceDiagram(useCaseId: string) {
  const plan = planSequence({ elements: model.elements, relationships: Object.values(model.relationships) }, useCaseId)
  if (!plan) return ''
  const id = uid()
  const have = acceptedClasses()

  // The element for each lifeline, and the classes as they will be, so the operations of the calls can be added to them.
  const element = new Map<string, string>()
  const classes = new Map<string, Element & { type: 'class' }>()
  const fresh = new Set<string>()
  for (const lifeline of plan.lifelines) {
    if (lifeline.elementId) {
      element.set(lifeline.key, lifeline.elementId)
      continue
    }
    const existing = have.get(lifeline.key)
    const found = existing ? model.elements[existing] : undefined
    if (existing && found?.type === 'class') {
      element.set(lifeline.key, existing)
      classes.set(existing, structuredClone(found))
      continue
    }
    const made: Element & { type: 'class' } = {
      id: uid(), type: 'class', name: lifeline.name, description: '', parentId: null,
      properties: { attributes: [], operations: [], stereotype: lifeline.kind === 'boundary' ? 'boundary' : 'control', derivedFrom: lifeline.key },
    }
    element.set(lifeline.key, made.id)
    classes.set(made.id, made)
    fresh.add(made.id)
  }

  const messages: Message[] = plan.messages.map((m, i) => {
    const to = element.get(m.to)!
    const receiver = m.kind === 'call' ? classes.get(to) : undefined
    let operationId: string | undefined
    if (receiver) {
      const known = receiver.properties.operations.find((o) => o.name === m.text)
      operationId = known?.id ?? uid()
      if (!known) receiver.properties.operations.push({ id: operationId, name: m.text, params: '', type: '', visibility: 'public' })
    }
    return { id: uid(), from: element.get(m.from)!, to, kind: m.kind, text: m.kind === 'call' ? `${m.text}()` : m.text, ...(operationId ? { operationId } : {}), y: TOP + i * ROW }
  })

  // The lifelines go across the top, spaced so their lines are on the grid.
  const nodes = plan.lifelines.map((l, i): DiagramNode => ({ elementId: element.get(l.key)!, x: 40 + i * 200, y: 20 }))
  const changed = [...classes.values()].filter((c) => fresh.has(c.id) || JSON.stringify(c) !== JSON.stringify(model.elements[c.id]))
  const diagram = { id, type: 'sequence' as const, name: `Sequence for ${model.elements[useCaseId].name}`, messages }
  run(
    [...changed.map((c): Op => ({ t: 'element', element: c })), { t: 'diagram', diagram }, ...nodes.map((n) => nodeOp(id, n))],
    [{ t: 'diagramDelete', id }, ...changed.map((c): Op => (fresh.has(c.id) ? { t: 'elementDelete', id: c.id } : { t: 'element', element: model.elements[c.id] }))],
  )
  return id
}

// Suggestions that are not wanted. They are left out from now on, and Undo brings them back.
export function dismissSuggestions(diagramId: string, keys: string[]) {
  const { nodes: _nodes, ...before } = model.diagrams[diagramId]
  const dismissed = [...new Set([...(before.dismissed ?? []), ...keys])]
  run([{ t: 'diagram', diagram: { ...before, dismissed } }], [{ t: 'diagram', diagram: before }])
}

export function renameDiagram(id: string, name: string) {
  const { nodes: _nodes, ...before } = model.diagrams[id]
  run([{ t: 'diagram', diagram: { ...before, name } }], [{ t: 'diagram', diagram: before }])
}

// Only the layout is lost; the elements stay in the model. The notes on the diagram go with it, because they belong to it alone.
export function deleteDiagram(id: string) {
  const { nodes, ...diagram } = model.diagrams[id]
  const lines = Object.values(model.lines).filter((l) => l.diagramId === id)
  const notes = nodes.map((n) => model.elements[n.elementId]).filter((e) => e && isOwned(e))
  run(
    [...[...notes].reverse().map((e): Op => ({ t: 'elementDelete', id: e.id })), { t: 'diagramDelete', id }],
    [{ t: 'diagram', diagram }, ...notes.map((element): Op => ({ t: 'element', element })), ...nodes.map((n) => nodeOp(id, n)), ...lines.map((line): Op => ({ t: 'line', line }))],
  )
}

type Point = { x: number; y: number }

// A new node goes where it was asked for, or steps down and to the right of the others.
const nextNode = (diagramId: string, elementId: string, at?: Point): DiagramNode => {
  if (at) return { elementId, ...at }
  const count = model.diagrams[diagramId].nodes.length
  return { elementId, x: 60 + count * 30, y: 60 + count * 30 }
}

// Creates a new class and places it in one diagram.
export function addClass(diagramId: string, at?: Point, stereotype?: Stereotype) {
  const id = uid()
  const name = stereotype ? `New${stereotype[0].toUpperCase()}${stereotype.slice(1)}` : 'NewClass'
  const element: Element = { id, type: 'class', name, description: '', parentId: null, properties: { attributes: [], operations: [], stereotype } }
  run([{ t: 'element', element }, nodeOp(diagramId, nextNode(diagramId, id, at))], [{ t: 'elementDelete', id }])
  return id
}

const USE_CASE_NAMES: Record<UseCaseType, string> = { actor: 'New actor', use_case: 'New use case', system_boundary: 'System' }

// A system boundary starts out big enough to hold use cases.
const BOUNDARY_SIZE = { width: 380, height: 260 }

// Creates a new building block (container, datastore, and so on), or an actor, use case or system boundary, and places it
// in one diagram.
export function addElement(diagramId: string, type: ArchType | UseCaseType, at?: Point) {
  const id = uid()
  const base = { id, description: '', parentId: null }
  const element: Element = isUseCaseType(type)
    ? { ...base, type, name: USE_CASE_NAMES[type], properties: {} }
    : { ...base, type, name: `New ${type.replace('_', ' ')}`, properties: { technology: '' } }
  const node = nextNode(diagramId, id, at)
  run([{ t: 'element', element }, nodeOp(diagramId, type === 'system_boundary' ? { ...node, ...BOUNDARY_SIZE } : node)], [{ t: 'elementDelete', id }])
  return id
}

// An element that is on no diagram yet, with everything it has: what a template makes. Its id is its own.
export function createElement(element: Element) {
  run([{ t: 'element', element }], [{ t: 'elementDelete', id: element.id }])
}

// A new note or text box starts out this wide, and grows downwards by itself as the text needs room.
const NOTE_WIDTH = 200

// Creates a new note, or a text box, and places it in one diagram. A sequence diagram has none.
export function addNote(diagramId: string, at?: Point, style: NoteStyle = 'note') {
  if (!canPlaceInDiagram(model.diagrams[diagramId].type, 'note')) return ''
  const id = uid()
  const element: Element = { id, type: 'note', name: '', description: '', parentId: null, properties: { text: '', style } }
  run([{ t: 'element', element }, nodeOp(diagramId, { ...nextNode(diagramId, id, at), width: NOTE_WIDTH })], [{ t: 'elementDelete', id }])
  return id
}

// Creates a part of a wireframe, with the size and the text a new one of its kind has, and places it. It is put inside the smallest container the
// point is over, or inside the one it is given, and a screen is never inside anything.
export function addPart(diagramId: string, kind: WireKind, at?: Point, parentId?: string | null) {
  if (!canPlaceInDiagram(model.diagrams[diagramId].type, 'wire')) return ''
  const id = uid()
  const meta = WIRE[kind]
  const node = nextNode(diagramId, id, at)
  const inside = parentId !== undefined ? parentId : parentFor({ id, x: node.x, y: node.y, width: 0, height: 0 }, containerRects(diagramId), parentsOf())
  const properties: WireProps = { kind, text: meta.text ?? '', ...(meta.items ? { items: [...meta.items] } : {}), ...(kind === 'screen' ? { device: 'desktop' as const } : {}) }
  const element: Element = { id, type: 'wire', name: '', description: '', parentId: kind === 'screen' ? null : inside, properties }
  const sized = { ...node, width: meta.width, height: meta.height }
  const grown = growOps(diagramId, [id], [sized], { ...parentsOf(), [id]: element.parentId })
  run([{ t: 'element', element }, nodeOp(diagramId, sized), ...grown.forward], [...grown.inverse, { t: 'elementDelete', id }])
  return id
}

const wireProps = (id: string) => {
  const el = model.elements[id]
  if (el?.type !== 'wire') throw new Error('Only a part of a wireframe has these properties')
  return el.properties
}

// Changes what a part has. A property that is given as undefined is taken away. Nothing is written when nothing changes.
export function setPart(id: string, patch: { [K in keyof WireProps]?: WireProps[K] | undefined }, coalesce = false) {
  const props = wireProps(id)
  const next = Object.fromEntries(Object.entries({ ...props, ...patch }).filter(([, v]) => v !== undefined)) as WireProps
  if (JSON.stringify(next) !== JSON.stringify(props)) updateElement(id, { properties: next }, coalesce)
}

// Adds parts that a template makes, each with its parent and its place on the diagram, drawn in the order given. A part's parent comes before it.
export function addParts(diagramId: string, parts: { element: Element; rect: { x: number; y: number; width: number; height: number } }[], grown: { forward: Op[]; inverse: Op[] } = { forward: [], inverse: [] }) {
  if (parts.length === 0) return
  run(
    [...parts.flatMap((p): Op[] => [{ t: 'element', element: p.element }, nodeOp(diagramId, { elementId: p.element.id, ...p.rect })]), ...grown.forward],
    [...grown.inverse, ...[...parts].reverse().map((p): Op => ({ t: 'elementDelete', id: p.element.id }))],
  )
}

// Changes a part that is on a diagram: what it has, and where it is and how big. The parts inside it that are not in "listed" move with it.
export function changePart(diagramId: string, id: string, patch: { props?: WireProps; rect?: { x: number; y: number; width: number; height: number } }, listed: ReadonlySet<string>) {
  const before = model.elements[id]
  const was = model.diagrams[diagramId].nodes.find((n) => n.elementId === id)
  if (before?.type !== 'wire' || !was) return
  const forward: Op[] = []
  const inverse: Op[] = []
  if (patch.props) {
    forward.push({ t: 'element', element: { ...before, properties: patch.props } })
    inverse.push({ t: 'element', element: before })
  }
  if (patch.rect) {
    const nodes = model.diagrams[diagramId].nodes
    const move = { elementId: id, ...patch.rect }
    const carried = carriedMoves(diagramId, [move], [move, ...[...listed].map((elementId) => ({ elementId, x: 0, y: 0 }))])
    forward.push(nodeOp(diagramId, { ...was, ...patch.rect }), ...carried.map((m) => nodeOp(diagramId, m)))
    inverse.push(nodeOp(diagramId, was), ...carried.map((m) => nodeOp(diagramId, nodes.find((n) => n.elementId === m.elementId)!)))
  }
  if (forward.length > 0) run(forward, inverse)
}

// Adds a pattern, a group of parts, as one step. It goes inside the smallest container the point is over, or the one it is given.
export function addPattern(diagramId: string, pattern: string, at?: Point, parentId?: string | null) {
  if (!canPlaceInDiagram(model.diagrams[diagramId].type, 'wire')) return []
  const start = nextNode(diagramId, '', at)
  const planned = planPattern(pattern, start)
  if (planned.length === 0) return []
  const ids = planned.map(() => uid())
  const inside = parentId !== undefined ? parentId : parentFor({ id: ids[0], x: start.x, y: start.y, width: 0, height: 0 }, containerRects(diagramId), parentsOf())
  const made = planned.map((p, i) => ({
    element: { id: ids[i], type: 'wire', name: '', description: '', parentId: p.parent === -1 ? (p.props.kind === 'screen' ? null : inside) : ids[p.parent], properties: p.props } as Element,
    rect: p.rect,
  }))
  const grown = growOps(diagramId, ids, made.map((m) => ({ elementId: m.element.id, ...m.rect })), { ...parentsOf(), ...Object.fromEntries(made.map((m) => [m.element.id, m.element.parentId])) })
  addParts(diagramId, made, grown)
  return ids
}

// Lays out the parts inside a part again, one under the other or side by side as its layout says, and keeps their sizes. The parts that hold the ones
// arranged grow by the same rules as for a move, so a screen and a part with a fixed size keep theirs. Everything is one step.
export function arrangeParts(diagramId: string, id: string) {
  const nodes = model.diagrams[diagramId].nodes
  const was = nodes.find((n) => n.elementId === id)
  const root = model.elements[id]
  if (!was || root?.type !== 'wire') return
  const parents = parentsOf()
  const kids = (of: string) => nodes.filter((n) => parents[n.elementId] === of)
  if (kids(id).length === 0) return
  const tree = (n: DiagramNode, top: boolean, stretched: boolean): LayoutIn => {
    const p = (model.elements[n.elementId] as Extract<Element, { type: 'wire' }>).properties
    const own = !stretched && p.layout?.width !== 'fill'
    return {
      kind: p.kind, ...(p.text ? { text: p.text } : {}), ...(p.device ? { device: p.device } : {}), ...(p.layout ? { layout: p.layout } : {}),
      ...(top || own ? { width: n.width } : {}), ...(top ? {} : { height: n.height }),
      parts: kids(n.elementId).map((c) => tree(c, false, p.layout?.align === 'stretch' && (p.layout?.direction ?? 'column') === 'column')),
    }
  }
  const [out] = layoutParts([tree(was, true, false)], { x: 0, y: 0 })
  const placed: DiagramNode[] = []
  const walk = (o: typeof out, of: string, ox: number, oy: number) =>
    kids(of).forEach((c, i) => {
      const r = o.parts[i]
      placed.push({ ...c, x: ox + r.x, y: oy + r.y, width: r.width, height: r.height })
      walk(r, c.elementId, ox + r.x, oy + r.y)
    })
  walk(out, id, was.x, was.y)
  const grown = growOps(diagramId, placed.map((n) => n.elementId), placed, parents)
  const before = (n: DiagramNode) => nodes.find((x) => x.elementId === n.elementId)!
  run([...placed.map((n) => nodeOp(diagramId, n)), ...grown.forward], [...placed.map((n) => nodeOp(diagramId, before(n))), ...grown.inverse])
}

// Gives a screen the size of a device, with the device it is for, in one step. Custom keeps the size it has.
export function setDevice(diagramId: string, id: string, device: Device) {
  const props = wireProps(id)
  const was = model.diagrams[diagramId].nodes.find((n) => n.elementId === id)
  if (!was || props.device === device) return
  const before = model.elements[id]
  run(
    [{ t: 'element', element: { ...before, properties: { ...props, device } } as Element }, nodeOp(diagramId, { ...was, ...(device === 'custom' ? {} : DEVICES[device]) })],
    [{ t: 'element', element: before }, nodeOp(diagramId, was)],
  )
}

// The changes that draw a diagram's boxes in another order. A box that is put back goes on top, so everything from the first one that moves is put back.
const reorderOps = (diagramId: string, from: DiagramNode[], to: DiagramNode[]): Op[] => {
  const first = to.findIndex((n, i) => n.elementId !== from[i]?.elementId)
  return first === -1 ? [] : to.slice(first).flatMap((n): Op[] => [{ t: 'nodeDelete', diagramId, elementId: n.elementId }, nodeOp(diagramId, n)])
}

// Draws a part above the parts that share its parent, or below them. What is inside it goes with it, and it stays above the part it is inside.
export function orderPart(diagramId: string, id: string, where: 'front' | 'back') {
  const nodes = model.diagrams[diagramId].nodes
  const parents = parentsOf()
  const subtree = new Set([id, ...descendants(parents, id)])
  const moving = nodes.filter((n) => subtree.has(n.elementId))
  const rest = nodes.filter((n) => !subtree.has(n.elementId))
  const parent = parents[id]
  // The block of the parent runs from the parent to the last part inside it, and a part with no parent has the whole diagram.
  const block = parent ? new Set([parent, ...descendants(parents, parent)]) : null
  const inBlock = rest.map((n, i) => (!block || block.has(n.elementId) ? i : -1)).filter((i) => i !== -1)
  if (inBlock.length === 0) return
  const at = where === 'front' ? inBlock[inBlock.length - 1] + 1 : parent ? inBlock[0] + 1 : 0
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)]
  const forward = reorderOps(diagramId, nodes, next)
  if (forward.length > 0) run(forward, reorderOps(diagramId, next, nodes))
}

const noteProps = (id: string) => {
  const el = model.elements[id]
  if (el?.type !== 'note') throw new Error('Only a note has text and a style')
  return el.properties
}

// Each committed edit is one undo step. Nothing is written when the text is the same.
export function setNoteText(id: string, text: string) {
  const props = noteProps(id)
  if (props.text !== text) updateElement(id, { properties: { ...props, text } })
}

// Switching keeps the text, the place and the size, because only the style changes.
export function setNoteStyle(id: string, style: NoteStyle) {
  const props = noteProps(id)
  if (props.style !== style) updateElement(id, { properties: { ...props, style } })
}

// A note that was cut is no longer in the model, so the clipboard keeps what it was, and these are looked in after the model.
const findElement = (id: string, kept: Element[]) => model.elements[id] ?? kept.find((e) => e.id === id)

// Copies elements, and the connections between them, as new elements in one diagram. They are shifted so
// they do not sit exactly on the originals, or with their top left corner at a point. Elements this kind of
// diagram cannot hold are skipped. Returns the new ids.
// The places the elements had when they were copied can be given, because the diagram they were on may have changed since, or
// may no longer have them when they were cut.
// A box with no group, for a box that is put in another diagram, where the group does not go.
const withoutGroup = ({ groupId: _, ...node }: DiagramNode): DiagramNode => node

// Puts boxes in one group, with the whole of any group that one of them is in already. The boxes of a group are picked and moved together.
export function groupNodes(diagramId: string, ids: string[]): string[] {
  const nodes = model.diagrams[diagramId]?.nodes ?? []
  const members = groupMates(nodes, ids).filter((id) => nodes.some((n) => n.elementId === id))
  if (members.length < 2) return []
  const groupId = uid()
  const before = nodes.filter((n) => members.includes(n.elementId))
  run(before.map((n) => nodeOp(diagramId, { ...n, groupId })), before.map((n) => nodeOp(diagramId, n)))
  return members
}

// Takes every box of the groups that the boxes are in out of them.
export function ungroupNodes(diagramId: string, ids: string[]): string[] {
  const nodes = model.diagrams[diagramId]?.nodes ?? []
  const members = groupMates(nodes, ids)
  const before = nodes.filter((n) => n.groupId && members.includes(n.elementId))
  if (before.length === 0) return []
  run(before.map((n) => nodeOp(diagramId, withoutGroup(n))), before.map((n) => nodeOp(diagramId, n)))
  return before.map((n) => n.elementId)
}

// A line's look with its bends moved along, for a line whose boxes were moved.
const withBendsMoved = (look: DiagramLine, dx: number, dy: number): DiagramLine => (look.bends ? { ...look, bends: look.bends.map((b) => ({ x: b.x + dx, y: b.y + dy })) } : look)

export function pasteElements(fromDiagramId: string, ids: string[], diagramId: string, shift: number, at?: Point, spots?: DiagramNode[], kept: Element[] = []) {
  const diagram = model.diagrams[diagramId]
  const source = { nodes: spots ?? model.diagrams[fromDiagramId]?.nodes ?? [] }
  const copied = ids.filter((id) => findElement(id, kept) && canPlaceInDiagram(diagram.type, findElement(id, kept)!.type))
  if (copied.length === 0) return []

  const newId = new Map(copied.map((id) => [id, uid()]))
  const ops: Op[] = []
  const spot = (id: string): Omit<DiagramNode, 'elementId'> => source?.nodes.find((n) => n.elementId === id) ?? { x: 60, y: 60 }
  const dx = at ? at.x - Math.min(...copied.map((id) => spot(id).x)) : shift
  const dy = at ? at.y - Math.min(...copied.map((id) => spot(id).y)) : shift
  copied.forEach((id) => {
    const original = findElement(id, kept)!
    ops.push({ t: 'element', element: { ...structuredClone(original), id: newId.get(id)!, name: isOwned(original) ? original.name : `${original.name} copy`, parentId: original.parentId && newId.has(original.parentId) ? newId.get(original.parentId)! : null } as Element })
    ops.push(nodeOp(diagramId, { elementId: newId.get(id)!, x: spot(id).x + dx, y: spot(id).y + dy, width: spot(id).width, height: spot(id).height }))
  })
  Object.values(model.relationships)
    .filter((r) => newId.has(r.from) && newId.has(r.to))
    .forEach((r) => {
      const copy = { ...r, id: uid(), from: newId.get(r.from)!, to: newId.get(r.to)! }
      ops.push({ t: 'relationship', relationship: copy })
      // The copy is drawn the way the original was, in the diagram it was copied from.
      const look = model.lines[lineKey(fromDiagramId, r.id)]
      if (look) ops.push({ t: 'line', line: { ...withBendsMoved(look, dx, dy), diagramId, relationshipId: copy.id } })
    })
  run(ops, [...newId.values()].map((id) => ({ t: 'elementDelete' as const, id })))
  return [...newId.values()]
}

// Puts elements that are already in the model into a diagram, where they were in the diagram they came from, or at a place with
// the same distances between them. It is the same element, not a copy. Ones that are already on the diagram are left out. The
// lines between them are drawn there the way they were drawn in the diagram they came from.
// A note is never shared, so a note that is pasted this way is a new note with the same text.
export function pasteAsReference(fromDiagramId: string, ids: string[], diagramId: string, shift: number, at?: Point, spots?: DiagramNode[], kept: Element[] = []) {
  const diagram = model.diagrams[diagramId]
  const source = { nodes: spots ?? model.diagrams[fromDiagramId]?.nodes ?? [] }
  const fits = (id: string) => canPlaceInDiagram(diagram.type, findElement(id, kept)!.type)
  const noted = ids.filter((id) => findElement(id, kept) && isOwned(findElement(id, kept)!) && fits(id))
  const placed = ids.filter((id) => model.elements[id] && !isOwned(model.elements[id]) && fits(id) && !diagram.nodes.some((n) => n.elementId === id))
  if (placed.length + noted.length === 0) return []
  const spot = (id: string): DiagramNode => source?.nodes.find((n) => n.elementId === id) ?? { elementId: id, x: 60, y: 60 }
  const all = [...placed, ...noted]
  const dx = at ? at.x - Math.min(...all.map((id) => spot(id).x)) : shift
  const dy = at ? at.y - Math.min(...all.map((id) => spot(id).y)) : shift
  const ops: Op[] = placed.map((id) => nodeOp(diagramId, { ...withoutGroup(spot(id)), x: spot(id).x + dx, y: spot(id).y + dy }))
  const fresh = new Map(noted.map((id) => [id, uid()]))
  const copies = noted.map((id) => {
    const original = findElement(id, kept)!
    return { ...structuredClone(original), id: fresh.get(id)!, parentId: original.parentId && fresh.has(original.parentId) ? fresh.get(original.parentId)! : null } as Element
  })
  copies.forEach((copy, i) => ops.push({ t: 'element', element: copy }, nodeOp(diagramId, { ...withoutGroup(spot(noted[i])), elementId: copy.id, x: spot(noted[i]).x + dx, y: spot(noted[i]).y + dy })))
  for (const r of Object.values(model.relationships)) {
    const look = model.lines[lineKey(fromDiagramId, r.id)]
    if (look && placed.includes(r.from) && placed.includes(r.to) && !model.lines[lineKey(diagramId, r.id)]) ops.push({ t: 'line', line: { ...withBendsMoved(look, dx, dy), diagramId } })
  }
  run(ops, [
    ...copies.map((c): Op => ({ t: 'elementDelete', id: c.id })),
    ...placed.map((elementId): Op => ({ t: 'nodeDelete', diagramId, elementId })),
    ...ops.filter((o) => o.t === 'line').map((o): Op => ({ t: 'lineDelete', diagramId, relationshipId: (o as { line: DiagramLine }).line.relationshipId })),
  ])
  return [...placed, ...copies.map((c) => c.id)]
}

// Shows an existing element in another diagram.
export function placeElement(diagramId: string, elementId: string, at?: Point) {
  const diagram = model.diagrams[diagramId]
  if (!canPlaceInDiagram(diagram.type, model.elements[elementId].type) || isNote(model.elements[elementId])) return
  if (diagram.nodes.some((n) => n.elementId === elementId)) return
  run([nodeOp(diagramId, nextNode(diagramId, elementId, at))], [{ t: 'nodeDelete', diagramId, elementId }])
}

// Layout only: never touches the element. Nodes moved together are one undo step.
// Moves made one after the other with the same key, such as holding an arrow key, are one undo step.
// The parts of each wireframe, by the part they are inside.
const parentsOf = (): Record<string, string | null> => Object.fromEntries(Object.values(model.elements).filter((e) => e.type === 'wire').map((e) => [e.id, e.parentId]))

// The moves of the parts inside the ones that move, by the distance the part they are inside moved.
function carriedMoves(diagramId: string, picked: DiagramNode[], all: DiagramNode[]): DiagramNode[] {
  const nodes = model.diagrams[diagramId].nodes
  const given = new Set(all.map((m) => m.elementId))
  const found = new Map<string, DiagramNode>()
  for (const m of picked) {
    const was = nodes.find((n) => n.elementId === m.elementId)!
    for (const id of descendants(parentsOf(), m.elementId)) {
      const node = nodes.find((n) => n.elementId === id)
      if (node && !given.has(id) && !found.has(id)) found.set(id, { ...node, x: node.x + m.x - was.x, y: node.y + m.y - was.y })
    }
  }
  return [...found.values()]
}

// The boxes on a wireframe that can hold other parts, where they are or where they are put.
const containerRects = (diagramId: string, place: (n: DiagramNode) => DiagramNode = (n) => n) =>
  model.diagrams[diagramId].nodes.flatMap((n) => {
    const e = model.elements[n.elementId]
    const p = place(n)
    return e?.type === 'wire' && WIRE[e.properties.kind].container ? [{ id: e.id, x: p.x, y: p.y, width: p.width ?? 0, height: p.height ?? 0 }] : []
  })

// The parts that hold others grow to hold the ones that were put in them or moved or resized, to the right and downwards, with the padding they have. They never
// get smaller. A screen is as big as its device, and a part with a fixed size keeps it, so neither grows. The size of what was started from is in "placed", for
// those that are not on the diagram yet or are somewhere else than they are now.
function growOps(diagramId: string, started: string[], placed: DiagramNode[], parents: Record<string, string | null>): { forward: Op[]; inverse: Op[] } {
  const nodes = model.diagrams[diagramId].nodes
  const rects = new Map<string, DiagramNode>(nodes.map((n) => [n.elementId, n]))
  for (const n of placed) rects.set(n.elementId, n)
  const grown = new Map<string, DiagramNode>()
  const pending = [...started]
  for (let id = pending.shift(); id !== undefined; id = pending.shift()) {
    const child = rects.get(id)
    const parentId = parents[id]
    const parent = parentId ? rects.get(parentId) : undefined
    const holder = parentId ? model.elements[parentId] : undefined
    if (!child || !parent || holder?.type !== 'wire' || holder.properties.kind === 'screen' || holder.properties.fixed || child.width === undefined || child.height === undefined || parent.width === undefined || parent.height === undefined) continue
    const padding = holder.properties.layout?.padding ?? (holder.properties.layout?.direction === 'row' ? LAYOUT_PADDING / 2 : LAYOUT_PADDING)
    const up = (n: number) => Math.ceil(n / STEP) * STEP
    const width = Math.max(parent.width, up(child.x + child.width + padding - parent.x))
    const height = Math.max(parent.height, up(child.y + child.height + padding - parent.y))
    if (width === parent.width && height === parent.height) continue
    const next = { ...parent, width, height }
    rects.set(parent.elementId, next)
    grown.set(parent.elementId, next)
    pending.push(parent.elementId)
  }
  const there = [...grown.keys()].flatMap((id) => nodes.filter((n) => n.elementId === id))
  return { forward: [...grown.values()].map((n) => nodeOp(diagramId, n)), inverse: there.map((n) => nodeOp(diagramId, n)) }
}

// A part that was moved is inside the smallest container its middle is over, and that container is its parent. Parts that go with another one
// keep their parent. A part that is put inside a container is drawn over it, so it and the parts inside it go to the top, in their order.
function reparent(diagramId: string, picked: DiagramNode[], moved: DiagramNode[]): { forward: Op[]; inverse: Op[] } {
  const nodes = model.diagrams[diagramId].nodes
  // A move gives a place only, so the size stays what it was.
  const place = (n: DiagramNode) => {
    const m = moved.find((x) => x.elementId === n.elementId)
    return m ? { ...n, x: m.x, y: m.y } : n
  }
  const containers = containerRects(diagramId, place)
  const parents = parentsOf()
  const forward: Op[] = []
  const inverse: Op[] = []
  const toTop: DiagramNode[] = []
  const carriedIds = new Set(moved.filter((m) => !picked.some((p) => p.elementId === m.elementId)).map((m) => m.elementId))
  for (const m of picked) {
    const e = model.elements[m.elementId]
    if (e?.type !== 'wire' || carriedIds.has(e.id) || picked.some((p) => p.elementId !== e.id && descendants(parents, p.elementId).includes(e.id))) continue
    const at = place(nodes.find((n) => n.elementId === e.id)!)
    const middle = { id: e.id, x: at.x + (at.width ?? 0) / 2, y: at.y + (at.height ?? 0) / 2, width: 0, height: 0 }
    const parentId = parentFor(middle, containers, parents)
    if (parentId === e.parentId) continue
    forward.push({ t: 'element', element: { ...e, parentId } })
    inverse.push({ t: 'element', element: e })
    toTop.push(...nodes.filter((n) => n.elementId === e.id || descendants(parents, e.id).includes(n.elementId)))
  }
  if (toTop.length === 0) return { forward, inverse }
  const order = nodes.filter((n) => toTop.some((t) => t.elementId === n.elementId))
  forward.push(...order.flatMap((n): Op[] => [{ t: 'nodeDelete', diagramId, elementId: n.elementId }, nodeOp(diagramId, place(n))]))
  inverse.push(...restoreNodes(diagramId, nodes, order))
  return { forward, inverse }
}

// With keepParents, the parts of a wireframe stay in the parts they are in, as when they are aligned or distributed. A drag moves a part into the container it is dropped on.
export function moveNodes(diagramId: string, moves: DiagramNode[], ends: Record<string, Pick<LineLook, 'drawnFrom' | 'drawnTo' | 'bends'>> = {}, key?: string, keepParents = false) {
  const nodes = model.diagrams[diagramId].nodes
  // Nodes that are not here or did not actually move are skipped, so a drag reported twice is one step.
  const picked = moves.filter((m) => nodes.some((n) => n.elementId === m.elementId && (n.x !== m.x || n.y !== m.y)))
  if (picked.length === 0) return
  // Only the position changes, so a box keeps the size it was given.
  const before = (m: DiagramNode) => nodes.find((n) => n.elementId === m.elementId)!
  const wireframe = model.diagrams[diagramId].type === 'wireframe'
  // On a wireframe the parts inside a part that moves go with it, by the same distance, unless they were given a move of their own.
  const carried = wireframe ? carriedMoves(diagramId, picked, moves) : []
  const moved = [...picked, ...carried]
  const reparented = wireframe && !keepParents ? reparent(diagramId, picked, moved) : { forward: [], inverse: [] }
  // A part that is moved into another, or further inside the one it is in, makes that one grow to hold it.
  const parents = { ...parentsOf(), ...Object.fromEntries(reparented.forward.flatMap((o) => (o.t === 'element' && o.element.type === 'wire' ? [[o.element.id, o.element.parentId] as const] : []))) }
  const grown = wireframe ? growOps(diagramId, picked.map((m) => m.elementId), moved.map((m) => ({ ...before(m), x: m.x, y: m.y })), parents) : { forward: [], inverse: [] }
  // The lines on the boxes keep the crosses they were drawn to, unless they were given others to choose from.
  const changed = Object.keys(ends).filter((id) => model.relationships[id]).map((id) => lineChange(diagramId, id, ends[id]))
  run(
    [...moved.map((m) => nodeOp(diagramId, { ...before(m), x: m.x, y: m.y })), ...reparented.forward, ...grown.forward, ...changed.map((c) => c.op)],
    [...moved.map((m) => nodeOp(diagramId, before(m))), ...reparented.inverse, ...grown.inverse, ...changed.map((c) => c.back)],
    key && `${key}:${diagramId}`,
  )
}

// Boxes put in new places by Arrange, and boundaries given the size they now need, with the lines that let go of the places they were put on and the ends
// Tidy picked for them in the new layout. Boxes that are not given stay as they are, and it is one undo step.
export function arrangeNodes(diagramId: string, moves: { id: string; x: number; y: number; width?: number; height?: number }[], ends: Record<string, LineLook>, tidied: Record<string, LineLook> = {}) {
  const nodes = model.diagrams[diagramId].nodes
  const made = moves.flatMap((m) => {
    const before = nodes.find((n) => n.elementId === m.id)
    if (!before) return []
    const after = nodeOp(diagramId, { ...before, x: m.x, y: m.y, ...(m.width === undefined ? {} : { width: m.width }), ...(m.height === undefined ? {} : { height: m.height }) })
    return JSON.stringify(after) === JSON.stringify(nodeOp(diagramId, before)) ? [] : [{ forward: after, back: nodeOp(diagramId, before) }]
  })
  const both = Object.fromEntries([...new Set([...Object.keys(ends), ...Object.keys(tidied)])].map((id) => [id, { ...ends[id], ...tidied[id] }]))
  const lines = Object.keys(both).filter((id) => model.relationships[id]).map((id) => lineChange(diagramId, id, both[id]))
  if (made.length === 0 && Object.keys(tidied).length === 0) return
  run([...made.map((m) => m.forward), ...lines.map((l) => l.op)], [...made.map((m) => m.back), ...lines.map((l) => l.back)])
}

// Ends given to lines by Tidy. They are stored like ends drawn by hand, and it is one undo step.
export function placeEnds(diagramId: string, ends: Record<string, LineLook>) {
  const changed = Object.keys(ends).filter((id) => model.relationships[id]).map((id) => lineChange(diagramId, id, ends[id]))
  if (changed.length === 0) return
  run(changed.map((c) => c.op), changed.map((c) => c.back))
}

// A screen that is given a size by hand is for the device that has that size, or custom. Only the screens whose device changes give ops.
function deviceFor(elementId: string, width: number, height: number): { forward: Op[]; inverse: Op[] } {
  const screen = model.elements[elementId]
  if (screen?.type !== 'wire' || screen.properties.kind !== 'screen') return { forward: [], inverse: [] }
  const device = deviceOf(width, height)
  if (device === (screen.properties.device ?? 'desktop')) return { forward: [], inverse: [] }
  return { forward: [{ t: 'element', element: { ...screen, properties: { ...screen.properties, device } } }], inverse: [{ t: 'element', element: screen }] }
}

// A box was resized by hand. Dragging a top or left edge moves the box too, so the position is saved with the size.
export function resizeNode(diagramId: string, elementId: string, box: { x: number; y: number; width: number; height: number }, exact = false) {
  const before = model.diagrams[diagramId].nodes.find((n) => n.elementId === elementId)
  if (!before) return
  if (before.x === box.x && before.y === box.y && before.width === box.width && before.height === box.height) return
  // A part of a wireframe that is made bigger makes the part it is in grow to hold it.
  const grown = growOps(diagramId, [elementId], [{ ...before, ...box }], parentsOf())
  const device = deviceFor(elementId, box.width, box.height)
  run([nodeOp(diagramId, { ...before, ...box }, exact), ...grown.forward, ...device.forward], [...device.inverse, ...grown.inverse, nodeOp(diagramId, before)])
}

// Sets or clears the width and height of several boxes. A number sets it, null clears it so the box fits its content again, and
// leaving it out keeps it. Boxes that are not here or would not change are skipped, and the rest is one undo step.
export function sizeNodes(diagramId: string, changes: { elementId: string; width?: number | null; height?: number | null }[]) {
  const nodes = model.diagrams[diagramId].nodes
  const wireframe = model.diagrams[diagramId].type === 'wireframe'
  const sized = (before: DiagramNode, change: { width?: number | null; height?: number | null }): DiagramNode => {
    const { width, height, ...rest } = before
    const next = { ...rest, ...(change.width === undefined ? { width } : change.width === null ? {} : { width: change.width }), ...(change.height === undefined ? { height } : change.height === null ? {} : { height: change.height }) }
    return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as DiagramNode
  }
  // A size that the layout of the part it is in sets is left as it is, as in the Properties panel.
  const own = (c: { elementId: string; width?: number | null; height?: number | null }) => {
    const e = model.elements[c.elementId]
    const holder = e?.type === 'wire' && e.parentId ? model.elements[e.parentId] : undefined
    if (!wireframe || e?.type !== 'wire') return c
    const set = controlledSizes(e.properties, holder?.type === 'wire' ? holder.properties : undefined)
    // A part of a wireframe that is reset gets the size it starts with, which is not too small for what it holds.
    const start = natural({ ...e.properties, parts: [] })
    const width = set.width ? undefined : c.width === null ? start.width : c.width
    const height = set.height ? undefined : c.height === null ? start.height : c.height
    return { ...c, width, height }
  }
  const made = changes.map(own).flatMap((c) => {
    const before = nodes.find((n) => n.elementId === c.elementId)
    if (!before) return []
    const next = sized(before, c)
    const after = nodeOp(diagramId, next)
    return JSON.stringify(after) === JSON.stringify(nodeOp(diagramId, before)) ? [] : [{ before, next, forward: after, back: nodeOp(diagramId, before) }]
  })
  if (made.length === 0) return
  // On a wireframe the parts that hold the ones that were sized grow to hold them, and a part that was sized grows to hold what is in it.
  const placed = made.map((m) => m.next)
  const parents = parentsOf()
  const inside = Object.keys(parents).filter((id) => placed.some((n) => n.elementId === parents[id]))
  const grown = wireframe ? growOps(diagramId, [...placed.map((n) => n.elementId), ...inside], placed, parents) : { forward: [], inverse: [] }
  const devices = wireframe ? placed.map((n) => deviceFor(n.elementId, n.width ?? 0, n.height ?? 0)) : []
  run([...made.map((m) => m.forward), ...grown.forward, ...devices.flatMap((d) => d.forward)], [...devices.flatMap((d) => d.inverse), ...grown.inverse, ...made.map((m) => m.back)])
}

// A call to a class is a call to one of its operations. When the class is deleted its operations go with it, so a call to it forgets
// the operation and keeps the words it was showing, which are the operation as it was.
function forgetOperations<T extends Omit<Diagram, 'nodes'>>(diagram: T, before: Message[] | undefined, receiverId: string): T {
  const receiver = model.elements[receiverId]
  const operations = receiver?.type === 'class' ? receiver.properties.operations : []
  if (!diagram.messages) return diagram
  return {
    ...diagram,
    messages: diagram.messages.map((m) => {
      const original = before?.find((b) => b.id === m.id)
      // A call whose lifeline was taken off the diagram earlier has no receiver any more, but still names the operation.
      if (!original?.operationId || (original.to !== receiverId && !operations.some((o) => o.id === original.operationId))) return m
      const { operationId: _gone, ...kept } = m
      return { ...kept, text: labelOf(original, operations) }
    }),
  }
}

// The diagram with the messages and bars that were on a lifeline left where they were, joined to nothing. It is nothing when
// the lifeline had none.
const LIFELINE_WIDTH = 160
const ACTOR_WIDTH = 100
function detach(diagram: Diagram, elementId: string): Omit<Diagram, 'nodes'> | null {
  const { nodes, ...rest } = diagram
  const node = nodes.find((n) => n.elementId === elementId)
  if (!node) return null
  const x = node.x + (node.width ?? (model.elements[elementId]?.type === 'actor' ? ACTOR_WIDTH : LIFELINE_WIDTH)) / 2
  const used = rest.messages?.some((m) => m.from === elementId || m.to === elementId) || rest.bars?.some((b) => b.lifeline === elementId)
  if (!used) return null
  return {
    ...rest,
    ...(rest.messages && { messages: rest.messages.map((m) => ({ ...m, ...(m.from === elementId ? { from: '', fromX: x } : {}), ...(m.to === elementId ? { to: '', toX: x } : {}) })) }),
    ...(rest.bars && { bars: rest.bars.map((b) => (b.lifeline === elementId ? { ...b, lifeline: '', x } : b)) }),
  }
}

// Removes elements from one diagram only; the model keeps them, and so does it keep the lines on them. Lines that were picked as well are
// deleted for good, from every diagram. Everything is one undo step.
export function removeElementsFromDiagram(diagramId: string, elementIds: string[], relationshipIds: string[] = []) {
  const { nodes, ...diagram } = model.diagrams[diagramId]
  // A part of a wireframe takes the parts inside it away with it.
  const withParts = [...new Set([...elementIds, ...elementIds.flatMap((id) => (model.elements[id]?.type === 'wire' ? descendants(parentsOf(), id) : []))])]
  const gone = nodes.filter((n) => withParts.includes(n.elementId))
  const lines = relationshipIds.map((id) => model.relationships[id]).filter(Boolean)
  if (gone.length === 0 && lines.length === 0) return
  // The messages and bars of a lifeline that is taken off a sequence diagram stay where they were, joined to nothing.
  let working: Diagram = model.diagrams[diagramId]
  let changed = false
  for (const n of gone) {
    const next = detach(working, n.elementId)
    if (next) {
      working = { ...next, nodes: working.nodes }
      changed = true
    }
  }
  const { nodes: _nodes, ...detached } = working
  // A note belongs to this diagram alone, so taking it off deletes it, and undo brings the element back before its place.
  const notes = gone.map((n) => model.elements[n.elementId]).filter((e) => e && isOwned(e))
  const isNoteNode = (n: DiagramNode) => notes.some((e) => e.id === n.elementId)
  run(
    [
      ...[...gone].reverse().map((n): Op => (isNoteNode(n) ? { t: 'elementDelete', id: n.elementId } : { t: 'nodeDelete', diagramId, elementId: n.elementId })),
      ...lines.map((r): Op => ({ t: 'relationshipDelete', id: r.id })),
      ...(changed ? [{ t: 'diagram' as const, diagram: detached }] : []),
    ],
    [
      ...notes.map((element): Op => ({ t: 'element', element })),
      ...restoreNodes(diagramId, nodes, gone),
      ...(changed ? [{ t: 'diagram' as const, diagram }] : []),
      ...lines.map((relationship): Op => ({ t: 'relationship', relationship })),
      ...lines.flatMap((r) => linesOf(r.id)).map((line): Op => ({ t: 'line', line })),
    ],
  )
}

export const removeFromDiagram = (diagramId: string, elementId: string) => removeElementsFromDiagram(diagramId, [elementId])

/* =========================
   Sequence diagram messages
   ========================= */

// What was typed on a call, and whether it was only a name.
const typedOperation = (text: string) => ({ ...parseOperation(text, { name: '' }), nameOnly: !/[(:]/.test(text) })

// The operation a call to a class is a call to. A call is matched by its whole definition, and a name alone is matched by name. If the class
// has no such operation, the call makes it, so drawing a call fills in the class. A name that several operations have is joined to none, until
// the user chooses. Returns nothing for anything that is not a class, or when the text has no name yet.
function operationFor(receiverId: string, text: string): { operationId?: string; ops: Op[]; back: Op[] } {
  const receiver = model.elements[receiverId]
  if (receiver?.type !== 'class') return { ops: [], back: [] }
  const typed = typedOperation(text)
  const { name, params, type } = typed
  if (!name) return { ops: [], back: [] }
  const match = matchOperation(typed, receiver.properties.operations)
  if (match.kind === 'one') return { operationId: match.id, ops: [], back: [] }
  if (match.kind === 'several') return { ops: [], back: [] }
  const made: Operation = { id: uid(), name, params, type, visibility: 'public' }
  const element: Element = { ...receiver, properties: { ...receiver.properties, operations: [...receiver.properties.operations, made] } }
  return { operationId: made.id, ops: [{ t: 'element', element }], back: [{ t: 'element', element: receiver }] }
}

// Gives the messages that have no height of their own the one they are drawn at, so they stay there when others are added or
// taken away.
const withHeights = (messages: Message[]) => messages.map((m, i) => (m.y === undefined ? { ...m, y: TOP + i * ROW } : m))

// Saves a sequence diagram's messages and bars, with any other changes that go with them, as one step.
function saveSequence(diagramId: string, patch: { messages?: Message[]; bars?: Bar[]; fragments?: Fragment[] }, extra: { ops: Op[]; back: Op[] } = { ops: [], back: [] }, key?: string) {
  const { nodes: _nodes, ...diagram } = model.diagrams[diagramId]
  run([...extra.ops, { t: 'diagram', diagram: { ...diagram, ...patch } }], [...extra.back, { t: 'diagram', diagram }], key)
}

// Takes away the bars and messages that are picked, as one undo step.
export function deleteSequenceItems(diagramId: string, picked: { bars: string[]; messages: string[]; fragments?: string[] }) {
  const diagram = model.diagrams[diagramId]
  saveSequence(diagramId, {
    bars: (diagram.bars ?? []).filter((b) => !picked.bars.includes(b.id)),
    messages: (diagram.messages ?? []).filter((m) => !picked.messages.includes(m.id)),
    // A fragment is only a shape, so what is inside it stays.
    ...(picked.fragments?.length ? { fragments: (diagram.fragments ?? []).filter((f) => !picked.fragments!.includes(f.id)) } : {}),
  })
}

// Moves the bars and messages that are picked across and down. A message only goes down, and a bar that is on a lifeline stays on
// it, so only a bar that is joined to none goes across. Moves made one after the other are one undo step, unless they are not to be joined,
// as with a drag.
export function nudgeSequence(diagramId: string, picked: { bars: string[]; messages: string[]; fragments?: string[] }, dx: number, dy: number, join = true) {
  const diagram = model.diagrams[diagramId]
  const bars = (diagram.bars ?? []).map((b) => (picked.bars.includes(b.id) ? { ...b, top: onGrid(b.top + dy), bottom: onGrid(b.bottom + dy), ...(b.lifeline === '' && b.x !== undefined ? { x: onGrid(b.x + dx) } : {}) } : b))
  const messages = withHeights(diagram.messages ?? []).map((m) => (picked.messages.includes(m.id) ? { ...m, y: onGrid((m.y ?? 0) + dy) } : m))
  // A fragment goes across and down with its dividing line, and what is inside it is only moved if it is picked as well.
  const fragments = (diagram.fragments ?? []).map((f) => (picked.fragments?.includes(f.id) ? moveFragment(f, dx, dy) : f))
  if (JSON.stringify(bars) === JSON.stringify(diagram.bars ?? []) && JSON.stringify(messages) === JSON.stringify(diagram.messages ?? []) && JSON.stringify(fragments) === JSON.stringify(diagram.fragments ?? [])) return
  saveSequence(diagramId, { bars, messages, ...(diagram.fragments ? { fragments } : {}) }, undefined, join ? `nudge:${diagramId}` : undefined)
}

// Adds a fragment to a sequence diagram: of the usual size around a place, or around a box. Returns its id, or nothing on a diagram of
// another kind. It is one undo step.
export function addFragment(diagramId: string, kind: FragmentKind, where: { x: number; y: number } | Box) {
  const diagram = model.diagrams[diagramId]
  if (diagram?.type !== 'sequence') return ''
  const id = uid()
  const fragment = 'left' in where ? tidyFragment({ ...newFragment(kind, { x: 0, y: 0 }, id), ...where, elseAt: undefined }) : newFragment(kind, where, id)
  saveSequence(diagramId, { fragments: [...(diagram.fragments ?? []), fragment] })
  return id
}

// Changes a fragment: where it is and how big, or its text. It is put right afterwards, so it is never too small and the dividing line of an
// alt is never outside it. Typing in a field is one undo step. The messages and bars under it are not touched.
export function updateFragment(diagramId: string, fragmentId: string, patch: Partial<Pick<Fragment, 'left' | 'right' | 'top' | 'bottom' | 'condition' | 'elseAt' | 'elseCondition'>>, coalesce = false) {
  const fragments = model.diagrams[diagramId]?.fragments ?? []
  const before = fragments.find((f) => f.id === fragmentId)
  if (!before) return
  const next = tidyFragment({ ...before, ...patch })
  if (JSON.stringify(next) === JSON.stringify(before)) return
  saveSequence(diagramId, { fragments: fragments.map((f) => (f.id === fragmentId ? next : f)) }, undefined, coalesce ? `fragment:${fragmentId}` : undefined)
}

const saveMessages = (diagramId: string, messages: Message[], extra?: { ops: Op[]; back: Op[] }) => saveSequence(diagramId, { messages }, extra)

// How long a bar is when it is added without a length.
const BAR_LENGTH = 40

// Whether a lifeline has a bar at a height.
export const busyAt = (bars: Bar[] | undefined, lifeline: string, y: number) => !!bars?.some((b) => b.lifeline === lifeline && b.top <= y && y <= b.bottom)

// Adds a bar to a lifeline. Returns its id.
export function addBar(diagramId: string, lifeline: string, top: number, bottom = top + BAR_LENGTH, width?: number) {
  const bar: Bar = { id: uid(), lifeline, top: onGrid(top), bottom: onGrid(bottom), ...(width === undefined ? {} : { width: onGrid(width) }) }
  saveSequence(diagramId, { bars: [...(model.diagrams[diagramId].bars ?? []), bar] })
  return bar.id
}

// Moves a bar to another height, or another lifeline, or makes it longer or shorter.
export function updateBar(diagramId: string, barId: string, patch: Partial<Pick<Bar, 'lifeline' | 'x' | 'width' | 'top' | 'bottom'>>) {
  const bars = model.diagrams[diagramId].bars ?? []
  const bar = bars.find((b) => b.id === barId)
  if (!bar || (Object.keys(patch) as (keyof typeof patch)[]).every((k) => patch[k] === bar[k])) return
  const place = { ...patch, ...(patch.x === undefined ? {} : { x: onGrid(patch.x) }), ...(patch.width === undefined ? {} : { width: onGrid(patch.width) }), ...(patch.top === undefined ? {} : { top: onGrid(patch.top) }), ...(patch.bottom === undefined ? {} : { bottom: onGrid(patch.bottom) }) }
  saveSequence(diagramId, { bars: bars.map((b) => (b.id === barId ? { ...b, ...place } : b)) })
}

export function deleteBar(diagramId: string, barId: string) {
  saveSequence(diagramId, { bars: (model.diagrams[diagramId].bars ?? []).filter((b) => b.id !== barId) })
}

// Where a lifeline is across, how wide its box is, and how far down the line goes from the top of the box.
export function resizeLifeline(diagramId: string, elementId: string, size: { x?: number; width?: number; height?: number }) {
  const node = model.diagrams[diagramId].nodes.find((n) => n.elementId === elementId)
  const next = node && { ...node, ...size }
  if (!node || !next || (next.x === node.x && next.width === node.width && next.height === node.height)) return
  run([nodeOp(diagramId, next)], [nodeOp(diagramId, node)])
}

// Adds a message, as the index-th one, or at the end. A call to a class is a call to one of its operations, which is made
// on that class when it is not there yet. Returns the id of the message.
export function addMessage(diagramId: string, message: { from: string; to: string; fromX?: number; toX?: number; kind?: Message['kind']; text: string; y?: number }, index?: number) {
  const messages = withHeights(model.diagrams[diagramId].messages ?? [])
  const kind = message.kind ?? 'call'
  const { operationId, ops, back } = kind !== 'return' ? operationFor(message.to, message.text) : { operationId: undefined, ops: [], back: [] }
  const added: Message = { id: uid(), from: message.from, to: message.to, ...(message.fromX === undefined ? {} : { fromX: onGrid(message.fromX) }), ...(message.toX === undefined ? {} : { toX: onGrid(message.toX) }), kind, text: message.text, ...(operationId ? { operationId } : {}), ...(message.y === undefined ? {} : { y: onGrid(message.y) }) }
  const at = index === undefined ? messages.length : Math.max(0, Math.min(index, messages.length))
  saveMessages(diagramId, [...messages.slice(0, at), added, ...messages.slice(at)], { ops, back })
  return added.id
}

// Changes what a message says. For a call to an operation that is the operation, so every call to it follows, unless the new text is the
// definition of another operation, which the call then joins.
export function updateMessage(diagramId: string, messageId: string, text: string) {
  const messages = model.diagrams[diagramId].messages ?? []
  const message = messages.find((m) => m.id === messageId)
  if (!message) return
  const receiver = model.elements[message.to]
  let extra: { ops: Op[]; back: Op[] } = { ops: [], back: [] }
  let operationId = message.operationId
  if (message.kind !== 'return' && receiver?.type === 'class') {
    const operation = receiver.properties.operations.find((o) => o.id === operationId)
    if (operation) {
      const typed = typedOperation(text)
      const match = typed.name ? matchOperation(typed, receiver.properties.operations.filter((o) => o.id !== operation.id)) : { kind: 'none' as const }
      if (match.kind !== 'none') operationId = match.kind === 'one' ? match.id : undefined
      else {
        const next = parseOperation(text, operation)
        const changed = { ...operation, name: next.name, ...(typed.nameOnly ? {} : { params: next.params, type: next.type }), visibility: next.visibility }
        const operations = receiver.properties.operations.map((o) => (o.id === operation.id ? changed : o))
        extra = { ops: [{ t: 'element', element: { ...receiver, properties: { ...receiver.properties, operations } } }], back: [{ t: 'element', element: receiver }] }
        const shared = Object.values(model.diagrams).some((d) => (d.messages ?? []).some((m) => m.operationId === operation.id && m.id !== messageId))
        if (shared && formatOperation(changed) !== formatOperation(operation)) showToast('Updated the operation and all messages that call it.')
      }
    } else {
      const found = operationFor(message.to, text)
      operationId = found.operationId
      extra = { ops: found.ops, back: found.back }
    }
  }
  saveMessages(diagramId, messages.map((m) => {
    if (m.id !== messageId) return m
    const { operationId: _old, ...rest } = m
    return { ...rest, text, ...(operationId ? { operationId } : {}) }
  }), extra)
}

// Joins a call to one of the operations of the class it calls. It is how a call whose name several operations have is joined to one.
export function setMessageOperation(diagramId: string, messageId: string, operationId: string) {
  const messages = model.diagrams[diagramId].messages ?? []
  const message = messages.find((m) => m.id === messageId)
  const receiver = message && model.elements[message.to]
  if (!message || message.kind === 'return' || message.operationId === operationId || receiver?.type !== 'class') return
  if (!receiver.properties.operations.some((o) => o.id === operationId)) return
  saveMessages(diagramId, messages.map((m) => (m.id === messageId ? { ...m, operationId } : m)))
}

// Moves a message up or down. The order of the messages, and the bars on the lifelines, follow.
export function moveMessage(diagramId: string, messageId: string, height: number) {
  const y = onGrid(height)
  const messages = model.diagrams[diagramId].messages ?? []
  if (!messages.some((m) => m.id === messageId && m.y !== y)) return
  saveMessages(diagramId, messages.map((m) => (m.id === messageId ? { ...m, y } : m)))
}

// Makes a message a call, an asynchronous message or a return. A call to a class, of either kind, is a call to one of its operations, and a
// return is only text.
export function setMessageKind(diagramId: string, messageId: string, kind: Message['kind']) {
  const messages = model.diagrams[diagramId].messages ?? []
  const message = messages.find((m) => m.id === messageId)
  if (!message || message.kind === kind) return
  const { operationId: _operation, ...rest } = message
  const to = model.elements[message.to]
  const { operationId, ops, back } = kind !== 'return' ? operationFor(message.to, labelOf(message, to?.type === 'class' ? to.properties.operations : [])) : { operationId: undefined, ops: [], back: [] }
  saveMessages(diagramId, messages.map((m) => (m.id === messageId ? { ...rest, kind, ...(operationId ? { operationId } : {}) } : m)), { ops, back })
}

// Sets how wide the words of a message are, or lets them fit between the lifelines again when no width is given. It is one undo step.
export function setMessageLabelWidth(diagramId: string, messageId: string, labelWidth: number | undefined) {
  const messages = model.diagrams[diagramId].messages ?? []
  const message = messages.find((m) => m.id === messageId)
  if (!message || message.labelWidth === labelWidth) return
  const { labelWidth: _was, ...rest } = message
  saveMessages(diagramId, messages.map((m) => (m.id === messageId ? { ...rest, ...(labelWidth === undefined ? {} : { labelWidth }) } : m)))
}

// Joins one end of a message to another lifeline. The message keeps its place, its kind and the words it was showing. A call to a class is
// a call to one of its operations, so a call that reaches a new class is a call to the operation of that name there, which is made when
// it is not there yet. A call that reaches something that is not a class has no operation. The sending end, and a return, have none to
// change. An end that was joined to nothing is joined, and lets go of the place it had across. It is one undo step.
export function reconnectMessage(diagramId: string, messageId: string, end: 'from' | 'to', lifelineId: string) {
  const diagram = model.diagrams[diagramId]
  const placed = withHeights(diagram.messages ?? [])
  const message = placed.find((m) => m.id === messageId)
  if (!message || message[end] === lifelineId || !diagram.nodes.some((n) => n.elementId === lifelineId)) return
  const { fromX, toX, ...rest } = message
  const moved: Message = { ...rest, ...(end === 'to' ? { fromX } : { toX }), [end]: lifelineId }
  for (const key of ['fromX', 'toX'] as const) if (moved[key] === undefined) delete moved[key]
  let extra: { ops: Op[]; back: Op[] } = { ops: [], back: [] }
  if (end === 'to' && message.kind !== 'return') {
    const old = model.elements[message.to]
    const words = labelOf(message, old?.type === 'class' ? old.properties.operations : [])
    const { operationId, ...found } = operationFor(lifelineId, words)
    delete moved.operationId
    moved.text = words
    if (operationId) moved.operationId = operationId
    extra = found
  }
  saveMessages(diagramId, placed.map((m) => (m.id === messageId ? moved : m)), extra)
}

export function deleteMessage(diagramId: string, messageId: string) {
  const messages = model.diagrams[diagramId].messages ?? []
  saveMessages(diagramId, withHeights(messages).filter((m) => m.id !== messageId))
}


const omitNodes = ({ nodes: _nodes, ...diagram }: Diagram) => diagram

// Removes the element, its relationships and its place in every diagram.
export function deleteElement(elementId: string) {
  const relationships = Object.values(model.relationships).filter((r) => r.from === elementId || r.to === elementId)
  const lines = relationships.flatMap((r) => linesOf(r.id))
  const nodes = Object.values(model.diagrams).flatMap((d) => restoreNodes(d.id, d.nodes, d.nodes.filter((n) => n.elementId === elementId)))
  const tasks = Object.values(model.tasks).filter((t) => t.elementIds.includes(elementId))
  // The messages and bars of a sequence diagram that mention the element stay, joined to nothing, where the lifeline was.
  const changed = (d: Diagram) => {
    const next = forgetOperations(detach(d, elementId) ?? omitNodes(d), d.messages, elementId)
    return JSON.stringify(next) === JSON.stringify(omitNodes(d)) ? null : next
  }
  const sequences = Object.values(model.diagrams).filter((d) => changed(d))
  const without = (d: Diagram): Op => ({ t: 'diagram', diagram: changed(d)! })
  run(
    [{ t: 'elementDelete', id: elementId }, ...sequences.map(without)],
    [
      { t: 'element', element: model.elements[elementId] },
      ...sequences.map((d): Op => ({ t: 'diagram', diagram: omitNodes(d) })),
      ...relationships.map((relationship): Op => ({ t: 'relationship', relationship })),
      ...lines.map((line): Op => ({ t: 'line', line })),
      ...nodes,
      ...tasks.map((task): Op => ({ t: 'task', task })), // Restores the links the delete removed.
    ],
  )
}

export function addTask(status: Status) {
  const id = uid()
  const task: Task = { id, title: 'New task', description: '', status, position: nextPosition(), elementIds: [] }
  run([{ t: 'task', task }], [{ t: 'taskDelete', id }])
  return id
}

export function updateTask(id: string, patch: Partial<Task>, coalesce = false) {
  const before = model.tasks[id]
  run([{ t: 'task', task: { ...before, ...patch } }], [{ t: 'task', task: before }], coalesce ? `task:${id}` : undefined)
}

// Moving puts the task before another task of the column, or at the end of it when there is none. A task dropped where it
// already is changes nothing.
export function moveTask(id: string, status: Status, beforeId: string | null = null) {
  const task = model.tasks[id]
  if (!task) return
  const column = Object.values(model.tasks).filter((t) => t.status === status && t.id !== id).sort((a, b) => a.position - b.position)
  const found = beforeId ? column.findIndex((t) => t.id === beforeId) : -1
  const at = found < 0 ? column.length : found
  const previous = column[at - 1]?.position
  const next = column[at]?.position
  if (task.status === status && (previous === undefined || previous < task.position) && (next === undefined || task.position < next)) return
  const position = previous === undefined ? (next === undefined ? nextPosition() : next - 1) : next === undefined ? previous + 1 : (previous + next) / 2
  updateTask(id, { status, position })
}

export function deleteTask(id: string) {
  run([{ t: 'taskDelete', id }], [{ t: 'task', task: model.tasks[id] }])
}

const nextPosition = () => Math.max(0, ...Object.values(model.tasks).map((t) => t.position)) + 1

export function deleteRelationship(id: string) {
  run([{ t: 'relationshipDelete', id }], [{ t: 'relationship', relationship: model.relationships[id] }, ...linesOf(id).map((line): Op => ({ t: 'line', line }))])
}

// How a diagram draws a relationship. Typing a width counts as one step. Another diagram that shows the same relationship
// is not changed.
export function updateLine(diagramId: string, relationshipId: string, patch: LineLook) {
  if (!model.relationships[relationshipId]) return
  const { op, back } = lineChange(diagramId, relationshipId, patch)
  if (JSON.stringify(op) === JSON.stringify(back)) return
  run([op], [back], `line:${lineKey(diagramId, relationshipId)}`)
}

// Puts the route of a line back: its bends, its bend place, and the ends it was given, so the line is routed by itself again. How it looks and
// where its name is are kept.
export function resetRoute(diagramId: string, relationshipId: string) {
  updateLine(diagramId, relationshipId, { bends: undefined, elbowAt: undefined, elbowOut: undefined, fromAnchor: undefined, toAnchor: undefined, drawnFrom: undefined, drawnTo: undefined })
}

// Changing the kind of a line gives it the look of that kind, so the changes made to the old look are dropped in every diagram.
// A kind the two elements cannot have is ignored.
export function setRelationshipType(id: string, type: RelationshipType) {
  const before = model.relationships[id]
  if (!before || before.type === type) return
  if (!allowedRelationshipTypes(model.elements[before.from].type, model.elements[before.to].type, before.from === before.to).includes(type)) return
  const changes = linesOf(id).map((l) => lineChange(l.diagramId, id, { dashed: undefined, startEnd: undefined, endEnd: undefined }))
  run([{ t: 'relationship', relationship: { ...before, type } }, ...changes.map((c) => c.op)], [{ t: 'relationship', relationship: before }, ...changes.map((c) => c.back)])
}

// The text on a relationship: a label in the middle, and a role and a multiplicity at each end. A field that is made empty is left off.
// Typing in a field is one undo step.
export type RelationshipText = Partial<Pick<Relationship, 'label' | 'fromRole' | 'toRole' | 'fromMultiplicity' | 'toMultiplicity'>>
export function updateRelationship(id: string, patch: RelationshipText) {
  const before = model.relationships[id]
  if (!before) return
  const next = { ...before, ...patch }
  for (const key of Object.keys(patch) as (keyof RelationshipText)[]) if (!next[key]) delete next[key]
  if (JSON.stringify(next) === JSON.stringify(before)) return
  run([{ t: 'relationship', relationship: next }], [{ t: 'relationship', relationship: before }], `relationship:${id}`)
}

// Whether the two ends of a relationship can be swapped: the rules have to allow a line the other way round.
export const canReverse = (id: string) => {
  const r = model.relationships[id]
  // A line from an element to itself has no other direction.
  return !!r && r.from !== r.to && allowedRelationshipTypes(model.elements[r.to].type, model.elements[r.from].type).length > 0
}

// Swaps the two ends, with the roles and multiplicities at them. Each diagram keeps the line where it was drawn, so the line
// does not move, only the direction it has. The kind is kept when it is allowed the other way, and is one the rules give otherwise.
export function reverseRelationship(id: string) {
  const before = model.relationships[id]
  if (!before || !canReverse(id)) return
  const kinds = allowedRelationshipTypes(model.elements[before.to].type, model.elements[before.from].type)
  const { fromRole, toRole, fromMultiplicity, toMultiplicity, ...rest } = before
  const next: Relationship = {
    ...rest,
    type: kinds.includes(before.type) ? before.type : kinds[0],
    from: before.to,
    to: before.from,
    ...(toRole && { fromRole: toRole }),
    ...(fromRole && { toRole: fromRole }),
    ...(toMultiplicity && { fromMultiplicity: toMultiplicity }),
    ...(fromMultiplicity && { toMultiplicity: fromMultiplicity }),
  }
  const changes = linesOf(id).map((l) =>
    lineChange(l.diagramId, id, { ...(l.bends && { bends: [...l.bends].reverse() }), fromAnchor: l.toAnchor, toAnchor: l.fromAnchor, drawnFrom: l.drawnTo, drawnTo: l.drawnFrom, ...(l.elbowAt !== undefined && { elbowAt: 1 - l.elbowAt }), ...(l.labelAt !== undefined && { labelAt: 1 - l.labelAt }) }),
  )
  run([{ t: 'relationship', relationship: next }, ...changes.map((c) => c.op)], [{ t: 'relationship', relationship: before }, ...changes.map((c) => c.back)])
}

// Whether an end of a line can be moved to an element: not onto the element at its other end, and only where the rules
// allow a line between the two.
export const canReconnect = (id: string, end: 'from' | 'to', elementId: string) => reconnectRefusal(id, end, elementId) === null

// Why an end of a line cannot be moved to an element, in a few words, or null when it can. A line that is not there or an element
// that is not there is refused with no reason to give.
export function reconnectRefusal(id: string, end: 'from' | 'to', elementId: string): string | null {
  const line = model.relationships[id]
  if (!line || !model.elements[elementId]) return ''
  const from = end === 'from' ? elementId : line.from
  const to = end === 'to' ? elementId : line.to
  const why = refusal(model.elements[from].type, model.elements[to].type, from === to)
  if (why || from !== to) return why
  // A class can join itself in only some ways. A line of another kind is left as it is, and not made into one that is allowed.
  return allowedRelationshipTypes('class', 'class', true).includes(line.type) ? null : `A ${line.type.replace('_', ' ')} cannot join a class to itself`
}

// One end of a line is moved to another class, or to another cross of the same one. It is the same relationship in every diagram,
// so the end moves everywhere, and every diagram lets go of the crosses that end had. The diagram it was done in takes the ones it
// is given, if any. The other end is left as it was, and so are the kind and the look. A line from a class to itself, or between
// two elements the rules do not allow, is ignored.
export function reconnectRelationship(diagramId: string, id: string, end: 'from' | 'to', elementId: string, ends: Pick<LineLook, 'fromAnchor' | 'toAnchor' | 'drawnFrom' | 'drawnTo'>) {
  const before = model.relationships[id]
  if (!before || !canReconnect(id, end, elementId)) return
  const from = end === 'from' ? elementId : before.from
  const to = end === 'to' ? elementId : before.to
  const kinds = allowedRelationshipTypes(model.elements[from].type, model.elements[to].type, from === to)
  const type = kinds.includes(before.type) ? before.type : kinds[0]
  const letGo: LineLook = end === 'from' ? { fromAnchor: undefined, drawnFrom: undefined } : { toAnchor: undefined, drawnTo: undefined }
  // The two ends of a line from a class to itself are never on the same cross, or it would be a flat line.
  if (from === to) {
    const look = { ...model.lines[lineKey(diagramId, id)], ...letGo, ...ends }
    if (sameCross(look.fromAnchor ?? look.drawnFrom ?? LOOP_FROM, look.toAnchor ?? look.drawnTo ?? LOOP_TO)) return
  }
  const relationship: Relationship = { ...before, type, from, to }
  const mine = lineChange(diagramId, id, { ...letGo, ...ends })
  const others = linesOf(id).filter((l) => l.diagramId !== diagramId).map((l) => lineChange(l.diagramId, id, letGo))
  const ops = [{ t: 'relationship', relationship } as Op, mine.op, ...others.map((c) => c.op)]
  const back = [{ t: 'relationship', relationship: before } as Op, mine.back, ...others.map((c) => c.back)]
  if (JSON.stringify(ops) === JSON.stringify(back)) return
  run(ops, back)
}

// The rules pick the type; a connection they do not allow is ignored. The crosses it was drawn between are kept for the diagram
// it was drawn in. Returns the id of the new relationship.
// A new line, drawn on a diagram, or on none (diagramId is null). Its kind is the first that is allowed unless one is given, and a kind that is not
// allowed makes no line. The text on it can be given too. Returns its id, or nothing when it was not made.
export function addRelationship(diagramId: string | null, from: string, to: string, anchors: Pick<LineLook, 'fromAnchor' | 'toAnchor' | 'drawnFrom' | 'drawnTo'> = {}, spec: { type?: RelationshipType } & RelationshipText = {}) {
  const allowed = allowedRelationshipTypes(model.elements[from].type, model.elements[to].type, from === to)
  const type = spec.type ?? allowed[0]
  if (!type || !allowed.includes(type)) return ''
  const { type: _type, ...text } = spec
  const relationship: Relationship = { id: uid(), type, from, to, ...Object.fromEntries(Object.entries(text).filter(([, v]) => v)) }
  // A plain association between an actor and a use case has no arrowhead, in every diagram that shows both.
  const plain = type === 'association' && [from, to].some((id) => (USE_CASE_TYPES as readonly string[]).includes(model.elements[id].type))
  const looks: Record<string, LineLook> = {}
  if (plain) for (const d of showing(from, to)) looks[d] = { endEnd: 'none' }
  // The second end of a line from a class to itself goes on another cross when it was given the cross of the first, or the usual one is.
  if (from === to) {
    const first = anchors.fromAnchor ?? anchors.drawnFrom ?? LOOP_FROM
    const second = anchors.toAnchor ?? anchors.drawnTo ?? LOOP_TO
    if (sameCross(first, second)) anchors = { ...anchors, ...(anchors.toAnchor ? { toAnchor: apartFrom(first, second) } : { drawnTo: apartFrom(first, second) }) }
  }
  if (diagramId) looks[diagramId] = { ...looks[diagramId], ...anchors }
  const lines = Object.entries(looks).flatMap(([d, look]) => {
    const line = tidyLine({ ...look, diagramId: d, relationshipId: relationship.id })
    return line ? [{ t: 'line', line } as Op] : []
  })
  run([{ t: 'relationship', relationship }, ...lines], [{ t: 'relationshipDelete', id: relationship.id }])
  return relationship.id
}
