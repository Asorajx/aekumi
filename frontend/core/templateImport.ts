import { estimateBox, planArrange } from '../../shared/arrange'
import { checkModel } from '../../shared/modelIntegrity'
import { USE_CASE_TYPES } from '../../shared/schema'
import type { Problem, Template, TemplateElement } from '../../shared/template'
import { identityOf, referencesOf } from '../../shared/templateCheck'
import { reviewTemplate } from '../../shared/templateReview'
import { planWireframes } from '../../shared/templateWire'
import type { PlannedPart } from '../../shared/templateWire'
import type { Element, WireProps } from '../../shared/schema'
import type { Additions, ReviewState, Update } from '../../shared/templateReview'
import {
  addDiagram, addMessage, addNote, addParts, changePart, addRelationship, arrangeNodes, batch, createElement, getModel, newId, placeElement, renameDiagram, setMessageKind, setNoteStyle, setNoteText,
  updateElement, updateMessage, updateRelationship,
} from './model'
import type { Model } from './reducer'
import { arrangeDirection } from './viewSettings'


/* =========================
   Applying a template
   ========================= */

// A template is applied with the actions that edit a project by hand, all in one group, so it is one step to undo and one write. The changes to
// what is there that were accepted come first, then everything that is new if that was accepted. Before it is kept, the whole project is checked.

export const sourceOf = (m: Model): ReviewState => ({
  elements: Object.values(m.elements),
  relationships: Object.values(m.relationships),
  diagrams: Object.values(m.diagrams),
  tasks: Object.values(m.tasks),
})

class Failure extends Error {
  problems: Problem[]
  constructor(problems: Problem[]) {
    super(problems[0]?.message)
    this.problems = problems
  }
}

const GAP = 60 // How far below what is on a diagram new boxes go.


/* =========================
   Changes to what is there
   ========================= */

function changeElement(u: Extract<Update, { kind: 'element' }>) {
  const old = getModel().elements[u.id]
  const { patch } = u
  let properties = old.properties
  if (old.type === 'class') {
    const attributes = [...old.properties.attributes]
    const operations = [...old.properties.operations]
    for (const m of patch.members) {
      const list = m.list === 'attributes' ? attributes : operations
      const at = m.id === undefined ? -1 : list.findIndex((x) => x.id === m.id)
      const values = Object.fromEntries(Object.entries(m.values).filter(([, v]) => v !== undefined))
      if (at === -1) list.push({ id: newId(), ...values } as never)
      else list[at] = { ...list[at], ...values } as never
    }
    const { stereotype: _stereotype, ...rest } = old.properties
    const stereotype = patch.stereotype === undefined ? old.properties.stereotype : patch.stereotype || undefined
    properties = { ...rest, attributes, operations, ...(stereotype ? { stereotype } : {}), ...(patch.hideAttributes === undefined ? {} : { hideAttributes: patch.hideAttributes }), ...(patch.hideOperations === undefined ? {} : { hideOperations: patch.hideOperations }) }
  } else if (patch.technology !== undefined && 'technology' in old.properties) {
    properties = { technology: patch.technology }
  }
  updateElement(u.id, { ...(patch.name === undefined ? {} : { name: patch.name }), ...(patch.description === undefined ? {} : { description: patch.description }), properties })
}

// What an application of a template works out first, so an update can point at something that is added later: the ids the new elements and parts will
// have, and the parts of the wireframes with their places.
type Context = {
  elementIds: Map<number, string>
  partIds: Map<number, string>
  parts: PlannedPart[]
  listed: Set<string>
  resolveProps: (props: WireProps) => WireProps
}

function contextOf(template: Template): Context {
  const state = sourceOf(getModel())
  const resolve = referencesOf(template, state)
  const parts = planWireframes(template.diagrams, state, (r) => identityOf(resolve(r)) ?? r)
  const elementIds = new Map<number, string>()
  template.elements.forEach((e, i) => e.id === undefined && elementIds.set(i, newId()))
  const partIds = new Map(parts.map((p) => [p.index, p.id ?? newId()]))
  const byKey = new Map(parts.flatMap((p) => (p.row.part.key === undefined ? [] : [[p.row.part.key, p.index] as const])))
  // A reference is an element of the template, or one that is there. A target is a part of the template, or one that is there.
  const resolveProps = (props: WireProps): WireProps => {
    const next = { ...props }
    if (props.ref) {
      const r = resolve(props.ref)
      next.ref = r.kind === 'existing' ? r.element.id : r.kind === 'template' ? r.element.id ?? elementIds.get(r.index)! : props.ref
    }
    if (props.events) next.events = props.events.map((e) => (e.target === undefined ? e : { ...e, target: partIds.get(byKey.get(e.target) ?? -1) ?? e.target }))
    return next
  }
  return { elementIds, partIds, parts, listed: new Set(parts.flatMap((p) => (p.id ? [p.id] : []))), resolveProps }
}

