import type { Anchor } from '../../shared/schema'


/* =========================
   Anchors
   ========================= */

// Where a line meets a node. Lines snap to a few anchor points along each side, and the end facing
// the other node picks its own. An end the user placed by hand (holding Ctrl) keeps its spot.

type Side = Anchor['side']
export type Point = { x: number; y: number }
// An oval is measured by the box around it, and is marked so lines meet its curve and not the corners of the box.
export type Rect = { x: number; y: number; width: number; height: number; ellipse?: boolean }

// Three anchor points on each side.
export const SLOTS = [0.25, 0.5, 0.75]
export const SIDES: Side[] = ['top', 'right', 'bottom', 'left']

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const nearestSlot = (t: number) => SLOTS.reduce((best, slot) => (Math.abs(slot - t) < Math.abs(best - t) ? slot : best))

export const centreOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })

// How far in from the side of its box an oval is at a place along that side, as a part of the box (0 in the middle, and
// more towards the corners). It is the same for the width and the height.
export const ovalInset = (offset: number) => (1 - Math.sqrt(Math.max(0, 1 - (2 * offset - 1) ** 2))) / 2

// The point on a rectangle's edge for an anchor. On an oval it is where a line straight in from that place on the side of
// the box meets the curve.
export function pointOn(r: Rect, a: Anchor): Point {
  const inset = r.ellipse ? ovalInset(a.offset) : 0
  if (a.side === 'top') return { x: r.x + r.width * a.offset, y: r.y + r.height * inset }
  if (a.side === 'bottom') return { x: r.x + r.width * a.offset, y: r.y + r.height * (1 - inset) }
  if (a.side === 'left') return { x: r.x + r.width * inset, y: r.y + r.height * a.offset }
  return { x: r.x + r.width * (1 - inset), y: r.y + r.height * a.offset }
}

// The anchor that faces a point: the side the line from the centre leaves through, at the nearest anchor point.
export function facing(r: Rect, toward: Point): Anchor {
  const c = centreOf(r)
  const dx = toward.x - c.x
  const dy = toward.y - c.y

  // Wider than tall, compared with the shape of the rectangle itself.
  if (Math.abs(dx) * r.height > Math.abs(dy) * r.width) {
    const crossing = c.y + (dy * (r.width / 2)) / Math.abs(dx)
    return { side: dx >= 0 ? 'right' : 'left', offset: nearestSlot(clamp((crossing - r.y) / r.height, 0, 1)) }
  }
  if (dy === 0) return { side: 'right', offset: 0.5 }
  const crossing = c.x + (dx * (r.height / 2)) / Math.abs(dy)
  return { side: dy >= 0 ? 'bottom' : 'top', offset: nearestSlot(clamp((crossing - r.x) / r.width, 0, 1)) }
}

// The place on the edge closest to a point, anywhere along it. Used when anchors are ignored.
export function nearestOnEdge(r: Rect, p: Point): Anchor {
  const x = clamp(p.x, r.x, r.x + r.width)
  const y = clamp(p.y, r.y, r.y + r.height)
  const gap: Record<Side, number> = { left: x - r.x, right: r.x + r.width - x, top: y - r.y, bottom: r.y + r.height - y }
  const side = SIDES.reduce((a, b) => (gap[b] < gap[a] ? b : a))
  const along = side === 'left' || side === 'right' ? (y - r.y) / r.height : (x - r.x) / r.width
  return { side, offset: clamp(along, 0, 1) }
}

// Where an end goes when it is dropped at a point on a box: the cross nearest that point on the nearest edge, or with Ctrl held (free) the exact
// place on that edge. Drawing a line and moving the end of one use this, and so does the preview of each, so what is shown is what is made.
export function anchorAt(r: Rect, p: Point, free: boolean): Anchor {
  const exact = nearestOnEdge(r, p)
  return free ? exact : slotNear(r, exact.side, p)
}

