import type { Anchor } from '../../shared/schema'
import { endpoints, SIDES, SLOTS } from './anchors'
import type { Point, Rect } from './anchors'
import { crossesBox, routeBetween } from './keepEnds'
import { endTextPlaces, endTextSize, placeLabels } from './labelPlace'
import { lengthTogether, planEnds, timesCrossing } from './planEnds'
import type { PlanLine } from './planEnds'


/* =========================
   Tidy
   ========================= */

// Tidy gives the lines that are routed by the app the ends that cause the fewest problems, and moves nothing else. A line with an end, a bend or a name that was
// placed by hand is left exactly as it is, and so is every box. What it finds is kept only when it is a clear gain, so a diagram that is already fine is not touched.
// The ends it picks are stored like ends drawn by hand, so a second Tidy has nothing more to change. The search is the same each time.

// The numbers and roles at the end of a line, with the room its end shape takes.
export type EndText = { size: number; multiplicity?: string; role?: string }

// A line to tidy. Its ends are the ones that were stored, by hand or by an earlier Tidy. Kept is a line whose name was placed by hand.
export type TidyLine = PlanLine & { bends?: Point[]; kept?: boolean; label?: { width: number; height: number }; texts?: { from?: EndText; to?: EndText } }
export type Ends = Record<string, { drawnFrom?: Anchor; drawnTo?: Anchor }>

// What each problem costs. Going through a box comes first, then running along the edge of one, then running right beside one, then lines on each other, then
// crowded ends and names that are hard to read, a name lying on a box most of all.
const THROUGH = 10000
const ALONG_EDGE = 2000
const BESIDE = 30
const CROSSING = 10
const TOGETHER_COST = 10
const MEETING = 5
const HARD_TO_READ = 4
const NAME_ON_BOX = 30
// A line has to be level with another for this long before it counts as lying on it, and two ends this close on one box look like one.
const TOGETHER = 12
const MEET = 6
// How close to a bend of its line a name may be, how close a line may run to a box it does not belong to, and how much better a result has to be to be kept.
const BEND_ROOM = 8
const NAME_ROOM = 4
// An end this near a corner of its box, as a share of the side, is on the corner.
const CORNER = 0.1
const ROOM = 8
const TOUCHING = 4
const WORTH = HARD_TO_READ
// How many other places are kept for the ends of a line, how many times the search starts again, and how many pairs of lines it looks at at most.
const KEPT = 24
const STARTS = 4
const PASSES = 8
const ROUNDS = 4
const WORK = 4_000_000

// How long the work goes on before the screen gets a turn, in milliseconds.
const TURN = 20

const ANCHORS: Anchor[] = SIDES.flatMap((side) => SLOTS.map((offset) => ({ side, offset })))
const same = (a: Anchor, b: Anchor) => a.side === b.side && Math.abs(a.offset - b.offset) < 1e-6
const fixed = (l: TidyLine) => !!l.manual || !!l.kept || l.at !== undefined || l.out !== undefined || !!l.bends?.length || l.fromId === l.toId


/* =========================
   How a diagram is drawn
   ========================= */

type Drawn = { routes: Point[][]; ends: { from: Anchor; to: Anchor }[] }

// The routes the lines have, as the app draws them with the ends they have.
function draw(lines: TidyLine[], boxes: Record<string, Rect>): Drawn {
  const plan = planEnds(lines, boxes, new Set())
  const ends = lines.map((l) => endpoints(l.from, l.to, l.fromAnchor ?? plan[l.id]?.from ?? null, l.toAnchor ?? plan[l.id]?.to ?? null))
  const routes = lines.map((l, i) => routeBetween(l.from, l.to, ends[i].from, ends[i].to, !l.plain, l.at ?? plan[l.id]?.at, l.out ?? plan[l.id]?.out, l.bends))
  return { routes, ends }
}

const grown = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, width: r.width + by * 2, height: r.height + by * 2 })

// What a route costs for the boxes it is not between: most to go through one, a lot to run along its edge, and some to run right beside one. The room is
// measured a little short, as a line that only touches the edge of a box is not counted as going through it.
const blocked = (route: Point[], l: TidyLine, boxes: Record<string, Rect>) =>
  Object.entries(boxes).reduce((sum, [id, box]) => (id === l.fromId || id === l.toId ? sum : sum + (crossesBox(route, box) ? THROUGH : crossesBox(route, grown(box, TOUCHING)) ? ALONG_EDGE : crossesBox(route, grown(box, ROOM)) ? BESIDE : 0)), 0)

