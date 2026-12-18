import { formatAttribute, formatOperation, labelOf } from './memberText'
import type { NoteStyle, Visibility, WireProps } from './schema'
import type { Problem, Template, TemplateSource } from './template'
import { checkTemplate, identityOf, referencesOf } from './templateCheck'
import { changedProps, changedRect, planWireframes } from './templateWire'
import type { Rect } from './templateWire'
import { WIRE } from './wireKinds'


/* =========================
   What a template would change
   ========================= */

// The changes a template would make to a project, worked out before anything is changed: what would be changed in what is there, which can be
// accepted one at a time, and what would be added, which is accepted or not as a whole. Nothing here changes anything.

export type ReviewState = TemplateSource & { tasks?: { elementIds: string[] }[] }

export type MemberValues = { name: string; type: string; params?: string; visibility?: Visibility }
export type ElementPatch = {
  name?: string
  description?: string
  stereotype?: string
  hideAttributes?: boolean
  hideOperations?: boolean
  technology?: string
  members: { list: 'attributes' | 'operations'; id?: string; values: MemberValues }[]
}
export type RelationshipPatch = Partial<Record<'label' | 'fromRole' | 'toRole' | 'fromMultiplicity' | 'toMultiplicity', string>>

type Common = { key: string; title: string; lines: string[]; impact: string[] }
export type Update =
  | (Common & { kind: 'element'; id: string; patch: ElementPatch })
  | (Common & { kind: 'relationship'; id: string; patch: RelationshipPatch })
  | (Common & { kind: 'diagram'; id: string; patch: { name: string } })
  | (Common & { kind: 'note'; id: string; patch: { text?: string; style?: NoteStyle } })
  | (Common & { kind: 'message'; id: string; diagramId: string; patch: { text?: string; messageKind?: 'call' | 'async' | 'return' } })
  | (Common & { kind: 'part'; id: string; diagramId: string; patch: { props?: WireProps; rect?: Rect } })

export type Additions = { lines: string[]; elements: number; relationships: number; diagrams: number; notes: number; messages: number; placements: number; parts: number }

export type Review = { problems: Problem[]; warnings: Problem[]; updates: Update[]; additions: Additions }

const noAdditions = (): Additions => ({ lines: [], elements: 0, relationships: 0, diagrams: 0, notes: 0, messages: 0, placements: 0, parts: 0 })
const kind = (type: string) => type.replace('_', ' ')
const plural = (n: number, noun: string) => (n === 1 ? `1 ${noun}` : `${n} ${noun}s`)
const quote = (text: string) => `"${text}"`
const change = (label: string, from: string, to: string) => `${label}: ${quote(from)} → ${quote(to)}`

