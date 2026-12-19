import { DIAGRAM_KINDS } from './diagramKinds'
import { plural } from './plural'
import { DIAGRAM_TYPES, isOwned } from './schema'
import type { TemplateSource } from './template'


/* =========================
   Counts for the details of a project and a diagram
   ========================= */


// What is in the project, in two short lines: how many of each, and how many diagrams of each kind. Notes are part of their diagram, so they are not counted
// as elements.
export function projectLines(s: TemplateSource): string[] {
  const elements = s.elements.filter((e) => !isOwned(e)).length
  const kinds = DIAGRAM_TYPES.map((type) => [type, s.diagrams.filter((d) => d.type === type).length] as const).filter(([, n]) => n > 0)
  return [
    `${plural(elements, 'element')}, ${plural(s.relationships.length, 'relationship')}, ${plural(s.diagrams.length, 'diagram')}`,
    ...(kinds.length > 0 ? [kinds.map(([type, n]) => plural(n, DIAGRAM_KINDS[type].label.toLowerCase())).join(', ')] : []),
  ]
}

// What is on one diagram: how many elements and lines, and notes or messages.
export function diagramLines(s: TemplateSource, diagramId: string): string[] {
  const d = s.diagrams.find((x) => x.id === diagramId)
  if (!d) return []
  const type = new Map(s.elements.map((e) => [e.id, e.type]))
  const on = new Set(d.nodes.map((n) => n.elementId).filter((id) => type.get(id) !== 'note' && type.get(id) !== 'wire'))
  if (d.type === 'wireframe') return [plural(d.nodes.filter((n) => type.get(n.elementId) === 'wire').length, 'part')]
  if (d.type === 'sequence') return [`${plural(on.size, 'lifeline')}, ${plural((d.messages ?? []).length, 'message')}`]
  const notes = d.nodes.filter((n) => type.get(n.elementId) === 'note').length
  const lines = s.relationships.filter((r) => on.has(r.from) && on.has(r.to)).length
  return [`${plural(on.size, 'element')}, ${plural(lines, 'relationship')}${notes > 0 ? `, ${plural(notes, 'note')}` : ''}`]
}
