import { z } from 'zod'
import { labelOf } from './memberText'
import { ARCH_TYPES, ArchProps, Attribute, ClassProps, NOTE_STYLES, Operation, RELATIONSHIP_TYPES, Relationship, USE_CASE_TYPES, isOwned } from './schema'
import type { Diagram, Element } from './schema'
import { partKeys, TemplateWireframe, writeWireframe } from './templateWire'


/* =========================
   The template format
   ========================= */

// A template is the text form of a project, a diagram or an element: the same data as the model, in JSON, that can be copied out, changed
// by hand or by an AI, and pasted back. The parts are the shapes the model already has (the schemas in schema.ts), with the id of an item that
// is already in the project, and a key for referring to an item inside the template. An item with an id is the one with that id. An item with
// no id is new. A field that is left out is not changed, and a field that is empty is cleared.

export const TEMPLATE_FORMAT = 'aekumi-template'
// The newest version that is read. A template that has no wireframe is written as version 1, so it is read by older versions too.
export const TEMPLATE_VERSION = 2

// The most that is read, so a template that is far too large is refused before it is looked at.
export const MAX_TEXT = 500_000
const MAX = { elements: 2000, relationships: 5000, diagrams: 200, members: 200, items: 2000, notes: 500, name: 200, text: 5000, note: 20_000, ref: 100 }

const ref = z.string().max(MAX.ref)
const name = z.string().min(1).max(MAX.name)

// The members of a class, with an id for each that is already there.
const AttributeIn = Attribute.partial({ id: true }).extend({ name, type: z.string().max(MAX.name) }).strict()
const OperationIn = Operation.partial({ id: true }).extend({ name, params: z.string().max(MAX.text), type: z.string().max(MAX.name) }).strict()
const ClassPropsIn = ClassProps.extend({
  attributes: z.array(AttributeIn).max(MAX.members).default([]),
  operations: z.array(OperationIn).max(MAX.members).default([]),
}).strict()
const ArchPropsIn = ArchProps.extend({ technology: z.string().max(MAX.name).optional() }).strict()

const base = { key: ref.min(1).optional(), id: ref.min(1).optional(), name, description: z.string().max(MAX.text).optional() }
export const TemplateElement = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('class'), properties: ClassPropsIn.default({ attributes: [], operations: [] }) }).strict(),
  ...ARCH_TYPES.map((type) => z.object({ ...base, type: z.literal(type), properties: ArchPropsIn.default({}) }).strict()),
  ...USE_CASE_TYPES.map((type) => z.object({ ...base, type: z.literal(type), properties: z.object({}).strict().default({}) }).strict()),
])

export const TemplateRelationship = Relationship.partial({ id: true })
  .extend({
    type: z.enum(RELATIONSHIP_TYPES),
    from: ref.min(1),
    to: ref.min(1),
    label: z.string().max(MAX.name).optional(),
    fromRole: z.string().max(MAX.name).optional(),
    toRole: z.string().max(MAX.name).optional(),
    fromMultiplicity: z.string().max(MAX.name).optional(),
    toMultiplicity: z.string().max(MAX.name).optional(),
  })
  .strict()

const TemplateNote = z.object({ id: ref.min(1).optional(), text: z.string().max(MAX.note), style: z.enum(NOTE_STYLES).default('note') }).strict()
// The ends of a message are the elements the lifelines are. An end that is empty is joined to nothing, as it can be on a diagram.
const TemplateMessage = z.object({ id: ref.min(1).optional(), from: ref, to: ref, kind: z.enum(['call', 'async', 'return']), text: z.string().max(MAX.text) }).strict()

const diagramBase = { id: ref.min(1).optional(), name }
const boxes = <T extends 'class' | 'architecture' | 'usecase'>(type: T) =>
  z.object({ ...diagramBase, type: z.literal(type), elements: z.array(ref.min(1)).max(MAX.items).default([]), notes: z.array(TemplateNote).max(MAX.notes).default([]) }).strict()
export const TemplateDiagram = z.discriminatedUnion('type', [
  boxes('class'),
  boxes('architecture'),
  boxes('usecase'),
  z.object({ ...diagramBase, type: z.literal('sequence'), lifelines: z.array(ref.min(1)).max(MAX.items).default([]), messages: z.array(TemplateMessage).max(MAX.items).default([]) }).strict(),
  TemplateWireframe.extend({ notes: z.array(TemplateNote).max(MAX.notes).default([]) }),
])

