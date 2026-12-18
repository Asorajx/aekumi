import { allowedRelationshipTypes, canPlaceInDiagram, refusal } from './relationshipRules'
import { isOwned } from './schema'
import type { Element } from './schema'
import type { Problem, Template, TemplateElement, TemplateSource } from './template'
import { flattenWireframes, WIRE_LIMITS } from './templateWire'
import { hasField, TARGET_ACTIONS, WIRE } from './wireKinds'
import type { WireField } from './wireKinds'


/* =========================
   Checking a template against a project
   ========================= */

// What a reference in a template is: the element in the template with that key, or the element in the project with that id. A reference that is
// both, for different elements, is not guessed at.
export type Reference =
  | { kind: 'template'; index: number; element: TemplateElement }
  | { kind: 'existing'; element: Element }
  | { kind: 'ambiguous' }
  | { kind: 'unknown' }

export function referencesOf(template: Template, state: TemplateSource): (reference: string) => Reference {
  const byKey = new Map<string, number>()
  template.elements.forEach((e, i) => {
    if (e.key !== undefined && !byKey.has(e.key)) byKey.set(e.key, i)
  })
  const existing = new Map(state.elements.filter((e) => !isOwned(e)).map((e) => [e.id, e]))
  return (reference) => {
    const index = byKey.get(reference)
    const found = existing.get(reference)
    if (index !== undefined && found && template.elements[index].id !== reference) return { kind: 'ambiguous' }
    if (index !== undefined) return { kind: 'template', index, element: template.elements[index] }
    return found ? { kind: 'existing', element: found } : { kind: 'unknown' }
  }
}

// Which element a reference is, so two references to it can be told to be the same: its id, or for a new element its place in the template.
export const identityOf = (r: Reference): string | null => (r.kind === 'existing' ? r.element.id : r.kind === 'template' ? (r.element.id ?? `new:${r.index}`) : null)
export const typeOf = (r: Reference) => (r.kind === 'existing' || r.kind === 'template' ? r.element.type : null)

const same = (a: string) => a.trim().toLowerCase()
const where = (r: Reference, reference: string) =>
  r.kind === 'ambiguous' ? `"${reference}" is the key of an element in the template and also the id of another element in the project, so it is not clear which is meant.` : `"${reference}" is not the key of an element in the template or the id of an element in the project.`