function change(u: Update, ctx: Context) {
  if (u.kind === 'element') changeElement(u)
  else if (u.kind === 'relationship') updateRelationship(u.id, u.patch)
  else if (u.kind === 'diagram') renameDiagram(u.id, u.patch.name)
  else if (u.kind === 'part') changePart(u.diagramId, u.id, { ...u.patch, ...(u.patch.props ? { props: ctx.resolveProps(u.patch.props) } : {}) }, ctx.listed)
  else if (u.kind === 'note') {
    if (u.patch.style !== undefined) setNoteStyle(u.id, u.patch.style)
    if (u.patch.text !== undefined) setNoteText(u.id, u.patch.text)
  } else {
    if (u.patch.messageKind !== undefined) setMessageKind(u.diagramId, u.id, u.patch.messageKind)
    if (u.patch.text !== undefined) updateMessage(u.diagramId, u.id, u.patch.text)
  }
}


/* =========================
   What is new
   ========================= */

// An element as the model has it, from one in a template. Members get ids of their own.
function elementOf(id: string, e: TemplateElement): Element {
  const head = { id, name: e.name, description: e.description ?? '', parentId: null }
  if (e.type === 'class') {
    const p = e.properties
    const members = <T extends { id?: string }>(list: T[]) => list.map((m) => ({ ...m, id: newId() }))
    return { ...head, type: 'class', properties: { attributes: members(p.attributes), operations: members(p.operations), ...(p.stereotype ? { stereotype: p.stereotype } : {}), ...(p.hideAttributes ? { hideAttributes: true } : {}), ...(p.hideOperations ? { hideOperations: true } : {}) } }
  }
  if ((USE_CASE_TYPES as readonly string[]).includes(e.type)) return { ...head, type: e.type, properties: {} } as Element
  return { ...head, type: e.type, properties: { technology: 'technology' in e.properties ? (e.properties.technology ?? '') : '' } } as Element
}

type Batch = { diagramId: string; ids: string[]; origin: { x: number; y: number } }