// The room the numbers and roles at the two ends of a line take when it is drawn along this route.
function endTextRects(l: TidyLine, route: Point[]): Rect[] {
  if (!l.texts) return []
  const at = (e: EndText | undefined, from: Point, towards: Point) => (e ? endTextPlaces(from, towards, e.size, e.multiplicity, e.role, route) : [])
  return [...at(l.texts.from, route[0], route[1]), ...at(l.texts.to, route[route.length - 1], route[route.length - 2])].map((t) => {
    const { width, height } = endTextSize(t.text)
    return { x: t.x - width / 2, y: t.y - height / 2, width, height }
  })
}

const meet = (a: Rect, b: Rect, room = 0) => a.x - room < b.x + b.width && b.x < a.x + a.width + room && a.y - room < b.y + b.height && b.y < a.y + a.height + room

// What the numbers and roles of a line cost for sitting on a box the line does not join.
const writtenOnBox = (texts: Rect[], l: TidyLine, boxes: Record<string, Rect>) =>
  texts.reduce((sum, t) => (Object.entries(boxes).some(([id, b]) => id !== l.fromId && id !== l.toId && meet(t, b, NAME_ROOM)) ? sum + NAME_ON_BOX : sum), 0)

const around = (route: Point[]) => ({ x0: Math.min(...route.map((p) => p.x)), x1: Math.max(...route.map((p) => p.x)), y0: Math.min(...route.map((p) => p.y)), y1: Math.max(...route.map((p) => p.y)) })
const apart = (a: ReturnType<typeof around>, b: ReturnType<typeof around>) => a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0

// How much the routes of two lines are in each other's way: crossings and lying on each other.
const clash = (a: Point[], b: Point[]) => timesCrossing(a, b) * CROSSING + (lengthTogether(a, b) > TOGETHER ? TOGETHER_COST : 0)

// The things that make a drawing hard to read, and what they cost. Names are placed as the app places them and then looked at.
function trouble(lines: TidyLine[], boxes: Record<string, Rect>, { routes }: Drawn): number {
  const areas = routes.map(around)
  let total = 0
  lines.forEach((l, i) => {
    total += blocked(routes[i], l, boxes)
    for (let j = i + 1; j < lines.length; j++) if (!apart(areas[i], areas[j])) total += clash(routes[i], routes[j])
    for (let j = i + 1; j < lines.length; j++) {
      for (const [bi, pi] of [[l.fromId, routes[i][0]], [l.toId, routes[i][routes[i].length - 1]]] as const) {
        for (const [bj, pj] of [[lines[j].fromId, routes[j][0]], [lines[j].toId, routes[j][routes[j].length - 1]]] as const) {
          if (bi === bj && Math.hypot(pi.x - pj.x, pi.y - pj.y) < MEET) total += MEETING
        }
      }
    }
  })
  const named = lines.flatMap((l, i) => (l.label ? [{ id: l.id, route: routes[i], size: l.label, at: undefined }] : []))
  const spots = placeLabels(named, Object.values(boxes))
  const rects = named.map((n) => ({ id: n.id, rect: { x: spots[n.id].x - n.size.width / 2, y: spots[n.id].y - n.size.height / 2, width: n.size.width, height: n.size.height } }))
  // The numbers and roles at the ends of lines are kept clear of the other boxes and lines too.
  const written = lines.flatMap((l, i) => endTextRects(l, routes[i]).map((rect) => ({ line: i, rect })))
  written.forEach(({ line, rect }, k) => {
    if (writtenOnBox([rect], lines[line], boxes)) total += NAME_ON_BOX
    else if (written.slice(k + 1).some((o) => o.line !== line && meet(rect, o.rect, NAME_ROOM * 3)) || routes.some((r, j) => j !== line && crossesBox(r, grown(rect, NAME_ROOM)))) total += HARD_TO_READ
  })
  rects.forEach(({ id, rect }, i) => {
    const hit = (b: Rect) => rect.x < b.x + b.width && b.x < rect.x + rect.width && rect.y < b.y + b.height && b.y < rect.y + rect.height
    const nearBox = (b: Rect) => rect.x - NAME_ROOM < b.x + b.width && b.x < rect.x + rect.width + NAME_ROOM && rect.y - NAME_ROOM < b.y + b.height && b.y < rect.y + rect.height + NAME_ROOM
    const own = named.find((n) => n.id === id)!.route
    const bent = own.slice(1, -1).some((p) => p.x > rect.x - BEND_ROOM && p.x < rect.x + rect.width + BEND_ROOM && p.y > rect.y - BEND_ROOM && p.y < rect.y + rect.height + BEND_ROOM)
    const crossed = named.some((n) => n.id !== id && crossesBox(n.route, rect))
    if (Object.values(boxes).some(nearBox)) total += NAME_ON_BOX
    else if (rects.slice(i + 1).some((r) => hit(r.rect)) || bent || crossed) total += HARD_TO_READ
  })
  return total
}