// Both ends of a line. An end with an anchor of its own keeps it, and the other faces its partner.
export function endpoints(from: Rect, to: Rect, fromAnchor: Anchor | null, toAnchor: Anchor | null) {
  const fromPoint = fromAnchor ? pointOn(from, fromAnchor) : centreOf(from)
  const toPoint = toAnchor ? pointOn(to, toAnchor) : centreOf(to)
  return { from: fromAnchor ?? facing(from, toPoint), to: toAnchor ?? facing(to, fromPoint) }
}

// A line between two boxes. An end with an anchor of its own is left out of the spreading.
export type Line = { id: string; fromId: string; toId: string; from: Rect; to: Rect; fromAnchor?: Anchor | null; toAnchor?: Anchor | null }

// The places for lines that share a side: two lines use the outer crosses, three use all of them, and more than
// that are spaced evenly between the outer crosses, so none is at a corner.
const sharedPlaces = (count: number) =>
  count === 2 ? [0.25, 0.75] : count === 3 ? SLOTS : Array.from({ length: count }, (_, i) => 0.2 + (0.6 * i) / (count - 1))

// Lines that end on the same side of the same box would lie on top of each other. This gives each of them its
// own place along that side, with the line from the box that is further up or left coming first so the
// lines do not cross. It returns the new place for each end that was moved, and leaves a lone line where it is.
export function spreadEnds(lines: Line[]): Record<string, { from?: number; to?: number }> {
  const groups = new Map<string, { id: string; end: 'from' | 'to'; along: number }[]>()

  for (const line of lines) {
    const ends = endpoints(line.from, line.to, line.fromAnchor ?? null, line.toAnchor ?? null)
    const ours = [
      { end: 'from' as const, box: line.fromId, side: ends.from.side, own: line.fromAnchor, other: centreOf(line.to) },
      { end: 'to' as const, box: line.toId, side: ends.to.side, own: line.toAnchor, other: centreOf(line.from) },
    ]
    for (const e of ours) {
      if (e.own) continue
      const key = `${e.box}:${e.side}`
      const along = e.side === 'top' || e.side === 'bottom' ? e.other.x : e.other.y
      groups.set(key, [...(groups.get(key) ?? []), { id: line.id, end: e.end, along }])
    }
  }

  const result: Record<string, { from?: number; to?: number }> = {}
  for (const group of groups.values()) {
    if (group.length < 2) continue
    group.sort((a, b) => a.along - b.along || a.id.localeCompare(b.id))
    const places = sharedPlaces(group.length)
    group.forEach((e, i) => {
      result[e.id] = { ...result[e.id], [e.end]: places[i] }
    })
  }
  return result
}

// The cross on one side of a box that is nearest to a point.
export function slotNear(r: Rect, side: Side, p: Point): Anchor {
  const along = side === 'left' || side === 'right' ? (p.y - r.y) / r.height : (p.x - r.x) / r.width
  return { side, offset: nearestSlot(clamp(along, 0, 1)) }
}

// The cross an end moves to when it is slid along its side by as much as the pointer moved. Both ends of a line
// are moved by the same amount, so the line is shifted sideways and each end hops to the cross it reaches.
export const slideEnd = (r: Rect, side: Side, current: Point, moved: Point): Anchor =>
  slotNear(r, side, { x: current.x + moved.x, y: current.y + moved.y })

// The anchor a handle stands for. A cross is named after its side and place, such as "top-0.25", and an arrow
// is named after its side, such as "arrow-right", and stands for the middle of that side.
export function anchorFromHandle(id?: string | null): Anchor | null {
  const side = SIDES.find((s) => id?.startsWith(`${s}-`) || id === `arrow-${s}`)
  if (!side || !id) return null
  const offset = id.startsWith('arrow-') ? 0.5 : Number(id.slice(side.length + 1))
  return Number.isFinite(offset) ? { side, offset } : null
}