export const TemplateSchema = z.object({
  format: z.literal(TEMPLATE_FORMAT),
  version: z.union([z.literal(1), z.literal(2)]),
  elements: z.array(TemplateElement).max(MAX.elements).default([]),
  relationships: z.array(TemplateRelationship).max(MAX.relationships).default([]),
  diagrams: z.array(TemplateDiagram).max(MAX.diagrams).default([]),
}).strict()

// What is read has the gaps filled in. What is written leaves out what is empty.
export type Template = z.output<typeof TemplateSchema>
type Input = z.input<typeof TemplateSchema>
export type WrittenTemplate = Omit<Input, 'elements' | 'relationships' | 'diagrams'> & { elements: NonNullable<Input['elements']>; relationships: NonNullable<Input['relationships']>; diagrams: NonNullable<Input['diagrams']> }
export type TemplateElement = z.output<typeof TemplateElement>
export type TemplateRelationship = z.output<typeof TemplateRelationship>
export type TemplateDiagram = z.output<typeof TemplateDiagram>


/* =========================
   The model as a template
   ========================= */

export type TemplateSource = { elements: Element[]; relationships: Relationship[]; diagrams: Diagram[] }
export type TemplateScope = { kind: 'project' } | { kind: 'diagram'; id: string } | { kind: 'element'; id: string }

// A key that is easy to read, from the name: lower case letters and digits, with _ between. It is never one that is already used, and never the id of an
// element, so a key and an id are never taken for each other.
function keysFor(elements: Element[], taken: Set<string>) {
  const used = new Set(taken)
  const keys = new Map<string, string>()
  for (const e of elements) {
    const stem = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item'
    let key = stem
    for (let n = 2; used.has(key); n++) key = `${stem}_${n}`
    used.add(key)
    keys.set(e.id, key)
  }
  return keys
}

const members = <T extends { visibility?: string }>(list: T[]) => list.map((m) => ({ ...m, ...(m.visibility === undefined ? {} : { visibility: m.visibility }) }))

function writeElement(e: Element, key: string): WrittenTemplate['elements'][number] {
  const head = { key, id: e.id, type: e.type, name: e.name, ...(e.description ? { description: e.description } : {}) }
  if (e.type === 'class') {
    const p = e.properties
    return { ...head, type: 'class', properties: { ...(p.stereotype ? { stereotype: p.stereotype } : {}), attributes: members(p.attributes), operations: members(p.operations), ...(p.hideAttributes ? { hideAttributes: true } : {}), ...(p.hideOperations ? { hideOperations: true } : {}), ...(p.derivedFrom ? { derivedFrom: p.derivedFrom } : {}) } } as never
  }
  if (isOwned(e)) throw new Error('A note or a part of a wireframe is part of its diagram')
  return ('technology' in e.properties ? { ...head, properties: { technology: e.properties.technology } } : head) as never
}

