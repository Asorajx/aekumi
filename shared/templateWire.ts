import { z } from 'zod'
import { layoutParts } from './wireLayout'
import type { LayoutIn, LayoutOut } from './wireLayout'
import { DEVICE_NAMES, hasField, LAYOUT_ALIGNS, LAYOUT_DIRECTIONS, LAYOUT_SIZES, WIRE, WIRE_ACTIONS, WIRE_EVENTS, WIRE_KINDS } from './wireKinds'
import type { Device, WireField, WireKind } from './wireKinds'
import type { Diagram, Element, WireEvent, WireProps } from './schema'


/* =========================
   Wireframes in a template
   ========================= */

// A wireframe in a template is a tree: each part has the parts inside it in "parts", in the order they are drawn. A place is relative to the part
// it is inside, and a part at the top of the wireframe has its place on the diagram. A part with no place is put where the layout says (wireLayout.ts).
// The key of a part is for an event to point at it, and is the same for the whole template. A part that is there already has its id.

export const WIRE_LIMITS = { parts: 3000, depth: 12, items: 200, text: 5000, name: 200, ref: 100 }

export type TemplatePart = {
  key?: string
  id?: string
  kind: WireKind
  text?: string
  items?: string[]
  required?: boolean
  disabled?: boolean
  checked?: boolean
  validation?: string
  device?: Device
  layout?: LayoutIn['layout'] | null
  events?: WireEvent[]
  ref?: string
  note?: string
  locked?: boolean
  fixed?: boolean
  hidden?: boolean
  x?: number
  y?: number
  width?: number
  height?: number
  parts?: TemplatePart[]
}

const L = WIRE_LIMITS
const text = z.string().max(L.text)
const flag = z.boolean().optional()
const place = z.number().int().min(-100_000).max(100_000).optional()
const size = z.number().int().min(10).max(100_000).optional()

export const TemplatePart: z.ZodType<TemplatePart> = z.lazy(() =>
  z.object({
    key: z.string().min(1).max(L.ref).optional(),
    id: z.string().min(1).max(L.ref).optional(),
    kind: z.enum(WIRE_KINDS),
    text: text.optional(),
    items: z.array(z.string().max(L.name)).max(L.items).optional(),
    required: flag,
    disabled: flag,
    checked: flag,
    validation: text.optional(),
    device: z.enum(DEVICE_NAMES).optional(),
    layout: z.object({
      direction: z.enum(LAYOUT_DIRECTIONS),
      gap: z.number().int().min(0).max(1000).optional(),
      padding: z.number().int().min(0).max(1000).optional(),
      align: z.enum(LAYOUT_ALIGNS).optional(),
      width: z.enum(LAYOUT_SIZES).optional(),
      height: z.enum(LAYOUT_SIZES).optional(),
    }).strict().nullable().optional(),
    events: z.array(z.object({ on: z.enum(WIRE_EVENTS), do: z.enum(WIRE_ACTIONS), target: z.string().max(L.ref).optional(), note: text.optional() }).strict()).max(50).optional(),
    ref: z.string().max(L.ref).optional(),
    note: text.optional(),
    locked: flag,
    fixed: flag,
    hidden: flag,
    x: place,
    y: place,
    width: size,
    height: size,
    parts: z.array(TemplatePart).max(L.parts).optional(),
  }).strict(),
)

export const TemplateWireframe = z.object({
  id: z.string().min(1).max(L.ref).optional(),
  name: z.string().min(1).max(L.name),
  type: z.literal('wireframe'),
  parts: z.array(TemplatePart).max(L.parts).default([]),
}).strict()
export type TemplateWireframe = z.output<typeof TemplateWireframe>


/* =========================
   The parts as a list
   ========================= */

// Every part of every wireframe in a template, in the order they are drawn, with the place of the part it is inside in the list (-1 for the top).
export type FlatPart = { part: TemplatePart; path: string; parent: number; depth: number; diagram: number }

export function flattenWireframes(diagrams: { type: string; parts?: TemplatePart[] }[]): FlatPart[] {
  const rows: FlatPart[] = []
  const walk = (parts: TemplatePart[], path: string, parent: number, depth: number, diagram: number) =>
    parts.forEach((part, i) => {
      const at = rows.push({ part, path: `${path}[${i}]`, parent, depth, diagram }) - 1
      if (part.parts) walk(part.parts, `${path}[${i}].parts`, at, depth + 1, diagram)
    })
  diagrams.forEach((d, i) => d.type === 'wireframe' && walk(d.parts ?? [], `diagrams[${i}].parts`, -1, 1, i))
  return rows
}


/* =========================
   A wireframe as a template
   ========================= */

type Box = { x: number; y: number; width?: number; height?: number }

