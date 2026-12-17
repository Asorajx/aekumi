import type { Anchor } from '../../shared/schema'
import { centreOf, endpoints, pointOn, SIDES, spreadEnds } from './anchors'
import type { Line, Point, Rect } from './anchors'
import { OUTER } from './elbow'
import { crossesBox, routeBetween } from './keepEnds'


/* =========================
   Where lines meet their boxes
   ========================= */

// This sets the ends that are not fixed. A line that can run straight does: the two ends are put level, where the boxes overlap along the line, on a
// multiple of 10 if there is one there and otherwise in the middle of the overlap. A line that cannot goes to the sides with the fewest bends, and
// never through a box if it can go round. Ends that were placed by hand, soft or fixed, are never moved, and nothing is done to a line whose bend was
// moved by hand. A line that is already as good as it can be is left as it is. The ends are worked out again each time a box moves.

type Side = Anchor['side']
// An end is a side and a place on it. The at of a line is how far along its bend is, and the out how far out its outer part goes, for a line that would lie on another with the usual ones.
export type Plan = Record<string, { from?: Anchor; to?: Anchor; at?: number; out?: number }>

// A line between two boxes. Manual is a line whose bend was moved by hand. Plain is a line drawn straight, with no right angles.
export type PlanLine = Line & { manual?: boolean; plain?: boolean; at?: number; out?: number }

// The least that two straight lines on one side should be apart, and the least they can be before they are taken for one line.
const GAP = 12
const CLOSE = 4
// How much of two lines may lie on each other before they are taken for one.
const TOGETHER = 12
// Other places for the bend of an elbow line, along from its start, and other distances for its outer part.
const BENDS = [0.35, 0.65, 0.2, 0.8]
// What a crossing costs a straight line that is looking for a way round a box. It costs as much as a box in the way.
const CROSSING = 1000
const OUTS = [OUTER * 2, OUTER * 3]
// Other places along a side for an end, tried when the bend cannot be moved to keep a line off another.
const SLIDES = [0.25, 0.75, 0.35, 0.65]
// A multiple of this is a place on the grid.
const STEP = 10
// How much the boxes must overlap, and how far apart they must be, for a straight line between them to be worth it.
const OVERLAP = 16
const RUN = 12
// How close a route may come to a box that is not at either end of it.
const ROOM = 6
// How much a better route has to gain to be taken in place of the usual one: about half a bend.
const WORTH = 5

const ALONG: Record<Side, 'x' | 'y'> = { left: 'y', right: 'y', top: 'x', bottom: 'x' }
const size = (r: Rect, axis: 'x' | 'y') => (axis === 'x' ? r.width : r.height)
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))


/* =========================
   Places along a side
   ========================= */

// Where along an axis a line can meet a box: not at the corners, and on an oval only in its middle part.
function usable(r: Rect, axis: 'x' | 'y'): [number, number] {
  const length = size(r, axis)
  const margin = r.ellipse ? length * 0.2 : Math.min(length / 4, Math.max(10, length * 0.12))
  return [r[axis] + margin, r[axis] + length - margin]
}

// Whether a place can be met by a line, for an end that is fixed on the other box, where the end of this one has to be.
function reachable(r: Rect, axis: 'x' | 'y', c: number) {
  const length = size(r, axis)
  const margin = r.ellipse ? length * 0.1 : 2
  return c >= r[axis] + margin && c <= r[axis] + length - margin
}

const anchorAtPlace = (r: Rect, side: Side, c: number): Anchor => ({ side, offset: clamp((c - r[ALONG[side]]) / size(r, ALONG[side]), 0, 1) })
const placeOf = (r: Rect, a: Anchor) => pointOn(r, a)[ALONG[a.side]]

