import type { Point, Rect } from './anchors'
import { crossesBox } from './keepEnds'


/* =========================
   The numbers and roles at the ends
   ========================= */

const END_TEXT_GAP = 3
const END_TEXT_CHARACTER = 7

export const endTextSize = (text: string) => ({ width: text.length * END_TEXT_CHARACTER + 8, height: 16 })

// The role and the multiplicity at an end are a little way along the line from it, on either side of it: the multiplicity on one side, and
// the role on the other. Each text is placed by its middle, far enough out that it clears the end shape and the line, whatever its length.
// When the whole route is given, a text that would lie on a later part of it goes to the other side of the line, or a little further along.
export function endTextPlaces(at: Point, towards: Point, shapeSize: number, multiplicity?: string, role?: string, route?: Point[]) {
  const length = Math.hypot(towards.x - at.x, towards.y - at.y) || 1
  const d = { x: (towards.x - at.x) / length, y: (towards.y - at.y) / length }
  const spot = (text: string, side: 1 | -1, more: number) => {
    const { width, height } = endTextSize(text)
    const along = shapeSize + END_TEXT_GAP + more + (Math.abs(d.x) * width) / 2 + (Math.abs(d.y) * height) / 2
    const aside = END_TEXT_GAP + (Math.abs(d.y) * width) / 2 + (Math.abs(d.x) * height) / 2
    return { x: at.x + d.x * along - d.y * aside * side, y: at.y + d.y * along + d.x * aside * side, width, height }
  }
  const lies = (p: ReturnType<typeof spot>, taken?: ReturnType<typeof spot>) =>
    (!!route && crossesBox(route, { x: p.x - p.width / 2 - END_TEXT_GAP, y: p.y - p.height / 2 - END_TEXT_GAP, width: p.width + END_TEXT_GAP * 2, height: p.height + END_TEXT_GAP * 2 })) ||
    (!!taken && Math.abs(p.x - taken.x) < (p.width + taken.width) / 2 && Math.abs(p.y - taken.y) < (p.height + taken.height) / 2)
  const place = (key: 'multiplicity' | 'role', text: string, side: 1 | -1, taken?: ReturnType<typeof spot>) => {
    for (const more of [0, 10, 20]) {
      for (const s of [side, side === 1 ? -1 : 1] as const) {
        const p = spot(text, s, more)
        if (!lies(p, taken)) return { key, text, x: p.x, y: p.y, side: s, spot: p }
      }
    }
    const p = spot(text, side, 0)
    return { key, text, x: p.x, y: p.y, side, spot: p }
  }
  const first = multiplicity ? place('multiplicity', multiplicity, 1) : undefined
  const second = role ? place('role', role, first ? (first.side === 1 ? -1 : 1) : -1, first?.spot) : undefined
  return [first, second].flatMap((t) => (t ? [{ key: t.key, text: t.text, x: t.x, y: t.y }] : []))
}


/* =========================
   Where the name of a line is written
   ========================= */

// All the names on a diagram are placed together, so one can keep clear of another. A name is always on its line. One that was put somewhere
// by hand stays there. The others go on the middle when that is clear, and otherwise at the nearest place along the line that is, or the one
// that covers the least. A name keeps off the bends of its line when it can, so the bend can be seen.

export type Named = { id: string; route: Point[]; size: { width: number; height: number }; at?: number }

// How far apart the places tried along a line are, and how close to a bend of its line a name may be before it hides it.
const STEP = 10
const BEND_ROOM = 8

const covering = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

const partsOf = (route: Point[]) => route.slice(1).map((b, i) => ({ a: route[i], b, length: Math.hypot(b.x - route[i].x, b.y - route[i].y) })).filter((p) => p.length > 0)
const lengthOf = (route: Point[]) => partsOf(route).reduce((sum, p) => sum + p.length, 0)
const between = (a: Point, b: Point, share: number) => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share })

// The point a share of the way along a line.
export function alongRoute(route: Point[], share: number): Point {
  let left = share * lengthOf(route)
  for (const { a, b, length } of partsOf(route)) {
    if (left <= length) return between(a, b, left / length)
    left -= length
  }
  return route[route.length - 1]
}

// How far along a line, as a share of its length, the nearest place on it to a point is.
export function fractionAlong(route: Point[], point: Point): number {
  let before = 0
  let best = { from: Infinity, at: 0 }
  for (const { a, b, length } of partsOf(route)) {
    const share = Math.min(1, Math.max(0, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (length * length)))
    const on = between(a, b, share)
    const from = Math.hypot(point.x - on.x, point.y - on.y)
    if (from < best.from) best = { from, at: before + share * length }
    before += length
  }
  return before ? best.at / before : 0
}

// The room kept at each end of a line, for what is drawn there and the handle that moves it.
const END_ROOM = 14

// The share of the way along a line nearest the one asked for where a name covers neither end. A line too short for that has it in between.
export function clearShare(route: Point[], share: number, { width, height }: Named['size']): number {
  const parts = partsOf(route)
  const length = lengthOf(route)
  if (!length) return 0.5
  const room = ({ a, b }: (typeof parts)[number]) => (END_ROOM + (Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? width : height) / 2) / length
  const least = room(parts[0])
  const most = 1 - room(parts[parts.length - 1])
  if (least > most) return Math.min(1, Math.max(0, (least + most) / 2))
  return Math.min(most, Math.max(least, share))
}

// The places a name can go, nearest the middle of the line first.
function places(route: Point[]): { at: Point; far: number }[] {
  const length = lengthOf(route)
  const distances = [length / 2, ...Array.from({ length: Math.floor(length / STEP) + 1 }, (_, i) => i * STEP)]
  return distances.map((d) => ({ at: alongRoute(route, length ? d / length : 0), far: Math.abs(d - length / 2) })).sort((a, b) => a.far - b.far)
}

export function placeLabels(lines: Named[], boxes: Rect[]): Record<string, Point> {
  const written: Rect[] = []
  const out: Record<string, Point> = {}
  const write = (id: string, at: Point, { width, height }: Named['size']) => {
    out[id] = at
    written.push({ x: at.x - width / 2, y: at.y - height / 2, width, height })
  }
  // The ones put by hand first, then the rest in the order of their ids, so the places do not change with the order the lines are drawn in.
  const ordered = [...lines].sort((a, b) => Number(a.at === undefined) - Number(b.at === undefined) || a.id.localeCompare(b.id))
  for (const line of ordered) {
    if (line.at !== undefined) {
      write(line.id, alongRoute(line.route, clearShare(line.route, line.at, line.size)), line.size)
      continue
    }
    const { width, height } = line.size
    let best: { at: Point; cost: number } | null = null
    for (const { at, far } of places(line.route)) {
      if (best && best.cost <= far) break
      const rect = { x: at.x - width / 2, y: at.y - height / 2, width, height }
      // Covering a box or a name is far worse than crossing another line, which is worse than being away from the middle.
      const covered = [...boxes, ...written].reduce((sum, b) => sum + covering(rect, b), 0)
      const crossed = lines.filter((l) => l.id !== line.id && crossesBox(l.route, rect)).length
      const onBend = line.route.slice(1, -1).filter((p) => p.x > rect.x - BEND_ROOM && p.x < rect.x + width + BEND_ROOM && p.y > rect.y - BEND_ROOM && p.y < rect.y + height + BEND_ROOM).length
      const cost = covered * 100 + crossed * 200 + onBend * 300 + far
      if (!best || cost < best.cost) best = { at, cost }
    }
    if (best) write(line.id, best.at, line.size)
  }
  return out
}
