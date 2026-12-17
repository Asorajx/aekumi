import { onGrid, STEP } from './grid'
import { formatAttribute, formatOperation } from './memberText'
import { BOX_GAP, labelSize, layoutBoxes } from './layout'
import { neaten } from './neaten'
import type { Direction, LayoutBox, LayoutEdge } from './layout'
import { WIRE } from './wireKinds'
import type { DiagramType, Element, ElementType, LineLook, RelationshipType } from './schema'


/* =========================
   Arrange
   ========================= */

// Where boxes go when a diagram is arranged: the kind of diagram decides how. Class and architecture diagrams read from the left, or from the top
// when that is asked for, so what a line leaves is before what it reaches, and a class that is inherited from or realised comes before the ones
// that inherit it.
// Use case diagrams put the actors in a column on the left and lay the use cases out inside the boundary they were in. Notes and text boxes
// have no lines, so they go in rows below the rest. The group keeps its top left corner.

export type ArrangeBox = { id: string; type: ElementType; x: number; y: number; width: number; height: number }
// Ends is the room the numbers and roles at the two ends of the line need, which is kept between the boxes as well as the name.
export type ArrangeLink = { from: string; to: string; type: RelationshipType; label?: string; ends?: { width: number; height: number } }
// A place, and for a boundary the size it now needs. A box with no size here keeps the one it has.
export type Placed = { id: string; x: number; y: number; width?: number; height?: number }

const PARENT_FIRST: RelationshipType[] = ['generalisation', 'realisation']

// The space a boundary keeps round the use cases in it, with more at the top for its name, and between the actors and the rest.
const FRAME_SIDE = 40
const FRAME_TOP = 60
const FRAME_BOTTOM = 40
const ACTOR_GAP = 80
const NOTE_GAP = 60
const NOTE_ROW = 800

const up = (value: number) => Math.ceil(value / STEP) * STEP
const finite = (b: ArrangeBox) => [b.x, b.y, b.width, b.height].every(Number.isFinite)

// The line as an edge for the layout. What is inherited or realised comes first.
const edgeOf = (l: ArrangeLink): LayoutEdge => {
  const name = l.label ? labelSize(l.label) : { width: 0, height: 0 }
  return {
    ...(PARENT_FIRST.includes(l.type) ? { from: l.to, to: l.from } : { from: l.from, to: l.to }),
    ...(l.label || l.ends ? { label: { width: name.width + (l.ends?.width ?? 0), height: name.height + (l.ends?.height ?? 0) } } : {}),
  }
}

const sized = (b: ArrangeBox): LayoutBox => ({ id: b.id, width: b.width, height: b.height })

type Block = { placed: Placed[]; left: ArrangeBox[] }

// Boxes joined by lines, in layers. Boxes with no line are left over, so they go in rows under the rest and do not make one long column.
function flow(boxes: ArrangeBox[], links: ArrangeLink[], direction: Direction): Block | null {
  const joined = new Set(links.flatMap((l) => [l.from, l.to]))
  const linked = boxes.filter((b) => joined.has(b.id))
  const places = layoutBoxes(linked.map(sized), links.map(edgeOf), direction)
  return places && { placed: linked.map((b) => ({ id: b.id, ...places[b.id] })), left: boxes.filter((b) => !joined.has(b.id)) }
}

// The boundary a use case was in, which is the smallest one that has its middle inside it.
const frameOf = (c: ArrangeBox, frames: ArrangeBox[]) => {
  const mx = c.x + c.width / 2
  const my = c.y + c.height / 2
  return frames
    .filter((f) => mx >= f.x && mx <= f.x + f.width && my >= f.y && my <= f.y + f.height)
    .sort((a, b) => a.width * a.height - b.width * b.height)[0]
}