// The parts of a wireframe as they are in the template. keyOf gives the key of a part that an event points at, and refer the way an element is written.
export function writeWireframe(d: Diagram, elements: Map<string, Element>, keyOf: (partId: string) => string | undefined, refer: (elementId: string) => string): { id: string; type: 'wireframe'; name: string; parts: TemplatePart[] } {
  const boxes = new Map<string, Box>(d.nodes.map((n) => [n.elementId, n]))
  const parts = d.nodes.flatMap((n) => { const e = elements.get(n.elementId); return e?.type === 'wire' ? [e] : [] })
  const here = new Set(parts.map((p) => p.id))
  const write = (e: (typeof parts)[number]): TemplatePart => {
    const p = e.properties
    const box = boxes.get(e.id)!
    const parentBox = e.parentId && here.has(e.parentId) ? boxes.get(e.parentId)! : { x: 0, y: 0 }
    const children = parts.filter((c) => c.parentId === e.id)
    // Only what the kind has is written, so what is written is always accepted back.
    const has = (f: WireField) => hasField(p.kind, f)
    const key = keyOf(e.id)
    const events = p.events?.map((v) => ({ ...v, ...(v.target ? { target: keyOf(v.target) ?? v.target } : {}) }))
    return {
      ...(key ? { key } : {}), id: e.id, kind: p.kind,
      ...(has('text') && p.text ? { text: p.text } : {}), ...(has('items') && p.items ? { items: p.items } : {}),
      ...(has('required') && p.required ? { required: true } : {}), ...(has('disabled') && p.disabled ? { disabled: true } : {}), ...(has('checked') && p.checked ? { checked: true } : {}),
      ...(has('validation') && p.validation ? { validation: p.validation } : {}), ...(has('device') && p.device ? { device: p.device } : {}), ...(has('layout') && p.layout ? { layout: p.layout } : {}),
      ...(events?.length ? { events } : {}), ...(p.ref ? { ref: elements.has(p.ref) ? refer(p.ref) : p.ref } : {}), ...(p.note ? { note: p.note } : {}),
      ...(p.locked ? { locked: true } : {}), ...(has('layout') && p.fixed ? { fixed: true } : {}), ...(p.hidden ? { hidden: true } : {}),
      x: box.x - parentBox.x, y: box.y - parentBox.y, ...(box.width === undefined ? {} : { width: box.width }), ...(box.height === undefined ? {} : { height: box.height }),
      ...(children.length ? { parts: children.map(write) } : {}),
    }
  }
  return { id: d.id, type: 'wireframe', name: d.name, parts: parts.filter((e) => !e.parentId || !here.has(e.parentId)).map(write) }
}

// A key for each part that an event points at, from its kind and text, never the same as another key or the id of a part.
export function partKeys(targets: Set<string>, parts: Element[], taken: Set<string>): Map<string, string> {
  const used = new Set(taken)
  const keys = new Map<string, string>()
  for (const e of parts) {
    if (e.type !== 'wire' || !targets.has(e.id)) continue
    const stem = `${e.properties.kind}_${e.properties.text}`.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'part'
    let key = stem
    for (let n = 2; used.has(key); n++) key = `${stem}_${n}`
    used.add(key)
    keys.set(e.id, key)
  }
  return keys
}


/* =========================
   What a wireframe in a template would make
   ========================= */

