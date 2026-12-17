import { BOX_GAP } from './layout'
import { onGrid } from './grid'


/* =========================
   Neaten
   ========================= */

// Use cases that a layout has put in columns are lined up: each column shares a middle and has the same gap between its boxes. The order inside
// a column is then improved by trying other orders while that gives fewer lines through boxes, fewer crossings and shorter lines. Lines are
// counted as straight from middle to middle, and an actor is taken to be level with the middle of the use cases it is joined to, moved down where
// two actors would meet.

export type NeatBox = { id: string; x: number; y: number; width: number; height: number }
export type NeatLink = { from: string; to: string }
export type NeatActor = { id: string; width: number; height: number }

// Two boxes whose middles are closer than this across are in one column.
const SAME_COLUMN = 90
// How far left of the boxes the actors are taken to be.
const ACTOR_DISTANCE = 200
// What each problem is worth, and how much work the search may do.
const THROUGH = 10
const CROSSING = 3
const MEETING = 2
// Two lines that reach the same box this close together look like one.
const MEET = 8
const LENGTH = 0.03
const WORK = 12_000_000
// A column this short is tried in every order.
const ALL_ORDERS = 6

type Point = { x: number; y: number }
type Area = { x: number; y: number; width: number; height: number }

// Whether the straight line from p to q passes through the inside of the area, which is taken a little smaller so a line that only brushes an edge is not counted.
function passesThrough(p: Point, q: Point, area: Area): boolean {
  const room = { x: area.x + 6, y: area.y + 4, width: area.width - 12, height: area.height - 8 }
  const dx = q.x - p.x
  const dy = q.y - p.y
  let enter = 0
  let leave = 1
  for (const [step, gap] of [[-dx, p.x - room.x], [dx, room.x + room.width - p.x], [-dy, p.y - room.y], [dy, room.y + room.height - p.y]]) {
    if (step === 0) {
      if (gap <= 0) return false
    } else {
      const at = gap / step
      if (step < 0) {
        if (at > leave) return false
        enter = Math.max(enter, at)
      } else {
        if (at < enter) return false
        leave = Math.min(leave, at)
      }
    }
  }
  return leave - enter > 0.02
}

// Where a line from the middle of an area towards a point leaves it.
function leaves(middle: Point, towards: Point, area: Area): Point {
  const dx = towards.x - middle.x
  const dy = towards.y - middle.y
  const reach = Math.min(dx ? area.width / 2 / Math.abs(dx) : Infinity, dy ? area.height / 2 / Math.abs(dy) : Infinity)
  return Number.isFinite(reach) ? { x: middle.x + dx * reach, y: middle.y + dy * reach } : middle
}

const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const crosses = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0

// Every order a short column can be put in, and for a longer one, each order that moves one box to another place in it.
function* orders(column: string[]): Generator<string[]> {
  if (column.length <= ALL_ORDERS) {
    const rest = (left: string[], taken: string[]): string[][] => (left.length === 0 ? [taken] : left.flatMap((id, i) => rest([...left.slice(0, i), ...left.slice(i + 1)], [...taken, id])))
    yield* rest(column, [])
    return
  }
  for (let from = 0; from < column.length; from++) {
    for (let to = 0; to < column.length; to++) {
      if (from === to) continue
      const order = column.slice()
      order.splice(to, 0, ...order.splice(from, 1))
      yield order
    }
  }
}