export function reviewTemplate(template: Template, state: ReviewState): Review {
  const { problems, warnings } = checkTemplate(template, state)
  if (problems.length > 0) return { problems, warnings, updates: [], additions: noAdditions() }

  const resolve = referencesOf(template, state)
  const elements = new Map(state.elements.map((e) => [e.id, e]))
  const diagrams = new Map(state.diagrams.map((d) => [d.id, d]))
  const updates: Update[] = []
  const additions = noAdditions()
  const add = (line: string, count: keyof Omit<Additions, 'lines'>) => {
    additions.lines.push(line)
    additions[count] += 1
  }
  const nameOfRef = (reference: string) => {
    const r = resolve(reference)
    return r.kind === 'template' || r.kind === 'existing' ? r.element.name : reference
  }
  const on = (id: string) => state.diagrams.filter((d) => d.nodes.some((n) => n.elementId === id))
  const calling = (operationId: string) => state.diagrams.flatMap((d) => (d.messages ?? []).filter((m) => m.operationId === operationId))

  // Elements that are there
  for (const e of template.elements) {
    if (e.id === undefined) {
      add(`${kind(e.type)} ${e.name}`, 'elements')
      continue
    }
    const id = e.id
    const old = elements.get(id)!
    const lines: string[] = []
    const impact: string[] = []
    const patch: ElementPatch = { members: [] }
    if (e.name !== old.name) { lines.push(change('name', old.name, e.name)); patch.name = e.name }
    if (e.description !== undefined && e.description !== old.description) { lines.push(change('description', old.description, e.description)); patch.description = e.description }
    if (e.type === 'class' && old.type === 'class') {
      const p = e.properties
      if (p.stereotype !== undefined && p.stereotype !== (old.properties.stereotype ?? '')) { lines.push(change('stereotype', old.properties.stereotype ?? '', p.stereotype)); patch.stereotype = p.stereotype }
      if (p.hideAttributes !== undefined && p.hideAttributes !== !!old.properties.hideAttributes) { lines.push(`attributes: ${p.hideAttributes ? 'hidden' : 'shown'}`); patch.hideAttributes = p.hideAttributes }
      if (p.hideOperations !== undefined && p.hideOperations !== !!old.properties.hideOperations) { lines.push(`operations: ${p.hideOperations ? 'hidden' : 'shown'}`); patch.hideOperations = p.hideOperations }
      for (const list of ['attributes', 'operations'] as const) {
        const word = list === 'attributes' ? 'attribute' : 'operation'
        for (const m of p[list]) {
          const values: MemberValues = { name: m.name, type: m.type, ...('params' in m ? { params: m.params } : {}), ...(m.visibility ? { visibility: m.visibility } : {}) }
          const shown = (x: MemberValues & { id?: string }) => (list === 'attributes' ? formatAttribute({ ...x, visibility: x.visibility }) : formatOperation({ ...x, params: x.params ?? '', visibility: x.visibility }))
          if (m.id === undefined) {
            lines.push(`+ ${word} ${shown(values)}`)
            patch.members.push({ list, values })
            continue
          }
          const was = old.properties[list].find((x) => x.id === m.id)!
          const next = { ...was, ...values, visibility: values.visibility ?? was.visibility }
          if (JSON.stringify([was.name, was.type, 'params' in was ? was.params : '', was.visibility]) === JSON.stringify([next.name, next.type, 'params' in next ? next.params : '', next.visibility])) continue
          lines.push(`~ ${word} ${shown(was)} → ${shown(next)}`)
          patch.members.push({ list, id: m.id, values })
          if (list === 'operations') {
            const n = calling(m.id).length
            if (n > 0) impact.push(`${plural(n, 'message')} in sequence diagrams call ${shown(was)}, and will show the new signature.`)
          }
        }
      }
    } else if (old.type !== 'class' && old.type !== 'note' && 'technology' in old.properties) {
      const next = 'technology' in e.properties ? e.properties.technology : undefined
      if (next !== undefined && next !== old.properties.technology) {
        lines.push(change('technology', old.properties.technology, next))
        patch.technology = next
      }
    }
    if (lines.length === 0) continue
    const where = on(id)
    if (where.length > 0) impact.unshift(`Used on ${where.map((d) => (d.type === 'sequence' ? `${d.name} (sequence)` : d.name)).join(', ')}.`)
    const linked = (state.tasks ?? []).filter((t) => t.elementIds.includes(id)).length
    if (linked > 0) impact.push(`Linked to ${plural(linked, 'task')}.`)
    updates.push({ key: `element:${id}`, kind: 'element', id, title: `${old.name} (${kind(old.type)})`, lines, impact, patch })
  }

  // Relationships
  for (const r of template.relationships) {
    const from = nameOfRef(r.from)
    const to = nameOfRef(r.to)
    if (r.id === undefined) {
      add(`${r.type} ${from} → ${to}${r.label ? ` ("${r.label}")` : ''}`, 'relationships')
      continue
    }
    const old = state.relationships.find((x) => x.id === r.id)!
    const lines: string[] = []
    const patch: RelationshipPatch = {}
    for (const field of ['label', 'fromRole', 'toRole', 'fromMultiplicity', 'toMultiplicity'] as const) {
      const next = r[field]
      if (next !== undefined && next !== (old[field] ?? '')) {
        lines.push(change(field.replace(/([A-Z])/g, ' $1').toLowerCase(), old[field] ?? '', next))
        patch[field] = next
      }
    }
    if (lines.length > 0) updates.push({ key: `relationship:${r.id}`, kind: 'relationship', id: r.id, title: `${old.type} ${from} → ${to}`, lines, impact: [], patch })
  }

  // Diagrams
  // The notes of a diagram that is there: new ones are added, and one that is there may change its text and its style.
  const reviewNotes = (notes: { id?: string; text: string; style: NoteStyle }[], old: { name: string }) => {
    for (const n of notes) {
      if (n.id === undefined) { add(`add a ${n.style === 'text' ? 'text box' : 'note'} to ${old.name}`, 'notes'); continue }
      const was = elements.get(n.id)
      if (was?.type !== 'note') continue
      const patch: { text?: string; style?: NoteStyle } = {}
      const lines: string[] = []
      if (n.text !== was.properties.text) { patch.text = n.text; lines.push(change('text', was.properties.text, n.text)) }
      if (n.style !== was.properties.style) { patch.style = n.style; lines.push(change('style', was.properties.style, n.style)) }
      if (lines.length > 0) updates.push({ key: `note:${n.id}`, kind: 'note', id: n.id, title: `Note on ${old.name}`, lines, impact: [], patch })
    }
  }
  const parts = planWireframes(template.diagrams, state, (r) => identityOf(resolve(r)) ?? r)
  template.diagrams.forEach((d, di) => {
    if (d.type !== 'wireframe') return
    const mine = parts.filter((p) => p.diagram === di)
    if (d.id === undefined) {
      add(`wireframe ${d.name} (${plural(mine.length, 'part')}${d.notes.length ? `, ${plural(d.notes.length, 'note')}` : ''})`, 'diagrams')
      additions.parts += mine.length
      additions.notes += d.notes.length
      return
    }
    const old = diagrams.get(d.id)!
    reviewNotes(d.notes, old)
    if (d.name !== old.name) updates.push({ key: `diagram:${d.id}`, kind: 'diagram', id: d.id, title: `wireframe ${old.name}`, lines: [change('name', old.name, d.name)], impact: [], patch: { name: d.name } })
    for (const p of mine) {
      const label = `${WIRE[p.props.kind].label.toLowerCase()}${p.props.text ? ` ${quote(p.props.text)}` : ''}`
      if (!p.id) { add(`add a ${label} to ${old.name}`, 'parts'); continue }
      const lines: string[] = []
      const was = p.wasProps!
      for (const f of p.changes) {
        lines.push(typeof p.props[f] === 'string' || typeof was[f] === 'string' ? change(f, String(was[f] ?? ''), String(p.props[f] ?? '')) : `${f} changed`)
      }
      if (changedRect(p)) lines.push(`place: ${p.was!.x}, ${p.was!.y}, ${p.was!.width} × ${p.was!.height} → ${p.rect.x}, ${p.rect.y}, ${p.rect.width} × ${p.rect.height}`)
      if (lines.length > 0) updates.push({ key: `part:${p.id}`, kind: 'part', id: p.id, diagramId: old.id, title: `${label} on ${old.name}`, lines, impact: [], patch: { ...(changedProps(p) ? { props: p.props } : {}), ...(changedRect(p) ? { rect: p.rect } : {}) } })
    }
  })

  for (const d of template.diagrams) {
    if (d.type === 'wireframe') continue
    const list = d.type === 'sequence' ? d.lifelines : d.elements
    if (d.id === undefined) {
      if (d.type === 'sequence') add(`sequence diagram ${d.name} (${plural(d.lifelines.length, 'lifeline')}, ${plural(d.messages.length, 'message')})`, 'diagrams')
      else add(`${d.type} diagram ${d.name} (${plural(d.elements.length, 'element')}${d.notes.length ? `, ${plural(d.notes.length, 'note')}` : ''})`, 'diagrams')
      if (d.type === 'sequence') additions.messages += d.messages.length
      else additions.notes += d.notes.length
      continue
    }
    const old = diagrams.get(d.id)!
    if (d.name !== old.name) updates.push({ key: `diagram:${d.id}`, kind: 'diagram', id: d.id, title: `${old.type} diagram ${old.name}`, lines: [change('name', old.name, d.name)], impact: [], patch: { name: d.name } })
    const there = new Set(old.nodes.map((n) => n.elementId))
    for (const reference of list) {
      const who = identityOf(resolve(reference))
      if (who && !there.has(who)) add(`add ${nameOfRef(reference)} to ${old.name}`, 'placements')
    }
    if (d.type !== 'sequence') {
      reviewNotes(d.notes, old)
      continue
    }
    for (const m of d.messages) {
      if (m.id === undefined) { add(`add message ${quote(m.text)} to ${old.name}`, 'messages'); continue }
      const was = (old.messages ?? []).find((x) => x.id === m.id)!
      const receiver = elements.get(was.to)
      const shown = labelOf(was, receiver?.type === 'class' ? receiver.properties.operations : [])
      const patch: { text?: string; messageKind?: 'call' | 'async' | 'return' } = {}
      const lines: string[] = []
      if (m.kind !== was.kind) { patch.messageKind = m.kind; lines.push(change('kind', was.kind, m.kind)) }
      if (m.text !== shown) { patch.text = m.text; lines.push(change('text', shown, m.text)) }
      if (lines.length === 0) continue
      const impact: string[] = []
      if (patch.text !== undefined && was.operationId) {
        const others = calling(was.operationId).filter((x) => x.id !== was.id).length
        if (others > 0) impact.push(`Changing the text changes the operation ${shown}, which ${plural(others, 'other message')} also call${others === 1 ? 's' : ''}.`)
      }
      updates.push({ key: `message:${m.id}`, kind: 'message', id: m.id, diagramId: d.id, title: `Message ${quote(shown)} on ${old.name}`, lines, impact, patch })
    }
  }

  return { problems, warnings, updates, additions }
}