// The model as a template: the whole project, one diagram with what is on it, or one element with the lines that touch it. An item refers to
// the elements in the template by their keys, and to an element that is not in it by its id.
export function toTemplate(source: TemplateSource, scope: TemplateScope): WrittenTemplate {
  const byId = new Map(source.elements.map((e) => [e.id, e]))
  // The lifelines of a sequence diagram are in the order across the page, and the boxes of the others in the order they are drawn in.
  const inOrder = (d: Diagram) => (d.type === 'sequence' ? [...d.nodes].sort((a, b) => a.x - b.x) : d.nodes)
  const onDiagram = (d: Diagram) => inOrder(d).map((n) => byId.get(n.elementId)).filter((e): e is Element => !!e && !isOwned(e))
  const chosen =
    scope.kind === 'project' ? source.diagrams
    : scope.kind === 'diagram' ? source.diagrams.filter((d) => d.id === scope.id)
    : []
  const elements =
    scope.kind === 'project' ? source.elements.filter((e) => !isOwned(e))
    : scope.kind === 'diagram' ? [...new Map(chosen.flatMap(onDiagram).map((e) => [e.id, e])).values()]
    : source.elements.filter((e) => e.id === scope.id && !isOwned(e))
  const keys = keysFor(elements, new Set(source.elements.map((e) => e.id)))
  const reference = (id: string) => keys.get(id) ?? id
  const inside = new Set(elements.map((e) => e.id))
  const relationships = source.relationships.filter((r) =>
    scope.kind === 'project' ? true : scope.kind === 'diagram' ? inside.has(r.from) && inside.has(r.to) : r.from === scope.id || r.to === scope.id,
  )

  // A part that an event points at has a key, which is the same for the whole template, unless the part is on no wireframe in it.
  const wired = chosen.filter((d) => d.type === 'wireframe')
  const inTemplate = new Set(wired.flatMap((d) => d.nodes.map((n) => n.elementId)))
  const parts = source.elements.filter((e) => e.type === 'wire' && inTemplate.has(e.id))
  const targets = new Set(parts.flatMap((e) => (e.type === 'wire' ? (e.properties.events ?? []).flatMap((v) => (v.target && inTemplate.has(v.target) ? [v.target] : [])) : [])))
  const taken = new Set([...source.elements.map((e) => e.id), ...keys.values()])
  const partKey = partKeys(targets, parts, taken)

  const notesOf = (d: Diagram) => inOrder(d).flatMap((n) => {
    const e = byId.get(n.elementId)
    return e?.type === 'note' ? [{ id: e.id, text: e.properties.text, style: e.properties.style as 'note' | 'text' }] : []
  })
  const writeDiagram = (d: Diagram): WrittenTemplate['diagrams'][number] => {
    if (d.type === 'wireframe') return { ...writeWireframe(d, byId, (id) => partKey.get(id), reference), notes: notesOf(d) }
    if (d.type === 'sequence') {
      const operations = (id: string) => {
        const to = byId.get(id)
        return to?.type === 'class' ? to.properties.operations : []
      }
      return {
        id: d.id, type: 'sequence', name: d.name,
        lifelines: onDiagram(d).map((e) => reference(e.id)),
        messages: (d.messages ?? []).map((m) => ({ id: m.id, from: m.from ? reference(m.from) : '', to: m.to ? reference(m.to) : '', kind: m.kind, text: labelOf(m, operations(m.to)) })),
      }
    }
    return { id: d.id, type: d.type, name: d.name, elements: onDiagram(d).map((e) => reference(e.id)), notes: notesOf(d) }
  }

  return {
    format: TEMPLATE_FORMAT,
    version: wired.length > 0 ? 2 : 1,
    elements: elements.map((e) => writeElement(e, keys.get(e.id)!)),
    relationships: relationships.map(({ id, type, from, to, label, fromRole, toRole, fromMultiplicity, toMultiplicity }) => ({
      id, type, from: reference(from), to: reference(to),
      ...(label ? { label } : {}), ...(fromRole ? { fromRole } : {}), ...(toRole ? { toRole } : {}),
      ...(fromMultiplicity ? { fromMultiplicity } : {}), ...(toMultiplicity ? { toMultiplicity } : {}),
    })),
    diagrams: chosen.map(writeDiagram),
  }
}


/* =========================
   Reading a template
   ========================= */

export type Problem = { path: string; message: string }

// "elements[2].properties.attributes[0].name": where in the template something is.
const pathOf = (path: PropertyKey[]) => path.reduce<string>((text, part) => (typeof part === 'number' ? `${text}[${part}]` : `${text}${text ? '.' : ''}${String(part)}`), '')

// The text of a template, with the code block an answer in a chat puts round it taken off.
const bodyOf = (text: string) => text.match(/```(?:json)?\s*\n([\s\S]*?)\n?```/i)?.[1] ?? text

// Reads the text of a template. It gives the template, or every problem found, and never both.
export function parseTemplate(text: string): { template: Template | null; problems: Problem[] } {
  const fail = (problems: Problem[]) => ({ template: null, problems })
  if (text.length > MAX_TEXT) return fail([{ path: '', message: `The text is larger than the ${MAX_TEXT.toLocaleString('en')} characters that can be read.` }])
  let data: unknown
  try {
    data = JSON.parse(bodyOf(text))
  } catch (error) {
    return fail([{ path: '', message: `The text is not valid JSON (${(error as Error).message}).` }])
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data) || (data as { format?: unknown }).format !== TEMPLATE_FORMAT) {
    return fail([{ path: 'format', message: `This is not a template. It must be an object with "format": "${TEMPLATE_FORMAT}".` }])
  }
  const version = (data as { version?: unknown }).version
  if (typeof version !== 'number') return fail([{ path: 'version', message: `The template has no "version" number. The version that is read is ${TEMPLATE_VERSION}.` }])
  if (version > TEMPLATE_VERSION) return fail([{ path: 'version', message: `This template is version ${version}, which is newer than this Aekumi reads (${TEMPLATE_VERSION}).` }])
  const result = TemplateSchema.safeParse(data)
  if (result.success && version === 1 && result.data.diagrams.some((d) => d.type === 'wireframe')) return fail([{ path: 'version', message: 'A template with a wireframe in it is version 2.' }])
  if (result.success) return { template: result.data, problems: [] }
  return fail(result.error.issues.map((issue) => ({ path: pathOf(issue.path), message: issue.message })))
}