/* =========================
   The search
   ========================= */

// Gives the screen a turn when the work has gone on for a while, so a large diagram does not freeze the app while it is tidied.
function turns() {
  let since = performance.now()
  return async () => {
    if (performance.now() - since < TURN) return
    await new Promise((resolve) => setTimeout(resolve))
    since = performance.now()
  }
}

type Choice = { from: Anchor; to: Anchor; route: Point[]; area: ReturnType<typeof around>; blocked: number; texts: Rect[] }

// A small random generator, so the same diagram always gives the same result.
function random(seed: number) {
  let s = seed
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
}

// Every way the ends of a line that are free can go, with the ones that go through a box or are long put last, and the best few kept.
function choicesFor(l: TidyLine, i: number, boxes: Record<string, Rect>, now: Drawn): Choice[] {
  const was = now.ends[i]
  const make = (from: Anchor, to: Anchor, route: Point[]): Choice => {
    const texts = endTextRects(l, route)
    return { from, to, route, area: around(route), blocked: blocked(route, l, boxes) + writtenOnBox(texts, l, boxes), texts }
  }
  const current = make(was.from, was.to, now.routes[i])
  if (fixed(l) || (l.fromAnchor && l.toAnchor)) return [current]
  const length = (route: Point[]) => route.slice(1).reduce((sum, p, k) => sum + Math.abs(p.x - route[k].x) + Math.abs(p.y - route[k].y), 0)
  const rest: Choice[] = []
  for (const a of l.fromAnchor ? [l.fromAnchor] : ANCHORS) {
    for (const b of l.toAnchor ? [l.toAnchor] : ANCHORS) {
      if (same(a, was.from) && same(b, was.to)) continue
      rest.push(make(a, b, routeBetween(l.from, l.to, a, b, !l.plain)))
    }
  }
  rest.sort((p, q) => p.blocked - q.blocked || length(p.route) - length(q.route))
  return [current, ...rest.slice(0, KEPT)]
}

// The ends, one choice for each line, that give the least trouble among the lines: found by letting each line take its best place while the others stay, again and again.
async function search(lines: TidyLine[], choices: Choice[][], seed: number, turn: () => Promise<void>): Promise<number[][]> {
  const next = random(seed)
  let work = 0
  const cost = (i: number, k: number, picked: number[]) => {
    const c = choices[i][k]
    let sum = c.blocked
    for (let j = 0; j < lines.length; j++) {
      if (j === i) continue
      const other = choices[j][picked[j]]
      work++
      if (!apart(c.area, other.area)) sum += clash(c.route, other.route)
      if (c.texts.some((t) => other.texts.some((o) => meet(t, o, NAME_ROOM * 3)) || crossesBox(other.route, grown(t, NAME_ROOM))) || other.texts.some((t) => crossesBox(c.route, grown(t, NAME_ROOM)))) sum += HARD_TO_READ
      const [x, y] = [other.from, other.to]
      if (lines[i].fromId === lines[j].fromId && c.from.side === x.side && Math.abs(c.from.offset - x.offset) < 0.1) sum += MEETING
      if (lines[i].fromId === lines[j].toId && c.from.side === y.side && Math.abs(c.from.offset - y.offset) < 0.1) sum += MEETING
      if (lines[i].toId === lines[j].fromId && c.to.side === x.side && Math.abs(c.to.offset - x.offset) < 0.1) sum += MEETING
      if (lines[i].toId === lines[j].toId && c.to.side === y.side && Math.abs(c.to.offset - y.offset) < 0.1) sum += MEETING
    }
    return sum
  }
  const total = (picked: number[]) => picked.reduce((sum, k, i) => sum + cost(i, k, picked), 0)
  const movable = lines.map((_, i) => i).filter((i) => choices[i].length > 1)
  const found: { picked: number[]; total: number }[] = []
  for (let start = 0; start < STARTS && work < WORK; start++) {
    const picked = choices.map((c) => (start === 0 ? 0 : Math.floor(next() * c.length)))
    for (let pass = 0; pass < PASSES && work < WORK; pass++) {
      let changed = false
      for (const i of [...movable].sort(() => next() - 0.5)) {
        await turn()
        let best = picked[i]
        let least = cost(i, best, picked)
        for (let k = 0; k < choices[i].length; k++) {
          const c = cost(i, k, picked)
          if (c < least) [best, least] = [k, c]
        }
        if (best !== picked[i]) {
          picked[i] = best
          changed = true
        }
      }
      if (!changed) break
    }
    // Lines that gained nothing from the new ends go back to the ones they had, so as little as possible is changed.
    let now = total(picked)
    for (const i of movable) {
      await turn()
      if (picked[i] === 0) continue
      const was = picked[i]
      picked[i] = 0
      const again = total(picked)
      if (again <= now) now = again
      else picked[i] = was
    }
    found.push({ picked: picked.slice(), total: total(picked) })
  }
  return found.sort((a, b) => a.total - b.total).map((f) => f.picked)
}