// Use cases are laid out inside the boundary they were in, which is made to fit them. When there is only one boundary, every use case goes inside
// it, and with several, each use case stays in the one it is drawn in. Each boundary is then one box, with the use cases that were in none, so a
// boundary never covers a use case that is not in it. The actors are in a column on the left, each beside the use cases it is joined to. A boundary
// with nothing in it is left over. Use cases are lined up in columns with equal gaps, in the order that gives the fewest crossings.
function useCases(boxes: ArrangeBox[], links: ArrangeLink[], neat: boolean): Block | null {
  const actors = boxes.filter((b) => b.type === 'actor')
  const cases = boxes.filter((b) => b.type === 'use_case')
  const frames = boxes.filter((b) => b.type === 'system_boundary')
  const inFrame = new Map(cases.map((c) => [c.id, frames.length === 1 ? frames[0].id : frameOf(c, frames)?.id]))
  const full = frames.filter((f) => cases.some((c) => inFrame.get(c.id) === f.id))
  const empty = frames.filter((f) => !full.includes(f))
  const caseLinks = links.filter((l) => cases.some((c) => c.id === l.from) && cases.some((c) => c.id === l.to))

  const inner = new Map<string, { width: number; height: number; places: Record<string, { x: number; y: number }> }>()
  for (const f of full) {
    const members = cases.filter((c) => inFrame.get(c.id) === f.id)
    // The actors joined to the use cases here are laid out with them, so the use cases are put in the order that keeps the actors' lines apart.
    const joined = links.flatMap((l) => {
      const [actor, other] = actors.some((a) => a.id === l.from) ? [l.from, l.to] : [l.to, l.from]
      return actors.some((a) => a.id === actor) && members.some((m) => m.id === other) ? [{ from: actor, to: other }] : []
    })
    const withActors = actors.filter((a) => joined.some((j) => j.from === a.id))
    const laid = layoutBoxes([...members, ...withActors].map(sized), [...caseLinks.map(edgeOf), ...joined], 'LR')
    if (!laid) return null
    const between = links.filter((l) => withActors.some((x) => x.id === l.from) && withActors.some((x) => x.id === l.to))
    const lined = !neat ? laid : neaten(members.map((m) => ({ ...sized(m), ...laid[m.id] })), [...caseLinks, ...joined, ...between], withActors.map((a) => ({ id: a.id, width: a.width, height: a.height })))
    const startX = Math.min(...members.map((m) => lined[m.id].x))
    const startY = Math.min(...members.map((m) => lined[m.id].y))
    const places = Object.fromEntries(members.map((m) => [m.id, { x: onGrid(lined[m.id].x - startX), y: onGrid(lined[m.id].y - startY) }]))
    const width = Math.max(...members.map((m) => places[m.id].x + m.width))
    const height = Math.max(...members.map((m) => places[m.id].y + m.height))
    inner.set(f.id, { width: up(width + 2 * FRAME_SIDE), height: up(height + FRAME_TOP + FRAME_BOTTOM), places })
  }

  // What is laid out next to each other: each boundary as one box, and the use cases that are in none.
  const outer: LayoutBox[] = [
    ...full.map((f) => ({ id: f.id, width: inner.get(f.id)!.width, height: inner.get(f.id)!.height })),
    ...cases.filter((c) => !inFrame.get(c.id)).map(sized),
  ]
  const unit = (id: string) => inFrame.get(id) ?? id
  // The actors are laid out too, in the layer before the use cases they are joined to, so the use cases are put in the order that keeps their lines
  // apart. Where the actors are then is worked out below, and the use cases start at 0.
  const actorEdges = links.flatMap((l) => {
    const [actor, other] = actors.some((a) => a.id === l.from) ? [l.from, l.to] : [l.to, l.from]
    return actors.some((a) => a.id === actor) && cases.some((c) => c.id === other) ? [{ from: actor, to: unit(other) }] : []
  })
  const all = layoutBoxes([...outer, ...actors.map(sized)], [...caseLinks.map(edgeOf).map((e) => ({ from: unit(e.from), to: unit(e.to) })), ...actorEdges], 'LR')
  if (!all) return null
  // With no boundary, the use cases are lined up in the same way.
  if (neat && full.length === 0 && cases.length > 1) {
    const between = links.filter((l) => actors.some((x) => x.id === l.from) && actors.some((x) => x.id === l.to))
    const lined = neaten(cases.map((c) => ({ ...sized(c), ...all[c.id] })), [...caseLinks, ...actorEdges, ...between], actors.map((a) => ({ id: a.id, width: a.width, height: a.height })))
    for (const c of cases) all[c.id] = lined[c.id]
  }
  const start = Math.min(...outer.map((o) => all[o.id].x))
  const places = Object.fromEntries(outer.map((o) => [o.id, { x: all[o.id].x - start, y: all[o.id].y }]))

  const placed: Placed[] = []
  for (const f of full) placed.push({ id: f.id, ...places[f.id], width: inner.get(f.id)!.width, height: inner.get(f.id)!.height })
  for (const c of cases) {
    const frame = inFrame.get(c.id)
    if (!frame) placed.push({ id: c.id, ...places[c.id] })
    else placed.push({ id: c.id, x: places[frame].x + FRAME_SIDE + inner.get(frame)!.places[c.id].x, y: places[frame].y + FRAME_TOP + inner.get(frame)!.places[c.id].y })
  }

  // Each actor goes level with the middle of the use cases it is joined to, and the column is pushed down where actors would meet.
  if (actors.length) {
    const middleOf = (id: string) => {
      const c = cases.find((x) => x.id === id)!
      return placed.find((p) => p.id === id)!.y + c.height / 2
    }
    const centre = cases.length ? (Math.max(...cases.map((c) => middleOf(c.id) + c.height / 2)) + Math.min(...cases.map((c) => middleOf(c.id) - c.height / 2))) / 2 : 0
    const wide = Math.max(...actors.map((a) => a.width))
    const wanted = actors.map((a) => {
      const joined = links.flatMap((l) => (l.from === a.id ? [l.to] : l.to === a.id ? [l.from] : [])).filter((id) => cases.some((c) => c.id === id))
      return { actor: a, y: joined.length ? joined.reduce((sum, id) => sum + middleOf(id), 0) / joined.length : centre }
    })
    wanted.sort((p, q) => p.y - q.y || p.actor.id.localeCompare(q.actor.id))
    let next = -Infinity
    for (const { actor, y } of wanted) {
      const top = Math.max(next, y - actor.height / 2)
      placed.push({ id: actor.id, x: -(ACTOR_GAP + wide / 2) - actor.width / 2, y: top })
      next = top + actor.height + BOX_GAP
    }
  }

  // The group starts at 0, 0 again, moved by whole steps so what is already on the grid stays on it.
  const moved = placed.map((p) => ({ ...p, x: onGrid(p.x), y: onGrid(p.y) }))
  const shiftX = Math.min(...moved.map((p) => p.x))
  const shiftY = Math.min(...moved.map((p) => p.y))
  return { placed: moved.map((p) => ({ ...p, x: p.x - shiftX, y: p.y - shiftY })), left: empty }
}