// The boxes in the same columns, but with each column centred where its boxes were on average and the gaps between them equal. `actors` are the
// actors in the links, and are not moved. Positions are on the grid. Fewer than two boxes are left as they are.
export function neaten(boxes: NeatBox[], links: NeatLink[], actors: NeatActor[]): Record<string, Point> {
  if (boxes.length < 2) return Object.fromEntries(boxes.map((b) => [b.id, { x: b.x, y: b.y }]))
  const known = new Map(boxes.map((b) => [b.id, b]))
  const isActor = (id: string) => actors.some((a) => a.id === id)
  const middleX = (b: NeatBox) => b.x + b.width / 2

  const ordered = boxes.slice().sort((a, b) => middleX(a) - middleX(b) || a.id.localeCompare(b.id))
  const columns: string[][] = []
  for (const b of ordered) {
    const last = columns.at(-1)
    if (last && Math.abs(middleX(b) - middleX(known.get(last[0])!)) < SAME_COLUMN) last.push(b.id)
    else columns.push([b.id])
  }
  for (const column of columns) column.sort((a, b) => known.get(a)!.y - known.get(b)!.y || a.localeCompare(b))
  const across = columns.map((c) => c.reduce((sum, id) => sum + middleX(known.get(id)!), 0) / c.length)
  const down = columns.map((c) => c.reduce((sum, id) => sum + known.get(id)!.y + known.get(id)!.height / 2, 0) / c.length)
  // A column keeps the height it had, so its boxes are as spread out as they were, but with the same gap between each.
  const gaps = columns.map((c) => {
    const tops = c.map((id) => known.get(id)!.y)
    const bottoms = c.map((id) => known.get(id)!.y + known.get(id)!.height)
    const tall = c.reduce((sum, id) => sum + known.get(id)!.height, 0)
    return c.length < 2 ? 0 : Math.max(BOX_GAP, (Math.max(...bottoms) - Math.min(...tops) - tall) / (c.length - 1))
  })
  const actorX = Math.min(...boxes.map((b) => b.x)) - ACTOR_DISTANCE

  const areas = new Map<string, Area>()
  const points = new Map<string, Point>()
  const place = () => {
    columns.forEach((column, i) => {
      let y = down[i] - column.reduce((sum, id) => sum + known.get(id)!.height + gaps[i], -gaps[i]) / 2
      for (const id of column) {
        const b = known.get(id)!
        const area = { x: onGrid(across[i] - b.width / 2), y: onGrid(y), width: b.width, height: b.height }
        areas.set(id, area)
        points.set(id, { x: area.x + area.width / 2, y: area.y + area.height / 2 })
        y += b.height + gaps[i]
      }
    })
    placeActors()
  }
  const placeActors = () => {
    const wanted = actors.map((a) => {
      const joined = links.flatMap((l) => (l.from === a.id ? [l.to] : l.to === a.id ? [l.from] : [])).filter((id) => known.has(id))
      const ys = joined.map((id) => points.get(id)!.y)
      return { actor: a, y: ys.length ? ys.reduce((x, y) => x + y, 0) / ys.length : 0 }
    })
    wanted.sort((p, q) => p.y - q.y || p.actor.id.localeCompare(q.actor.id))
    let next = -Infinity
    for (const { actor, y } of wanted) {
      const top = Math.max(next, y - actor.height / 2)
      points.set(actor.id, { x: actorX, y: top + actor.height / 2 })
      areas.set(actor.id, { x: actorX - actor.width / 2, y: top, width: actor.width, height: actor.height })
      next = top + actor.height + BOX_GAP
    }
  }
  const drawn = links.filter((l) => (known.has(l.from) || isActor(l.from)) && (known.has(l.to) || isActor(l.to)) && l.from !== l.to)
  // How much work has been done pricing, so a large diagram is not searched for long.
  let work = 0
  const price = () => {
    let total = 0
    work += drawn.length * (drawn.length / 2 + areas.size)
    // Each line runs from where it leaves one box to where it reaches the other.
    const lines = drawn.map((l) => {
      const [a, b] = [points.get(l.from)!, points.get(l.to)!]
      return { l, p: leaves(a, b, areas.get(l.from)!), q: leaves(b, a, areas.get(l.to)!) }
    })
    lines.forEach((line, i) => {
      total += Math.hypot(line.p.x - line.q.x, line.p.y - line.q.y) * LENGTH
      for (const [id, area] of areas) if (id !== line.l.from && id !== line.l.to && !isActor(id) && passesThrough(line.p, line.q, area)) total += THROUGH
      for (const m of lines.slice(i + 1)) {
        const ends: [string, Point, string, Point][] = [[line.l.from, line.p, m.l.from, m.p], [line.l.from, line.p, m.l.to, m.q], [line.l.to, line.q, m.l.from, m.p], [line.l.to, line.q, m.l.to, m.q]]
        const shared = ends.filter(([x, , y]) => x === y)
        if (shared.length) total += MEETING * shared.filter(([, e, , f]) => Math.hypot(e.x - f.x, e.y - f.y) < MEET).length
        else if (crosses(line.p, line.q, m.p, m.q)) total += CROSSING
      }
    })
    return total
  }
  const cost = () => {
    place()
    return price()
  }

  let best = cost()
  for (let pass = 0; pass < 6 && work < WORK; pass++) {
    let changed = false
    for (const column of columns) {
      const was = column.slice()
      let keep = was
      for (const order of orders(was)) {
        if (work > WORK) break
        column.splice(0, column.length, ...order)
        const now = cost()
        if (now < best - 1e-9) {
          best = now
          keep = order
          changed = true
        }
      }
      column.splice(0, column.length, ...keep)
    }
    if (!changed) break
  }
  // A diagram too large to search in the time given is left as the layout made it.
  if (work > WORK) return Object.fromEntries(boxes.map((b) => [b.id, { x: b.x, y: b.y }]))
  cost()
  return Object.fromEntries(boxes.map((b) => [b.id, { x: areas.get(b.id)!.x, y: areas.get(b.id)!.y }]))
}