// Everything that is wrong with a template for this project, and what may be a mistake but is allowed. A problem stops the template being used.
// Each has the place it is in the template.
export function checkTemplate(template: Template, state: TemplateSource): { problems: Problem[]; warnings: Problem[] } {
  const problems: Problem[] = []
  const warnings: Problem[] = []
  const problem = (path: string, message: string) => problems.push({ path, message })
  const resolve = referencesOf(template, state)
  const elementsById = new Map(state.elements.map((e) => [e.id, e]))
  const relationshipsById = new Map(state.relationships.map((r) => [r.id, r]))
  const diagramsById = new Map(state.diagrams.map((d) => [d.id, d]))
  const taken = new Set<string>() // Ids that are on something in the template already.
  const useId = (path: string, id: string, what: string) => {
    if (taken.has(id)) problem(path, `The id ${id} is on more than one ${what}.`)
    taken.add(id)
  }
  const gone = (path: string, name: string, id: string, what: string) =>
    problem(path, `${name} has the id ${id}, which is not a ${what} in this project. Remove the id to add it as a new one.`)

  // Elements
  const keys = new Map<string, number>()
  template.elements.forEach((e, i) => {
    const at = `elements[${i}]`
    if (e.key !== undefined) {
      const first = keys.get(e.key)
      if (first !== undefined) problem(`${at}.key`, `The key "${e.key}" is also on elements[${first}].`)
      else keys.set(e.key, i)
      const other = elementsById.get(e.key)
      if (other && other.id !== e.id) problem(`${at}.key`, `The key "${e.key}" is the id of another element in this project, so a reference to it would be unclear. Use another key.`)
    }
    let known: Element | undefined
    if (e.id !== undefined) {
      useId(`${at}.id`, e.id, 'element')
      known = elementsById.get(e.id)
      if (!known || isOwned(known)) gone(`${at}.id`, e.name, e.id, known ? 'element (it is a note, which belongs to its diagram)' : 'element')
      else if (known.type !== e.type) problem(`${at}.id`, `${e.name} has the id of ${known.name}, which is a ${known.type.replace('_', ' ')}, not a ${e.type.replace('_', ' ')}. The kind of an element cannot be changed.`)
    }
    if (e.type === 'class') {
      for (const list of ['attributes', 'operations'] as const) {
        const there = new Set(known?.type === 'class' ? known.properties[list].map((m) => m.id) : [])
        const seen = new Set<string>()
        e.properties[list].forEach((m, j) => {
          if (m.id === undefined) return
          const path = `${at}.properties.${list}[${j}].id`
          if (e.id !== undefined && known?.type !== 'class') return // The element has already been reported.
          if (seen.has(m.id)) problem(path, `The id ${m.id} is on more than one member.`)
          seen.add(m.id)
          if (!there.has(m.id)) gone(path, `${m.name} in ${e.name}`, m.id, list === 'attributes' ? 'attribute of that class' : 'operation of that class')
        })
      }
    }
    if (e.id === undefined) {
      const twin = state.elements.find((x) => x.type === e.type && same(x.name) === same(e.name))
      if (twin) warnings.push({ path: at, message: `A ${e.type.replace('_', ' ')} named ${twin.name} is in the project already. This adds a second one. If it should change the one that is there, put its id (${twin.id}) back.` })
    }
  })

  // Relationships
  template.relationships.forEach((r, i) => {
    const at = `relationships[${i}]`
    const from = resolve(r.from)
    const to = resolve(r.to)
    for (const [end, ref, text] of [['from', from, r.from], ['to', to, r.to]] as const) if (ref.kind === 'unknown' || ref.kind === 'ambiguous') problem(`${at}.${end}`, where(ref, text))
    const old = r.id === undefined ? undefined : relationshipsById.get(r.id)
    if (r.id !== undefined) {
      useId(`${at}.id`, r.id, 'relationship')
      if (!old) gone(`${at}.id`, `The ${r.type} line`, r.id, 'relationship')
    }
    const fromType = typeOf(from)
    const toType = typeOf(to)
    if (!fromType || !toType) return
    if (old) {
      if (old.type !== r.type) problem(`${at}.type`, `The line is a ${old.type} and cannot be changed to ${r.type} by a template.`)
      if (identityOf(from) !== old.from) problem(`${at}.from`, 'The ends of a line that is there cannot be changed by a template. Remove its id to add a new line.')
      if (identityOf(to) !== old.to) problem(`${at}.to`, 'The ends of a line that is there cannot be changed by a template. Remove its id to add a new line.')
      return
    }
    if (r.id !== undefined) return
    const allowed = allowedRelationshipTypes(fromType, toType, identityOf(from) === identityOf(to))
    if (!allowed.includes(r.type)) {
      const reason = refusal(fromType, toType, identityOf(from) === identityOf(to))
      if (reason) problem(at, reason)
      else problem(`${at}.type`, `A ${fromType.replace('_', ' ')} cannot be linked to a ${toType.replace('_', ' ')} as ${r.type}. It can be: ${allowed.join(', ')}.`)
    } else if (state.relationships.some((x) => x.type === r.type && x.from === identityOf(from) && x.to === identityOf(to))) {
      warnings.push({ path: at, message: `There is already a ${r.type} line between these two. This adds a second one.` })
    }
  })

  // Diagrams
  template.diagrams.forEach((d, i) => {
    const at = `diagrams[${i}]`
    let old = undefined as (typeof state.diagrams)[number] | undefined
    if (d.id !== undefined) {
      useId(`${at}.id`, d.id, 'diagram')
      old = diagramsById.get(d.id)
      if (!old) gone(`${at}.id`, d.name, d.id, 'diagram')
      else if (old.type !== d.type) problem(`${at}.id`, `${d.name} has the id of ${old.name}, which is a ${old.type} diagram, not a ${d.type} diagram.`)
    }
    // The parts of a wireframe are checked below, with the parts of the others. Its notes are checked as the notes of any other diagram.
    const checkNotes = (notes: { id?: string }[]) => {
      const notesThere = new Set(old ? old.nodes.filter((n) => elementsById.get(n.elementId)?.type === 'note').map((n) => n.elementId) : [])
      notes.forEach((n, j) => {
        if (n.id === undefined) return
        const path = `${at}.notes[${j}].id`
        useId(path, n.id, 'note')
        if (!notesThere.has(n.id)) gone(path, 'The note', n.id, 'note on that diagram')
      })
    }
    if (d.type === 'wireframe') return checkNotes(d.notes)
    const list = d.type === 'sequence' ? d.lifelines : d.elements
    const listName = d.type === 'sequence' ? 'lifelines' : 'elements'
    const seen = new Set<string>()
    const lifelines = new Set<string>(d.type === 'sequence' && old?.type === 'sequence' ? old.nodes.map((n) => n.elementId) : [])
    list.forEach((reference, j) => {
      const r = resolve(reference)
      const path = `${at}.${listName}[${j}]`
      const type = typeOf(r)
      if (!type) return problem(path, where(r, reference))
      if (!canPlaceInDiagram(d.type, type)) return problem(path, `A ${type.replace('_', ' ')} cannot be on a ${d.type} diagram.`)
      const who = identityOf(r)!
      if (seen.has(who)) return problem(path, `"${reference}" is on this diagram more than once.`)
      seen.add(who)
      lifelines.add(who)
    })

    if (d.type !== 'sequence') {
      checkNotes(d.notes)
      return
    }

    // Messages: one that is there may change its text and its kind, and a new one has two ends that are lifelines of the diagram.
    const order = old?.type === 'sequence' ? (old.messages ?? []) : []
    let latest = -1
    d.messages.forEach((m, j) => {
      const path = `${at}.messages[${j}]`
      if (m.id !== undefined) {
        useId(`${path}.id`, m.id, 'message')
        const was = order.findIndex((x) => x.id === m.id)
        if (was === -1) return gone(`${path}.id`, `The message "${m.text}"`, m.id, 'message on that diagram')
        if (was < latest) problem(`${path}.id`, 'The messages that are there must stay in the order they are in. A template cannot move one.')
        latest = Math.max(latest, was)
        const wasMessage = order[was]
        for (const [end, text, id] of [['from', m.from, wasMessage.from], ['to', m.to, wasMessage.to]] as const) {
          const r = text === '' ? null : resolve(text)
          if (r && (r.kind === 'unknown' || r.kind === 'ambiguous')) problem(`${path}.${end}`, where(r, text))
          else if ((r ? identityOf(r) : '') !== id) problem(`${path}.${end}`, 'The ends of a message that is there cannot be changed by a template. Remove its id to add a new message.')
        }
        return
      }
      for (const [end, text] of [['from', m.from], ['to', m.to]] as const) {
        const r = text === '' ? ({ kind: 'unknown' } as const) : resolve(text)
        const who = identityOf(r)
        if (!who) problem(`${path}.${end}`, text === '' ? 'A new message needs a lifeline at each end.' : where(r, text))
        else if (!lifelines.has(who)) problem(`${path}.${end}`, `"${text}" is not a lifeline of this diagram. Put it in the lifelines.`)
      }
      if (m.kind !== 'return' && m.text.trim() === '') problem(`${path}.text`, 'A call needs its text, which is the operation that is called.')
    })
  })

  checkParts(template, state, resolve, problem, useId, gone)

  // A new element whose name is taken by another new one in the same template is not a problem, so there is nothing to say about it.
  return { problems, warnings }
}