// The places for a straight line, best first: the multiples of 10 nearest the middle of where the two boxes overlap, or the exact middle when there is
// none. When the overlap is too small for the usual margins, it is the middle of what there is, unless that is at a corner of either box.
function placesBetween(a: Rect, b: Rect, axis: 'x' | 'y'): { places: number[]; low: number; high: number } | null {
  const [la, ha] = usable(a, axis)
  const [lb, hb] = usable(b, axis)
  let low = Math.max(la, lb)
  let high = Math.min(ha, hb)
  if (high < low) {
    low = Math.max(a[axis], b[axis]) + CLOSE
    high = Math.min(a[axis] + size(a, axis), b[axis] + size(b, axis)) - CLOSE
    if (high < low) return null
    const middle = (low + high) / 2
    // A line that would meet either box at its corner is not drawn straight.
    const away = (r: Rect) => middle >= r[axis] + size(r, axis) * 0.1 && middle <= r[axis] + size(r, axis) * 0.9
    if (!away(a) || !away(b)) return null
    return { places: [middle], low: middle, high: middle }
  }
  const middle = (low + high) / 2
  const places: number[] = []
  for (let m = Math.ceil(low / STEP) * STEP; m <= high; m += STEP) places.push(m)
  places.sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle) || p - q)
  return { places: places.length ? places : [middle], low, high }
}

// Whether two boxes have room between them for a straight line, and which sides it would leave and reach by: across the gap between them, where
// they overlap the other way.
function across(a: Rect, b: Rect): { axis: 'x' | 'y'; sideA: Side; sideB: Side } | null {
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  if (overlapY >= OVERLAP) {
    if (b.x - (a.x + a.width) >= RUN) return { axis: 'y', sideA: 'right', sideB: 'left' }
    if (a.x - (b.x + b.width) >= RUN) return { axis: 'y', sideA: 'left', sideB: 'right' }
  }
  if (overlapX >= OVERLAP) {
    if (b.y - (a.y + a.height) >= RUN) return { axis: 'x', sideA: 'bottom', sideB: 'top' }
    if (a.y - (b.y + b.height) >= RUN) return { axis: 'x', sideA: 'top', sideB: 'bottom' }
  }
  return null
}


/* =========================
   The plan
   ========================= */

type Item = { line: PlanLine; axis: 'x' | 'y'; sideA: Side; sideB: Side; c: number; first: number; low: number; high: number; movable: boolean }

// The boxes that are being dragged are not in the way of other lines while they are, so lines do not jump aside as one passes over them. The lines on
// the box that is dragged still keep clear of the others.
// The names that hang under boxes, such as an actor's, are in the way as well, also of the lines of the box they belong to, so no line goes through one.
export type Label = { owner: string; rect: Rect }

// How far two straight parts of lines lie on each other: level on the same height, or upright on the same place.
function overlapOf(p: Point, q: Point, r: Point, s: Point): number {
  const run = (axis: 'x' | 'y', across: 'x' | 'y') =>
    Math.abs(p[across] - q[across]) < 1 && Math.abs(r[across] - s[across]) < 1 && Math.abs(p[across] - r[across]) < CLOSE
      ? Math.max(0, Math.min(Math.max(p[axis], q[axis]), Math.max(r[axis], s[axis])) - Math.max(Math.min(p[axis], q[axis]), Math.min(r[axis], s[axis])))
      : 0
  return run('x', 'y') + run('y', 'x')
}

// How many times two routes cross. Routes that only meet at an end do not.
export function timesCrossing(a: Point[], b: Point[]): number {
  const turn = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  let count = 0
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      if (turn(a[i - 1], a[i], b[j - 1]) * turn(a[i - 1], a[i], b[j]) < 0 && turn(b[j - 1], b[j], a[i - 1]) * turn(b[j - 1], b[j], a[i]) < 0) count++
    }
  }
  return count
}

// How much of two routes lie on each other.
export function lengthTogether(a: Point[], b: Point[]): number {
  let total = 0
  for (let i = 1; i < a.length; i += 1) for (let j = 1; j < b.length; j += 1) total += overlapOf(a[i - 1], a[i], b[j - 1], b[j])
  return total
}