function addNew(template: Template, ctx: Context) {
  const resolve = referencesOf(template, sourceOf(getModel()))
  const created = ctx.elementIds
  template.elements.forEach((e, i) => {
    if (e.id === undefined) createElement(elementOf(created.get(i)!, e))
  })
  const idOf = (reference: string): string => {
    const r = resolve(reference)
    if (r.kind === 'existing') return r.element.id
    if (r.kind === 'template') return r.element.id ?? created.get(r.index)!
    throw new Failure([{ path: '', message: `"${reference}" is not an element.` }])
  }

  const toArrange: Batch[] = []
  template.diagrams.forEach((d, di) => {
    const old = d.id === undefined ? undefined : getModel().diagrams[d.id]
    const diagramId = old?.id ?? addDiagram(d.type)
    if (!old) renameDiagram(diagramId, d.name)
    const diagram = () => getModel().diagrams[diagramId]
    const there = new Set(diagram().nodes.map((n) => n.elementId))

    // The parts that are new go where the layout put them, each inside the part it is inside in the template.
    if (d.type === 'wireframe') {
      addParts(diagramId, ctx.parts.filter((p) => p.diagram === di && !p.id).map((p) => ({
        element: { id: ctx.partIds.get(p.index)!, type: 'wire', name: '', description: '', parentId: p.row.parent === -1 ? null : ctx.partIds.get(p.row.parent)!, properties: ctx.resolveProps(p.props) } as Element,
        rect: p.rect,
      })))
      // New notes go in a column to the right of everything on the wireframe.
      const left = Math.max(0, ...diagram().nodes.map((n) => n.x + (n.width ?? 0))) + 80
      let top = 0
      for (const n of d.notes) {
        if (n.id !== undefined) continue
        const id = addNote(diagramId, { x: left, y: top }, n.style)
        setNoteText(id, n.text)
        top += 140
      }
      return
    }

    if (d.type === 'sequence') {
      // New lifelines go across the right of the ones that are there, 200 apart, as they do when they are made by hand.
      let x = old ? Math.max(-160, ...diagram().nodes.map((n) => n.x)) + 200 : 40
      for (const reference of d.lifelines) {
        const id = idOf(reference)
        if (there.has(id)) continue
        placeElement(diagramId, id, { x, y: 20 })
        there.add(id)
        x += 200
      }
      for (const m of d.messages) if (m.id === undefined) addMessage(diagramId, { from: idOf(m.from), to: idOf(m.to), kind: m.kind, text: m.text })
      return
    }

    // Boxes that are new to a diagram go in a block below what is on it, so nothing that is there is moved or covered.
    const model = getModel()
    const below = old && diagram().nodes.length > 0
      ? { x: Math.min(...diagram().nodes.map((n) => n.x)), y: Math.max(...diagram().nodes.map((n) => n.y + (n.height ?? estimateBox(model.elements[n.elementId]).height))) + GAP }
      : { x: 60, y: 60 }
    const ids: string[] = []
    for (const reference of d.elements) {
      const id = idOf(reference)
      if (there.has(id)) continue
      placeElement(diagramId, id)
      there.add(id)
      ids.push(id)
    }
    for (const n of d.notes) {
      if (n.id !== undefined) continue
      const id = addNote(diagramId, undefined, n.style)
      setNoteText(id, n.text)
      ids.push(id)
    }
    if (ids.length > 0) toArrange.push({ diagramId, ids, origin: below })
  })

  for (const r of template.relationships) {
    if (r.id !== undefined) continue
    const { type, label, fromRole, toRole, fromMultiplicity, toMultiplicity } = r
    if (!addRelationship(null, idOf(r.from), idOf(r.to), {}, { type, label, fromRole, toRole, fromMultiplicity, toMultiplicity })) {
      throw new Failure([{ path: '', message: `The ${type} line from ${r.from} to ${r.to} could not be made.` }])
    }
  }

  // The new boxes are put in order, with the sizes they are likely to have. A layout that fails leaves them where they were put.
  for (const { diagramId, ids, origin } of toArrange) {
    const model = getModel()
    const d = model.diagrams[diagramId]
    const boxes = ids.map((id) => ({ id, type: model.elements[id].type, x: origin.x, y: origin.y, ...estimateBox(model.elements[id]) }))
    // A boundary of a new use case diagram is made to hold the use cases, which is how a boundary knows what is in it.
    if (d.type === 'usecase') {
      const frame = boxes.find((b) => b.type === 'system_boundary')
      if (frame) for (const b of boxes) if (b.type === 'use_case') [b.x, b.y] = [frame.x + 40, frame.y + 80]
    }
    const links = Object.values(model.relationships)
    const plan = boxes.length === 1 ? [{ id: boxes[0].id, x: origin.x, y: origin.y }] : planArrange(d.type, boxes, links, arrangeDirection(d.type))
    if (!plan) continue
    arrangeNodes(diagramId, plan.map((p) => (model.elements[p.id].type === 'system_boundary' && p.width === undefined ? { ...p, ...estimateBox(model.elements[p.id]) } : p)), {})
  }
}


/* =========================
   Apply
   ========================= */

export type Applied = { ok: true; updated: number; added: Additions } | { ok: false; problems: Problem[] }

// Applies a template to the open project: the changes to what is there that are accepted (by their keys), and what is new if that is accepted. It is
// worked out again here from the template and the project as it is, and checked as a whole before it is kept. If anything is wrong, nothing at all is
// changed and the problems are given.
export function applyTemplate(template: Template, accepted: ReadonlySet<string>, withNew: boolean): Applied {
  const review = reviewTemplate(template, sourceOf(getModel()))
  if (review.problems.length > 0) return { ok: false, problems: review.problems }
  const updates = review.updates.filter((u) => accepted.has(u.key))
  try {
    batch(() => {
      const ctx = contextOf(template)
      for (const u of updates) change(u, ctx)
      if (withNew) addNew(template, ctx)
      const m = getModel()
      const problems = checkModel(m)
      if (problems.length > 0) throw new Failure(problems)
    })
  } catch (error) {
    if (error instanceof Failure) return { ok: false, problems: error.problems }
    return { ok: false, problems: [{ path: '', message: `The template could not be applied (${(error as Error).message}). Nothing was changed.` }] }
  }
  return { ok: true, updated: updates.length, added: withNew ? review.additions : { lines: [], elements: 0, relationships: 0, diagrams: 0, notes: 0, messages: 0, placements: 0, parts: 0 } }
}