// The direction that was kept, which is left to right when there is none or it is not one of the two.
export const directionOf = (value: string | null): Direction => (value === 'TB' ? 'TB' : 'LR')

// Where each box goes, or nothing at all when it cannot be worked out, so the diagram is left as it is. Fewer than two boxes have nothing to
// arrange. Only the boxes given are looked at, and only the lines between them. A use case diagram always reads from the left.
// The boxes in `others` were not picked. They stay where they are, and the group moves as one, by whole steps, to where it is the usual gap from each.
// Use cases are lined up in columns unless `neat` is false.
export function planArrange(diagram: DiagramType, boxes: ArrangeBox[], links: ArrangeLink[], direction: Direction = 'LR', others: ArrangeBox[] = [], neat = true): Placed[] | null {
  if (boxes.length < 2) return []
  if (!boxes.every(finite)) return null
  const ids = new Set(boxes.map((b) => b.id))
  const own = links.filter((l) => l.from !== l.to && ids.has(l.from) && ids.has(l.to))
  const notes = boxes.filter((b) => b.type === 'note')
  const main = boxes.filter((b) => b.type !== 'note')

  const block: Block | null = main.length === 0 ? { placed: [], left: [] } : diagram === 'usecase' ? useCases(main, own, neat) : flow(main, own, direction)
  if (!block) return null

  // What has no lines goes in rows under the rest, as wide as the rest, or wider where there is little.
  const known = new Map(boxes.map((b) => [b.id, b]))
  const rightOf = (p: Placed) => p.x + (p.width ?? known.get(p.id)!.width)
  const bottomOf = (p: Placed) => p.y + (p.height ?? known.get(p.id)!.height)
  const limit = Math.max(NOTE_ROW, ...block.placed.map(rightOf))
  const spare = [...notes, ...block.left].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id))
  let x = 0
  let y = block.placed.length ? up(Math.max(...block.placed.map(bottomOf)) + NOTE_GAP) : 0
  let rowHeight = 0
  const under: Placed[] = []
  for (const s of spare) {
    if (x > 0 && x + s.width > limit) {
      x = 0
      y += up(rowHeight + BOX_GAP)
      rowHeight = 0
    }
    under.push({ id: s.id, x, y })
    x += up(s.width + BOX_GAP)
    rowHeight = Math.max(rowHeight, s.height)
  }

  // The group keeps the top left corner it had.
  const ox = onGrid(Math.min(...boxes.map((b) => b.x)))
  const oy = onGrid(Math.min(...boxes.map((b) => b.y)))
  const plan = [...block.placed, ...under].map((p) => ({ ...p, x: p.x + ox, y: p.y + oy }))
  const { dx, dy } = clearOf(plan.map((p) => ({ x: p.x, y: p.y, width: p.width ?? known.get(p.id)!.width, height: p.height ?? known.get(p.id)!.height })), others)
  return plan.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
}