export function planEnds(lines: PlanLine[], boxes: Record<string, Rect>, frames: Set<string>, moving: Set<string> = new Set(), labels: Label[] = []): Plan {
  const spread = spreadEnds(lines)

  // The ends a line has when nothing else is done: facing each other, on the places they were spread to.
  const usual = (l: PlanLine) => {
    const e = endpoints(l.from, l.to, l.fromAnchor ?? null, l.toAnchor ?? null)
    const s = spread[l.id]
    return {
      from: l.fromAnchor ?? (s?.from !== undefined ? { ...e.from, offset: s.from } : e.from),
      to: l.toAnchor ?? (s?.to !== undefined ? { ...e.to, offset: s.to } : e.to),
    }
  }

  // How many boxes a route goes through, or runs close along. A frame, such as a system boundary, is not in the way.
  const obstacles = Object.entries(boxes)
    .filter(([id]) => !frames.has(id))
    .map(([id, r]) => ({ id, away: moving.has(id), rect: { ...r, x: r.x - ROOM, y: r.y - ROOM, width: r.width + ROOM * 2, height: r.height + ROOM * 2 } }))
    .concat(labels.map(({ owner, rect }) => ({ id: `name:${owner}`, away: moving.has(owner), rect: { ...rect, x: rect.x - ROOM, y: rect.y - ROOM, width: rect.width + ROOM * 2, height: rect.height + ROOM * 2 } })))
  const hits = (route: Point[], l: PlanLine) => {
    const left = Math.min(...route.map((p) => p.x))
    const right = Math.max(...route.map((p) => p.x))
    const top = Math.min(...route.map((p) => p.y))
    const bottom = Math.max(...route.map((p) => p.y))
    let count = 0
    const dragged = moving.has(l.fromId) || moving.has(l.toId)
    for (const { id, rect, away } of obstacles) {
      if (id === l.fromId || id === l.toId || (away && !dragged) || rect.x > right || rect.x + rect.width < left || rect.y > bottom || rect.y + rect.height < top) continue
      if (crossesBox(route, rect)) count++
    }
    return count
  }

  const free = (l: PlanLine) => !l.manual && (!l.fromAnchor || !l.toAnchor)


  /* ----- Straight lines ----- */

  const items = new Map<string, Item>()
  for (const l of lines) {
    if (!free(l)) continue
    const g = across(l.from, l.to)
    if (!g) continue
    const fixedFrom = l.fromAnchor
    const fixedTo = l.toAnchor
    if ((fixedFrom && fixedFrom.side !== g.sideA) || (fixedTo && fixedTo.side !== g.sideB)) continue
    const through = (c: number): Point[] => [
      pointOn(l.from, fixedFrom ?? anchorAtPlace(l.from, g.sideA, c)),
      pointOn(l.to, fixedTo ?? anchorAtPlace(l.to, g.sideB, c)),
    ]

    // A line that is straight already stays as it is.
    const u = usual(l)
    const now = [pointOn(l.from, u.from), pointOn(l.to, u.to)]
    if (u.from.side === g.sideA && u.to.side === g.sideB && Math.abs(now[0][g.axis] - now[1][g.axis]) < 0.5 && hits(now, l) === 0) {
      items.set(l.id, { line: l, axis: g.axis, sideA: g.sideA, sideB: g.sideB, c: now[0][g.axis], first: now[0][g.axis], low: now[0][g.axis], high: now[0][g.axis], movable: false })
      continue
    }

    // Level with the end that is fixed, if the other end can reach there.
    if (fixedFrom || fixedTo) {
      const c = placeOf(fixedFrom ? l.from : l.to, (fixedFrom ?? fixedTo)!)
      if (!reachable(fixedFrom ? l.to : l.from, g.axis, c) || hits(through(c), l) > 0) continue
      items.set(l.id, { line: l, axis: g.axis, sideA: g.sideA, sideB: g.sideB, c, first: c, low: c, high: c, movable: false })
      continue
    }

    const found = placesBetween(l.from, l.to, g.axis)
    const c = found?.places.find((p) => hits(through(p), l) === 0)
    if (!found || c === undefined) continue
    items.set(l.id, { line: l, axis: g.axis, sideA: g.sideA, sideB: g.sideB, c, first: c, low: found.low, high: found.high, movable: true })
  }

  // The lines that end on one side of a box, with the places that are taken there by ends that are fixed.
  const groupsOf = () => {
    const groups = new Map<string, { items: Item[]; taken: number[] }>()
    const group = (box: string, side: Side) => {
      const key = `${box}:${side}`
      if (!groups.has(key)) groups.set(key, { items: [], taken: [] })
      return groups.get(key)!
    }
    for (const l of lines) {
      const item = items.get(l.id)
      if (item) {
        group(l.fromId, item.sideA).items.push(item)
        group(l.toId, item.sideB).items.push(item)
      }
      for (const [end, anchor, rect] of [[l.fromId, l.fromAnchor, l.from], [l.toId, l.toAnchor, l.to]] as const) if (anchor && !item) group(end, anchor.side).taken.push(placeOf(rect, anchor))
    }
    return groups
  }

  // Straight lines that share a side are kept apart where they can be. The place of a line is the same at both of its ends, so this goes over the
  // sides again until it settles. A line that cannot be kept off another is left to the usual way.
  for (let round = 0; round < 3; round++) {
    const groups = groupsOf()
    for (let pass = 0; pass < 4; pass++) {
      for (const g of groups.values()) {
        const entries = [
          ...g.taken.map((c) => ({ c, low: c, high: c, item: null as Item | null })),
          ...g.items.map((item) => ({ c: item.c, low: item.low, high: item.high, item: item.movable ? item : null, fixedAt: item.c })),
        ].sort((p, q) => p.c - q.c)
        let place = -Infinity
        const placed = entries.map((e) => {
          place = e.item ? Math.min(e.high, Math.max(e.c, place + GAP)) : e.c
          return place
        })
        for (let i = entries.length - 2; i >= 0; i--) {
          if (entries[i].item && placed[i + 1] - placed[i] < GAP) placed[i] = Math.max(entries[i].low, Math.min(placed[i], placed[i + 1] - GAP))
        }
        entries.forEach((e, i) => {
          if (e.item) e.item.c = placed[i]
        })
      }
    }
    // Put them back on the grid where that keeps them apart, and take the line out if it would lie on another.
    let dropped = false
    for (const g of groupsOf().values()) {
      const all = [...g.taken.map((c) => ({ c, item: null as Item | null })), ...g.items.map((item) => ({ c: item.c, item: item.movable ? item : null }))].sort((p, q) => p.c - q.c)
      for (const e of all) {
        if (!e.item) continue
        const snapped = Math.round(e.item.c / STEP) * STEP
        const near = all.some((o) => o !== e && Math.abs(o.c - snapped) < GAP)
        if (snapped !== e.item.c && Math.abs(snapped - e.item.c) <= CLOSE && snapped >= e.item.low && snapped <= e.item.high && !near) {
          e.c = snapped
          e.item.c = snapped
        }
      }
      all.sort((p, q) => p.c - q.c)
      for (let i = 1; i < all.length; i++) {
        if (all[i].c - all[i - 1].c < CLOSE) {
          const out = all[i].item ?? all[i - 1].item
          if (out) {
            items.delete(out.line.id)
            dropped = true
          }
        }
      }
    }
    if (!dropped) break
  }

  // A line that was moved to keep apart must still not go through a box, or it goes back to where it was.
  for (const item of items.values()) {
    if (!item.movable) continue
    const l = item.line
    const route = [pointOn(l.from, anchorAtPlace(l.from, item.sideA, item.c)), pointOn(l.to, anchorAtPlace(l.to, item.sideB, item.c))]
    if (hits(route, l) > 0) item.c = item.first
  }


  /* ----- Fewer bends, and clear of boxes ----- */

  // Where an end goes on a side to head for a point: level with it, as near as the side allows, on the grid where that is close.
  const towards = (r: Rect, side: Side, to: Point): Anchor => {
    const axis = ALONG[side]
    const [low, high] = usable(r, axis)
    const c = clamp(to[axis], low, high)
    const m = Math.round(c / STEP) * STEP
    return anchorAtPlace(r, side, m >= low && m <= high && Math.abs(m - c) <= STEP / 2 ? m : c)
  }

  const chosen = new Map<string, { from?: Anchor; to?: Anchor }>()
  for (const l of lines) {
    if (!free(l) || l.plain || items.has(l.id)) continue
    const route = (a: Anchor, b: Anchor) => routeBetween(l.from, l.to, a, b, true, l.at, l.out)
    const score = (points: Point[]) => hits(points, l) * 1000 + (points.length - 2) * 10 + points.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0), 0) / 100
    const u = usual(l)
    const current = route(u.from, u.to)
    if (hits(current, l) === 0 && current.length - 2 <= 1) continue

    // Only the sides that face the other box are tried: the two that the other box is toward.
    const facing = (r: Rect, other: Rect): Side[] => {
      const dx = centreOf(other).x - centreOf(r).x
      const dy = centreOf(other).y - centreOf(r).y
      return [dx >= 0 ? 'right' : 'left', dy >= 0 ? 'bottom' : 'top']
    }
    let best = { score: score(current), from: u.from, to: u.to }
    for (const sa of l.fromAnchor ? [l.fromAnchor.side] : facing(l.from, l.to)) {
      for (const sb of l.toAnchor ? [l.toAnchor.side] : facing(l.to, l.from)) {
        // Level with the other end where it can be, and the middle of the side, for when that goes through a box.
        for (const a of l.fromAnchor ? [l.fromAnchor] : [towards(l.from, sa, l.toAnchor ? pointOn(l.to, l.toAnchor) : centreOf(l.to)), { side: sa, offset: 0.5 }]) {
          for (const b of l.toAnchor ? [l.toAnchor] : [towards(l.to, sb, pointOn(l.from, a)), { side: sb, offset: 0.5 }]) {
            const s = score(route(a, b))
            if (s < best.score - WORTH) best = { score: s, from: a, to: b }
          }
        }
      }
    }
    if (best.from !== u.from || best.to !== u.to) chosen.set(l.id, { ...(l.fromAnchor ? {} : { from: best.from }), ...(l.toAnchor ? {} : { to: best.to }) })
  }


  // Lines that were moved to a side that others were moved to are spread along it, in the order of where they go, so they do not lie on top of each other.
  const crowd = new Map<string, { id: string; end: 'from' | 'to'; rect: Rect; at: number }[]>()
  for (const [id, ends] of chosen) {
    const l = lines.find((x) => x.id === id)!
    for (const [end, anchor, rect, other] of [['from', ends.from, l.from, l.to], ['to', ends.to, l.to, l.from]] as const) {
      if (!anchor) continue
      const key = `${end === 'from' ? l.fromId : l.toId}:${anchor.side}`
      crowd.set(key, [...(crowd.get(key) ?? []), { id, end, rect, at: centreOf(other)[ALONG[anchor.side]] }])
    }
  }
  for (const members of crowd.values()) {
    if (members.length < 2) continue
    members.sort((p, q) => p.at - q.at || p.id.localeCompare(q.id))
    const { rect } = members[0]
    const side = chosen.get(members[0].id)![members[0].end]!.side
    const [low, high] = usable(rect, ALONG[side])
    members.forEach((m, i) => {
      const c = members.length === 2 ? (i === 0 ? low + (high - low) * 0.25 : low + (high - low) * 0.75) : low + ((i + 1) * (high - low)) / (members.length + 1)
      chosen.get(m.id)![m.end] = anchorAtPlace(rect, side, c)
    })
  }


  /* ----- The ends that are left ----- */

  // What is taken on each side by the straight lines, the lines that were moved to other sides, and the ends that are fixed.
  const taken = new Map<string, number[]>()
  const take = (box: string, r: Rect, a: Anchor) => taken.set(`${box}:${a.side}`, [...(taken.get(`${box}:${a.side}`) ?? []), placeOf(r, a)])
  const anchored = lines.map((l): PlanLine => {
    const item = items.get(l.id)
    const picked = chosen.get(l.id)
    const from = item ? (l.fromAnchor ?? anchorAtPlace(l.from, item.sideA, item.c)) : (picked?.from ?? l.fromAnchor)
    const to = item ? (l.toAnchor ?? anchorAtPlace(l.to, item.sideB, item.c)) : (picked?.to ?? l.toAnchor)
    if (from) take(l.fromId, l.from, from)
    if (to) take(l.toId, l.to, to)
    return { ...l, fromAnchor: from ?? null, toAnchor: to ?? null }
  })

  // The other ends are spread among themselves, as they were, and moved a little off a place that is taken.
  const rest = spreadEnds(anchored)
  const plan: Plan = {}
  const apart = (r: Rect, box: string, a: Anchor): Anchor => {
    const spots = taken.get(`${box}:${a.side}`)
    const axis = ALONG[a.side]
    const c = placeOf(r, a)
    if (!spots || spots.every((s) => Math.abs(s - c) >= 6)) return a
    const [low, high] = usable(r, axis)
    for (const d of [8, -8, 16, -16, 24, -24]) {
      const q = c + d
      if (q >= low && q <= high && spots.every((s) => Math.abs(s - q) >= 6)) return anchorAtPlace(r, a.side, q)
    }
    return a
  }

  for (const l of lines) {
    const item = items.get(l.id)
    const picked = chosen.get(l.id)
    const out: { from?: Anchor; to?: Anchor } = {}
    if (item) {
      if (!l.fromAnchor) out.from = anchorAtPlace(l.from, item.sideA, item.c)
      if (!l.toAnchor) out.to = anchorAtPlace(l.to, item.sideB, item.c)
    } else {
      const e = endpoints(l.from, l.to, l.fromAnchor ?? null, l.toAnchor ?? null)
      const s = rest[l.id]
      if (!l.fromAnchor) {
        const a = picked?.from ?? (s?.from !== undefined ? { ...e.from, offset: s.from } : e.from)
        const moved = picked?.from ? a : apart(l.from, l.fromId, a)
        if (picked?.from || s?.from !== undefined || moved !== a) out.from = moved
      }
      if (!l.toAnchor) {
        const a = picked?.to ?? (s?.to !== undefined ? { ...e.to, offset: s.to } : e.to)
        const moved = picked?.to ? a : apart(l.to, l.toId, a)
        if (picked?.to || s?.to !== undefined || moved !== a) out.to = moved
      }
    }
    if (out.from || out.to) plan[l.id] = out
  }


  /* ----- Lines that still go through a box ----- */

  // Another line's end on a side, so a line that is moved there does not lie on top of it.
  const endsOn = (key: string, except: string) =>
    lines.flatMap((o) => (o.id === except ? [] : (['from', 'to'] as const).map((end) => ({ o, end })))).flatMap(({ o, end }) => {
      const rect = end === 'from' ? o.from : o.to
      const box = end === 'from' ? o.fromId : o.toId
      const a = plan[o.id]?.[end] ?? (end === 'from' ? o.fromAnchor : o.toAnchor) ?? endpoints(o.from, o.to, o.fromAnchor ?? null, o.toAnchor ?? null)[end]
      return `${box}:${a.side}` === key ? [placeOf(rect, a)] : []
    })

  // A line that is left going through a box, after the ends were spread, tries every side of both boxes and keeps the way with the fewest boxes in
  // its path, then the fewest bends. Ends that were fixed stay, and so does a line that was moved by hand.
  for (const l of lines) {
    if (!free(l)) continue
    const route = (a: Anchor | null, b: Anchor | null) => routeBetween(l.from, l.to, a, b, !l.plain, l.at, l.out)
    const nowFrom = plan[l.id]?.from ?? l.fromAnchor ?? null
    const nowTo = plan[l.id]?.to ?? l.toAnchor ?? null
    const first = route(nowFrom, nowTo)
    if (hits(first, l) === 0) continue
    // A straight line also counts the lines it would cross, so it does not leave one box only to cross several lines.
    const others = l.plain ? lines.filter((o) => o.id !== l.id && o.fromId !== o.toId).map((o) => routeBetween(o.from, o.to, plan[o.id]?.from ?? o.fromAnchor ?? null, plan[o.id]?.to ?? o.toAnchor ?? null, !o.plain, o.at, o.out)) : []
    // Of straight lines that are as good in every other respect, the shorter one wins, so an end does not go to a far side for nothing.
    const length = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
    const score = (points: Point[]) => hits(points, l) * 1000 + (points.length - 2) * 10 + others.reduce((sum, o) => sum + timesCrossing(points, o) * CROSSING, 0) + (l.plain ? length(points) * 0.01 : 0)
    let best: { score: number; from: Anchor | null; to: Anchor | null; at?: number; out?: number } = { score: score(first), from: nowFrom, to: nowTo }
    const seen = new Map<string, number[]>()
    const tried: { a: Anchor; b: Anchor }[] = []
    const clear = (box: string, r: Rect, a: Anchor) => {
      const key = `${box}:${a.side}`
      if (!seen.has(key)) seen.set(key, endsOn(key, l.id))
      return seen.get(key)!.every((c) => Math.abs(c - placeOf(r, a)) >= 6)
    }
    for (const offsets of [[0.5], [0.25, 0.75]]) {
      for (const sa of l.fromAnchor ? [l.fromAnchor.side] : SIDES) {
        for (const sb of l.toAnchor ? [l.toAnchor.side] : SIDES) {
          for (const oa of l.fromAnchor ? [0] : offsets) {
            for (const ob of l.toAnchor ? [0] : offsets) {
              const a = l.fromAnchor ?? { side: sa, offset: oa }
              const b = l.toAnchor ?? { side: sb, offset: ob }
              if ((!l.fromAnchor && !clear(l.fromId, l.from, a)) || (!l.toAnchor && !clear(l.toId, l.to, b))) continue
              const sc = score(route(a, b))
              tried.push({ a, b })
              if (sc < best.score) best = { score: sc, from: a, to: b }
            }
          }
        }
      }
      if (best.score < 1000) break
    }
    // Where every way still goes through a box, the bend is moved along, or the outer part of the line pushed further out, to find a gap between the boxes.
    if (best.score >= 1000 && !l.plain) {
      const places: { at?: number; out?: number }[] = [...BENDS.map((at) => ({ at })), ...OUTS.map((out) => ({ out }))]
      for (const { a, b } of [{ a: nowFrom, b: nowTo }, ...tried]) {
        if (!a || !b) continue
        for (const place of places) {
          const sc = score(routeBetween(l.from, l.to, a, b, true, place.at ?? l.at, place.out ?? l.out))
          if (sc < best.score) best = { score: sc, from: a, to: b, ...place }
        }
      }
    }
    if (best.from !== nowFrom || best.to !== nowTo || best.at !== undefined || best.out !== undefined) {
      plan[l.id] = {
        ...(l.fromAnchor ? {} : { from: best.from ?? undefined }),
        ...(l.toAnchor ? {} : { to: best.to ?? undefined }),
        ...(best.at === undefined ? {} : { at: best.at }),
        ...(best.out === undefined ? {} : { out: best.out }),
      }
    }
  }

  // Elbow lines that would lie on each other get another place for their bend, so each can be seen. Lines of one box that leave it together are meant to,
  // and a line whose bend was placed by hand, or that is drawn straight, is never moved. It does not take a place that goes through more boxes.
  const drawn = (l: PlanLine, at?: number, out?: number, from?: Anchor, to?: Anchor) =>
    routeBetween(l.from, l.to, from ?? plan[l.id]?.from ?? l.fromAnchor ?? null, to ?? plan[l.id]?.to ?? l.toAnchor ?? null, !l.plain, at ?? plan[l.id]?.at ?? l.at, out ?? l.out)
  const sharesBox = (a: PlanLine, b: PlanLine) => a.fromId === b.fromId || a.fromId === b.toId || a.toId === b.fromId || a.toId === b.toId
  const movable = (l: PlanLine) => !l.plain && !l.manual && l.at === undefined && l.fromId !== l.toId
  const placed = lines.filter((l) => l.fromId !== l.toId && !movable(l)).map((l) => ({ line: l, route: drawn(l) }))
  const lies = (l: PlanLine, route: Point[]) => placed.some((p) => !sharesBox(p.line, l) && lengthTogether(p.route, route) > TOGETHER)
  for (const l of lines.filter(movable).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let route = drawn(l)
    if (lies(l, route)) {
      const most = hits(route, l)
      for (const place of [...BENDS.map((at): { at?: number; out?: number } => ({ at })), ...OUTS.map((out): { at?: number; out?: number } => ({ out }))]) {
        const other = drawn(l, place.at, place.out)
        if (lies(l, other) || hits(other, l) > most) continue
        plan[l.id] = { ...plan[l.id], ...place }
        route = other
        break
      }
    }
    // Where that is not enough, an end that was not placed by hand slides along its side, clear of the other ends there.
    if (lies(l, route) && free(l)) {
      const most = hits(route, l)
      const now = endpoints(l.from, l.to, l.fromAnchor ?? null, l.toAnchor ?? null)
      const from = plan[l.id]?.from ?? l.fromAnchor ?? now.from
      const to = plan[l.id]?.to ?? l.toAnchor ?? now.to
      const room = (box: string, rect: Rect, a: Anchor) => endsOn(`${box}:${a.side}`, l.id).every((c) => Math.abs(c - placeOf(rect, a)) >= 6)
      slide: for (const offset of SLIDES) {
        for (const end of ['from', 'to'] as const) {
          if (end === 'from' ? l.fromAnchor : l.toAnchor) continue
          const a: Anchor = { side: (end === 'from' ? from : to).side, offset }
          if (!room(end === 'from' ? l.fromId : l.toId, end === 'from' ? l.from : l.to, a)) continue
          const other = end === 'from' ? drawn(l, undefined, undefined, a, to) : drawn(l, undefined, undefined, from, a)
          if (lies(l, other) || hits(other, l) > most) continue
          plan[l.id] = { ...plan[l.id], [end]: a }
          route = other
          break slide
        }
      }
    }
    placed.push({ line: l, route })
  }
  return plan
}