/* =========================
   Tidy
   ========================= */

// The ends for one round: the lines that should change, or nothing when no result is clearly better than the diagram as it is drawn.
async function round(lines: TidyLine[], boxes: Record<string, Rect>, turn: () => Promise<void>): Promise<Ends> {
  if (lines.every(fixed)) return {}
  const now = draw(lines, boxes)
  const before = trouble(lines, boxes, now)
  if (before === 0) return {}
  const choices: Choice[][] = []
  for (const [i, l] of lines.entries()) {
    await turn()
    choices.push(choicesFor(l, i, boxes, now))
  }
  let best: { ends: Ends; cost: number } = { ends: {}, cost: before }
  for (const picked of await search(lines, choices, 1, turn)) {
    await turn()
    const ends: Ends = {}
    const tried = lines.map((l, i) => {
      const c = choices[i][picked[i]]
      if (picked[i] === 0) return l
      ends[l.id] = { ...(l.fromAnchor ? {} : { drawnFrom: c.from }), ...(l.toAnchor ? {} : { drawnTo: c.to }) }
      return { ...l, fromAnchor: l.fromAnchor ?? c.from, toAnchor: l.toAnchor ?? c.to }
    })
    if (Object.keys(ends).length === 0) continue
    // What is drawn with these ends is checked as the app draws it, as lines the app routes may move once these are in place.
    const cost = trouble(tried, boxes, draw(tried, boxes))
    if (cost < best.cost) best = { ends, cost }
  }
  return best.cost <= before - WORTH ? best.ends : {}
}

// The problems the lines of a diagram have as the app draws them, so two layouts of the same diagram can be compared.
export function howBad(lines: TidyLine[], boxes: Record<string, Rect>) {
  const { routes } = draw(lines, boxes)
  // How far along the side of its box an end is, as a share of the side, for the side the end is nearest.
  const along = (p: Point, b: Rect) => {
    const gaps = [Math.abs(p.x - b.x), Math.abs(p.x - b.x - b.width), Math.abs(p.y - b.y), Math.abs(p.y - b.y - b.height)]
    return gaps.indexOf(Math.min(...gaps)) < 2 ? (p.y - b.y) / b.height : (p.x - b.x) / b.width
  }
  const found = { through: 0, crossings: 0, meeting: 0, corners: 0 }
  lines.forEach((l, i) => {
    for (const [id, box] of Object.entries(boxes)) if (id !== l.fromId && id !== l.toId && crossesBox(routes[i], box)) found.through += 1
    for (const [id, p] of [[l.fromId, routes[i][0]], [l.toId, routes[i][routes[i].length - 1]]] as const) {
      const share = along(p, boxes[id])
      if (!l.manual && (share < CORNER || share > 1 - CORNER)) found.corners += 1
    }
    for (let j = i + 1; j < lines.length; j++) {
      found.crossings += timesCrossing(routes[i], routes[j])
      for (const [bi, pi] of [[l.fromId, routes[i][0]], [l.toId, routes[i][routes[i].length - 1]]] as const) {
        for (const [bj, pj] of [[lines[j].fromId, routes[j][0]], [lines[j].toId, routes[j][routes[j].length - 1]]] as const) {
          if (bi === bj && Math.hypot(pi.x - pj.x, pi.y - pj.y) < MEET) found.meeting += 1
        }
      }
    }
  })
  return found
}

// Rounds go on while one is a clear gain, because the lines the app routes by itself settle again once some ends are stored. Then a second Tidy has nothing to do.
export async function tidyEnds(lines: TidyLine[], boxes: Record<string, Rect>): Promise<Ends> {
  const turn = turns()
  let all: Ends = {}
  let current = lines
  for (let i = 0; i < ROUNDS; i++) {
    const ends = await round(current, boxes, turn)
    if (Object.keys(ends).length === 0) break
    all = { ...all, ...ends }
    current = current.map((l) => ({ ...l, fromAnchor: l.fromAnchor ?? ends[l.id]?.drawnFrom, toAnchor: l.toAnchor ?? ends[l.id]?.drawnTo }))
  }
  return all
}