/* =========================
   The parts of wireframes
   ========================= */

const PART_FIELDS: WireField[] = ['text', 'items', 'required', 'disabled', 'checked', 'validation', 'device', 'layout']
const TARGET_KIND: Record<string, string> = { navigate: 'screen', open: 'modal', close: 'modal' }

// What is wrong with the parts of the wireframes in a template. The keys of the parts are the same for the whole template, so the parts of all the
// wireframes are looked at together. An id is a part that is on this wireframe, inside the part it is inside in the template, of the same kind.
function checkParts(
  template: Template,
  state: TemplateSource,
  resolve: (reference: string) => Reference,
  problem: (path: string, message: string) => void,
  useId: (path: string, id: string, what: string) => void,
  gone: (path: string, name: string, id: string, what: string) => void,
) {
  const rows = flattenWireframes(template.diagrams)
  if (rows.length === 0) return
  if (rows.length > WIRE_LIMITS.parts) problem('diagrams', `The wireframes have ${rows.length} parts. At most ${WIRE_LIMITS.parts} are read.`)
  const wires = new Map(state.elements.flatMap((e) => (e.type === 'wire' ? [[e.id, e] as const] : [])))
  const onDiagram = new Map(state.diagrams.map((d) => [d.id, new Set(d.nodes.map((n) => n.elementId))]))

  const keys = new Map<string, number>()
  rows.forEach((r, i) => {
    const key = r.part.key
    if (key === undefined) return
    const first = keys.get(key)
    if (first !== undefined) problem(`${r.path}.key`, `The key "${key}" is also on ${rows[first].path}.`)
    else keys.set(key, i)
    const other = wires.get(key)
    if (other && other.id !== r.part.id) problem(`${r.path}.key`, `The key "${key}" is the id of another part in this project, so a reference to it would be unclear. Use another key.`)
  })
  const ids = new Map<string, number>()
  rows.forEach((r, i) => r.part.id !== undefined && ids.set(r.part.id, i))

  rows.forEach((r, i) => {
    const { part, path } = r
    if (r.depth > WIRE_LIMITS.depth) problem(path, `Parts are inside each other more than ${WIRE_LIMITS.depth} deep.`)
    const diagram = template.diagrams[r.diagram]
    const old = diagram.id === undefined ? undefined : state.diagrams.find((d) => d.id === diagram.id)
    const parent = r.parent === -1 ? undefined : rows[r.parent]
    const kind = WIRE[part.kind]

    // Where it may be
    if (parent && !WIRE[parent.part.kind].container) problem(path, `A ${part.kind} cannot be inside a ${parent.part.kind}, which holds no other parts.`)
    if (part.kind === 'screen' && parent) problem(path, 'A screen cannot be inside another part.')

    // The part that is there
    if (part.id !== undefined) {
      useId(`${path}.id`, part.id, 'part')
      const known = wires.get(part.id)
      if (!known || !old || !onDiagram.get(old.id)?.has(part.id)) gone(`${path}.id`, `The ${part.kind}`, part.id, 'part on that wireframe')
      else {
        if (known.properties.kind !== part.kind) problem(`${path}.kind`, `The part is a ${known.properties.kind} and cannot be changed to a ${part.kind} by a template.`)
        const parentId = parent ? parent.part.id : undefined
        if ((known.parentId ?? undefined) !== parentId) problem(path, 'A part that is there cannot be moved into or out of another part by a template. Move it on the wireframe, or add a new one.')
      }
    }

    // What it has
    for (const f of PART_FIELDS) if (part[f] !== undefined && !hasField(part.kind, f)) problem(`${path}.${f}`, `A ${part.kind} has no ${f}. A ${kind.label.toLowerCase()} has: ${kind.fields.join(', ') || 'nothing besides what every part has'}.`)

    // What it refers to
    if (part.ref) {
      const target = resolve(part.ref)
      if (target.kind === 'unknown' || target.kind === 'ambiguous') problem(`${path}.ref`, where(target, part.ref))
    }
    part.events?.forEach((event, j) => {
      const at = `${path}.events[${j}]`
      if (!TARGET_ACTIONS.includes(event.do)) {
        if (event.target !== undefined) problem(`${at}.target`, `"${event.do}" has no target.`)
        return
      }
      if (event.target === undefined) return problem(`${at}.target`, `"${event.do}" needs a target, which is the key or the id of a part.`)
      const inTemplate = keys.get(event.target)
      const there = wires.get(event.target)
      if (inTemplate !== undefined && there && rows[inTemplate].part.id !== event.target) return problem(`${at}.target`, `"${event.target}" is the key of a part in the template and also the id of another part in the project, so it is not clear which is meant.`)
      const type = inTemplate !== undefined ? rows[inTemplate].part.kind : there?.properties.kind
      if (type === undefined) return problem(`${at}.target`, `"${event.target}" is not the key of a part in the template or the id of a part in the project.`)
      if (inTemplate === i) return problem(`${at}.target`, 'A part cannot be the target of its own event.')
      const wanted = TARGET_KIND[event.do]
      if (wanted && type !== wanted) problem(`${at}.target`, `"${event.do}" needs a ${wanted}, and "${event.target}" is a ${type}.`)
    })
  })
}