export type Rect = { x: number; y: number; width: number; height: number }
export type PlannedPart = {
  row: FlatPart
  index: number
  id?: string // The id of a part that is there already.
  rect: Rect // On the diagram.
  was?: Rect // Where it is now, for a part that is there.
  props: WireProps // As they would be, with the references and targets still as they were written.
  wasProps?: WireProps
  changes: (keyof WireProps)[] // What is other than the part has, where a reference and a target mean the same thing however they are written.
  diagram: number
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const differences = (a: WireProps, b: WireProps) => (Object.keys({ ...a, ...b }) as (keyof WireProps)[]).filter((k) => !same(a[k], b[k]))

// The properties a part would have: those of the part that is there, changed by what the template says, or just what it says for a new part. A field
// that is left out is not changed, and an empty one is cleared.
export function propsOf(p: TemplatePart, old?: WireProps): WireProps {
  const next: Record<string, unknown> = { ...(old ?? { text: '' }), kind: p.kind }
  const set = (key: string, value: unknown, empty: boolean) => {
    if (value === undefined) return
    if (empty) delete next[key]
    else next[key] = value
  }
  if (p.text !== undefined) next.text = p.text
  set('items', p.items, p.items?.length === 0)
  for (const f of ['required', 'disabled', 'checked', 'locked', 'fixed', 'hidden'] as const) set(f, p[f], p[f] === false)
  for (const f of ['validation', 'note', 'ref'] as const) set(f, p[f], p[f] === '')
  set('device', p.device, false)
  set('layout', p.layout, p.layout === null)
  set('events', p.events, p.events?.length === 0)
  return next as WireProps
}

// Where every part of the wireframes in a template would be, and what it would be. The parts that are there keep their place unless the template gives
// another, and the ones that are new are put after what is on the diagram. It is worked out from the template and the project, so a check, a review
// and an import all see the same.
export function planWireframes(
  diagrams: { id?: string; type: string; parts?: TemplatePart[] }[],
  state: { elements: Element[]; diagrams: Diagram[] },
  // Which element a reference is, as an id or something else that is the same for the same element.
  refOf: (reference: string) => string = (r) => r,
): PlannedPart[] {
  const rows = flattenWireframes(diagrams)
  const elements = new Map(state.elements.map((e) => [e.id, e]))
  const planned: PlannedPart[] = []
  const byKey = new Map(rows.flatMap((r, i) => (r.part.key === undefined ? [] : [[r.part.key, i] as const])))
  const targetOf = (t: string) => { const i = byKey.get(t); return i === undefined ? t : rows[i].part.id ?? `new:${t}` }
  const canon = (p: WireProps): WireProps => ({ ...p, ...(p.ref ? { ref: refOf(p.ref) } : {}), ...(p.events ? { events: p.events.map((e) => (e.target ? { ...e, target: targetOf(e.target) } : e)) } : {}) })
  diagrams.forEach((d, di) => {
    if (d.type !== 'wireframe') return
    const mine = rows.map((row, index) => ({ row, index })).filter((r) => r.row.diagram === di)
    const old = d.id === undefined ? undefined : state.diagrams.find((x) => x.id === d.id)
    const nodes = new Map((old?.nodes ?? []).map((n) => [n.elementId, n]))
    const wired = (id: string) => { const e = elements.get(id); return e?.type === 'wire' && nodes.has(id) ? e : undefined }
    const absOf = (id: string): Rect => { const n = nodes.get(id)!; return { x: n.x, y: n.y, width: n.width ?? WIRE[(elements.get(id) as { properties: WireProps }).properties.kind].width, height: n.height ?? WIRE[(elements.get(id) as { properties: WireProps }).properties.kind].height } }
    const inTemplate = new Set(mine.flatMap((r) => (r.row.part.id ? [r.row.part.id] : [])))

    // The tree to lay out. A part that is there is fixed where it is unless the template gives another place, and a part of the diagram that the
    // template does not mention is in the way of the new ones, so it is in the tree as a part that has a place and nothing in it.
    const kidsOf = (parent: number) => mine.filter((r) => r.row.parent === parent).map((r) => r.index)
    const ghosts = (parentId: string | null): LayoutIn[] =>
      [...nodes.keys()].flatMap((id) => {
        const e = wired(id)
        if (!e || inTemplate.has(id) || (e.parentId ?? null) !== parentId) return []
        const parentAt = parentId ? absOf(parentId) : { x: 0, y: 0 }
        const r = absOf(id)
        return [{ kind: e.properties.kind, x: r.x - parentAt.x, y: r.y - parentAt.y, width: r.width, height: r.height, parts: [] }]
      })
    const build = (index: number): LayoutIn => {
      const p = rows[index].part
      const there = p.id ? wired(p.id) : undefined
      const r = there ? absOf(there.id) : undefined
      const parentAt = there && there.parentId && nodes.has(there.parentId) ? absOf(there.parentId) : { x: 0, y: 0 }
      const kids = [...kidsOf(index).map(build), ...(there ? ghosts(there.id) : [])]
      // A part that is there keeps its size, unless it holds parts and may grow: then its size is the least it has, and what is put in it can make it bigger.
      const grows = !!r && kids.length > 0 && !(p.fixed ?? there?.properties.fixed)
      return {
        kind: p.kind, text: p.text ?? there?.properties.text, items: p.items ?? there?.properties.items, device: p.device ?? there?.properties.device, layout: p.layout === null ? undefined : (p.layout ?? there?.properties.layout),
        x: p.x ?? (r ? r.x - parentAt.x : undefined), y: p.y ?? (r ? r.y - parentAt.y : undefined),
        width: p.width ?? (grows ? undefined : r?.width), height: p.height ?? (grows ? undefined : r?.height), ...(grows ? { least: { width: r!.width, height: r!.height } } : {}), parts: kids,
      }
    }
    const trees = [...kidsOf(-1).map(build), ...ghosts(null)]
    const placed = layoutParts(trees, { x: 0, y: 0 })

    // Walk the two trees together, adding the place of the part it is inside.
    const walk = (index: number, out: LayoutOut, at: { x: number; y: number }) => {
      const p = rows[index].part
      const there = p.id ? wired(p.id) : undefined
      const rect = { x: at.x + out.x, y: at.y + out.y, width: out.width, height: out.height }
      const props = propsOf(p, there?.properties)
      planned.push({
        row: rows[index], index, ...(p.id ? { id: p.id } : {}), rect, diagram: di,
        ...(there ? { was: absOf(there.id), wasProps: there.properties } : {}),
        props, changes: there ? differences(canon(there.properties), canon(props)) : [],
      })
      kidsOf(index).forEach((k, i) => walk(k, out.parts[i], rect))
    }
    kidsOf(-1).forEach((k, i) => walk(k, placed[i], { x: 0, y: 0 }))
  })
  // Back in the order of the template.
  return planned.sort((a, b) => a.index - b.index)
}

export const changedRect = (p: PlannedPart) => !!p.was && !same(p.was, p.rect)
export const changedProps = (p: PlannedPart) => p.changes.length > 0