type Area = { x: number; y: number; width: number; height: number }
const overlap = (a: Area, b: Area) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// The smallest move of a group, in whole steps, that leaves none of its boxes within the usual gap of one of the others, which is the least room
// there should be between boxes. A boundary is a frame that boxes sit inside, so it is not in the way. Sides to move to are tried one or two at a
// time, nearest first.
function clearOf(group: Area[], others: ArrangeBox[]): { dx: number; dy: number } {
  const blocks = others.filter((o) => o.type !== 'system_boundary' && finite(o))
  const hits = (dx: number, dy: number) => group.some((g) => blocks.some((o) => overlap({ x: g.x + dx - BOX_GAP, y: g.y + dy - BOX_GAP, width: g.width + BOX_GAP * 2, height: g.height + BOX_GAP * 2 }, o)))
  if (!hits(0, 0)) return { dx: 0, dy: 0 }
  const left = Math.min(...group.map((g) => g.x))
  const right = Math.max(...group.map((g) => g.x + g.width))
  const top = Math.min(...group.map((g) => g.y))
  const bottom = Math.max(...group.map((g) => g.y + g.height))
  const across = [0, ...blocks.flatMap((o) => [up(o.x + o.width + BOX_GAP - left), -up(right + BOX_GAP - o.x)])]
  const down = [0, ...blocks.flatMap((o) => [up(o.y + o.height + BOX_GAP - top), -up(bottom + BOX_GAP - o.y)])]
  const tries = across.flatMap((dx) => down.map((dy) => ({ dx, dy }))).filter(({ dx, dy }) => !hits(dx, dy))
  // shortcut: sides of the boxes in the way are the only places tried, so a crowded diagram may keep the group a little further off than needed.
  return tries.sort((p, q) => Math.abs(p.dx) + Math.abs(p.dy) - Math.abs(q.dx) - Math.abs(q.dy))[0] ?? { dx: 0, dy: 0 }
}


/* =========================
   Lines that leave the boxes that moved
   ========================= */

type Placing = Pick<LineLook, 'drawnFrom' | 'drawnTo' | 'bends'>

// A line that was drawn between crosses lets go of the cross at a box that has now moved, and meets the side that faces the other box again. An end
// that was placed by hand stays where it was put. Bends are places on the diagram, so a line with bends loses them when either of its boxes moved.
// Other looks are not touched, and neither are the ends at boxes that did not move.
export function releaseEnds(relationships: { id: string; from: string; to: string }[], looks: Record<string, LineLook | undefined>, moved: Set<string>): Record<string, Placing> {
  const released: Record<string, Placing> = {}
  for (const r of relationships) {
    const look = looks[r.id]
    if (!look || !(look.drawnFrom || look.drawnTo || look.bends)) continue
    const letGo: Placing = {}
    if (look.bends && (moved.has(r.from) || moved.has(r.to))) letGo.bends = undefined
    if (look.drawnFrom && moved.has(r.from)) letGo.drawnFrom = null
    if (look.drawnTo && moved.has(r.to)) letGo.drawnTo = null
    if (Object.keys(letGo).length) released[r.id] = letGo
  }
  return released
}


/* =========================
   How big a box will be
   ========================= */

// The size a box is likely to be drawn at, for boxes that are not on a screen yet, such as those a template makes. It is a little more than the box
// needs, so what is arranged from it does not overlap. Arrange puts it right with the real sizes.
const CHARACTER = 7.5

export function estimateBox(e: Element): { width: number; height: number } {
  const wide = (lines: string[], least: number, most: number) => Math.min(most, Math.max(least, Math.ceil(Math.max(0, ...lines.map((l) => l.length)) * CHARACTER) + 40))
  switch (e.type) {
    case 'note': {
      const lines = e.properties.text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 26)), 0)
      return { width: 200, height: 40 + 18 * lines }
    }
    case 'class': {
      const p = e.properties
      const attributes = p.hideAttributes ? [] : p.attributes.map(formatAttribute)
      const operations = p.hideOperations ? [] : p.operations.map(formatOperation)
      const rows = (p.hideAttributes ? 0 : Math.max(1, attributes.length)) + (p.hideOperations ? 0 : Math.max(1, operations.length))
      return { width: wide([e.name, ...attributes, ...operations], 160, 520), height: 40 + (p.stereotype ? 16 : 0) + 20 * rows + 16 }
    }
    case 'wire':
      return { width: WIRE[e.properties.kind].width, height: WIRE[e.properties.kind].height }
    case 'actor':
      return { width: 54, height: 64 }
    case 'use_case':
      return { width: wide([e.name], 160, 320), height: 70 }
    case 'system_boundary':
      return { width: 380, height: 260 }
    default:
      return { width: wide([e.name, e.properties.technology], 160, 320), height: 90 }
  }
}
