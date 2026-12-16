import { getSmoothStepPath, Position } from '@xyflow/react'
import type { Anchor, LineLook } from '../../shared/schema'
import { endpoints, pointOn } from './anchors'
import { routeThrough } from './bends'
import type { Point, Rect } from './anchors'
import { OUTER, pathCorners } from './elbow'
import { lineOf } from './lineStyle'
import type { DrawnLine } from './lineStyle'


/* =========================
   Lines that stay put
   ========================= */

const POSITION = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left }

// How close a line may run along the edge of a box, or along another line, before it counts as in the way.
const TOUCH = 2

type Ends = Pick<LineLook, 'drawnFrom' | 'drawnTo'>

// The corners of an elbow line, or the two ends of a straight one, between two boxes, with the anchors it has. How far along the bend is, and how far out
// the outer part goes, are the line's own, if it was given them.
export function routeBetween(from: Rect, to: Rect, fromAnchor: Anchor | null, toAnchor: Anchor | null, elbow: boolean, at?: number, out?: number, bends?: Point[]): Point[] {
  if (bends?.length) {
    // An end that was not placed by hand faces the bend next to it, not the other box.
    const spot = (p: Point): Rect => ({ x: p.x, y: p.y, width: 0, height: 0 })
    const a = endpoints(from, spot(bends[0]), fromAnchor, null).from
    const b = endpoints(spot(bends[bends.length - 1]), to, null, toAnchor).to
    return routeThrough(pointOn(from, a), a.side, bends, pointOn(to, b), b.side, elbow)
  }
  const ends = endpoints(from, to, fromAnchor, toAnchor)
  const start = pointOn(from, ends.from)
  const end = pointOn(to, ends.to)
  if (!elbow) return [start, end]
  const [path] = getSmoothStepPath({
    sourceX: start.x,
    sourceY: start.y,
    sourcePosition: POSITION[ends.from.side],
    targetX: end.x,
    targetY: end.y,
    targetPosition: POSITION[ends.to.side],
    borderRadius: 3,
    offset: out ?? OUTER,
    stepPosition: at ?? 0.5,
  })
  return [start, ...pathCorners(path), end]
}

// The corners of a line, from one box to the other, with the ends each side has now.
function routeOf(line: DrawnLine, boxes: Record<string, Rect>, fromAnchor?: Anchor | null, toAnchor?: Anchor | null): Point[] {
  return routeBetween(boxes[line.from], boxes[line.to], fromAnchor ?? null, toAnchor ?? null, lineOf(line).elbow, line.elbowAt, line.elbowOut, line.bends)
}

const parts = (route: Point[]) => route.slice(1).map((p, i) => [route[i], p] as const)

// Whether a line goes through the inside of a box. Running along its edge, or stopping at it, does not count.
export function crossesBox(route: Point[], box: Rect): boolean {
  const left = box.x + TOUCH
  const right = box.x + box.width - TOUCH
  const top = box.y + TOUCH
  const bottom = box.y + box.height - TOUCH
  return parts(route).some(([a, b]) => {
    let low = 0
    let high = 1
    const clip = (move: number, edge: number) => {
      if (move === 0) return edge >= 0
      const t = edge / move
      if (move < 0) low = Math.max(low, t)
      else high = Math.min(high, t)
      return low <= high
    }
    const dx = b.x - a.x
    const dy = b.y - a.y
    return clip(-dx, a.x - left) && clip(dx, right - a.x) && clip(-dy, a.y - top) && clip(dy, bottom - a.y) && low < high
  })
}

// Whether two lines lie on top of each other for part of their way. Lines that only cross do not.
export function runsAlong(one: Point[], other: Point[]): boolean {
  return parts(one).some(([a, b]) =>
    parts(other).some(([c, d]) => {
      const level = a.y === b.y && c.y === d.y && Math.abs(a.y - c.y) < TOUCH
      const upright = a.x === b.x && c.x === d.x && Math.abs(a.x - c.x) < TOUCH
      if (level) return Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > TOUCH
      if (upright) return Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > TOUCH
      return false
    }),
  )
}

// When boxes are moved, the lines on them keep the sides they had, so they do not jump about with every move. A line
// only lets go of them, and chooses new sides that face the other box, when it would go through another box or lie
// on top of another line. A frame, such as a system boundary, is a box that lines may pass through. This gives the ends to
// save for each line that has changed.
export function keepEnds(before: Record<string, Rect>, after: Record<string, Rect>, moved: Set<string>, lines: DrawnLine[], frames: Set<string> = new Set()): Record<string, Ends> {
  const result: Record<string, Ends> = {}
  const others = (line: DrawnLine) => lines.filter((l) => l.id !== line.id && l.from !== l.to && after[l.from] && after[l.to])
  for (const line of lines) {
    if (line.from === line.to || line.bends?.length) continue // A line from a box to itself goes with the box, and a line with bends is kept as it was put.
    if (!(moved.has(line.from) || moved.has(line.to)) || !before[line.from] || !before[line.to] || !after[line.from] || !after[line.to]) continue
    const was = endpoints(before[line.from], before[line.to], line.fromAnchor ?? line.drawnFrom ?? null, line.toAnchor ?? line.drawnTo ?? null)
    const kept: Ends = { drawnFrom: line.drawnFrom ?? was.from, drawnTo: line.drawnTo ?? was.to }
    const route = routeOf(line, after, line.fromAnchor ?? kept.drawnFrom, line.toAnchor ?? kept.drawnTo)
    const inTheWay =
      Object.entries(after).some(([id, box]) => !frames.has(id) && crossesBox(route, box)) ||
      others(line).some((l) => runsAlong(route, routeOf(l, after, l.fromAnchor ?? l.drawnFrom, l.toAnchor ?? l.drawnTo)))
    const chosen: Ends = inTheWay ? { drawnFrom: undefined, drawnTo: undefined } : kept
    if (JSON.stringify(chosen) !== JSON.stringify({ drawnFrom: line.drawnFrom, drawnTo: line.drawnTo })) result[line.id] = chosen
  }
  return result
}
