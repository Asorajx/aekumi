import type { Anchor } from '../../shared/schema'
import { onGrid } from '../../shared/grid'
import type { Point } from './anchors'


/* =========================
   Bends
   ========================= */

type Side = Anchor['side']

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const level = (side: Side) => side === 'left' || side === 'right'

// The corners of a line that goes through the bends it was given, in order. With right angles, every part is level or upright: it leaves
// its box the way the side faces, turns at every bend, and arrives the way the side of the other box faces. Without them it is straight
// from point to point.
export function routeThrough(start: Point, startSide: Side, bends: Point[], end: Point, endSide: Side, elbow: boolean): Point[] {
  if (!elbow) return [start, ...bends, end].filter((p, i, all) => i === 0 || !same(p, all[i - 1]))
  const route = [start]
  let at = start
  let along: 'x' | 'y' = level(startSide) ? 'x' : 'y'
  // Goes to a point, level or upright first as `along` says, and says which way the last part ran.
  const go = (to: Point) => {
    const dx = to.x - at.x
    const dy = to.y - at.y
    if (dx === 0 && dy === 0) return
    let arrived: 'x' | 'y' = dy === 0 ? 'x' : dx === 0 ? 'y' : along === 'x' ? 'y' : 'x'
    if (dx !== 0 && dy !== 0) route.push(along === 'x' ? { x: to.x, y: at.y } : { x: at.x, y: to.y })
    else arrived = dy === 0 ? 'x' : 'y'
    route.push(to)
    at = to
    along = arrived === 'x' ? 'y' : 'x'
  }
  for (const b of bends) go(b)
  const last: 'x' | 'y' = level(endSide) ? 'x' : 'y'
  const dx = end.x - at.x
  const dy = end.y - at.y
  if (dx !== 0 && dy !== 0) {
    // Two parts when the first can be the other way to the last, and three when it would run on from the part before.
    if (along === last) {
      const middle = onGrid(last === 'x' ? (at.x + end.x) / 2 : (at.y + end.y) / 2)
      route.push(last === 'x' ? { x: middle, y: at.y } : { x: at.x, y: middle }, last === 'x' ? { x: middle, y: end.y } : { x: end.x, y: middle })
    } else route.push(last === 'x' ? { x: at.x, y: end.y } : { x: end.x, y: at.y })
  }
  route.push(end)
  // A corner that is in line with the two next to it is not a corner, unless it is a bend.
  return route.filter((p, i) => {
    if (i === 0 || i === route.length - 1) return !(i > 0 && same(p, route[i - 1]))
    if (same(p, route[i - 1])) return false
    if (bends.some((b) => same(b, p))) return true
    const a = route[i - 1]
    const c = route[i + 1]
    return (p.x - a.x) * (c.y - p.y) !== (p.y - a.y) * (c.x - p.x)
  })
}

// The bends to draw a handle on, and a handle a quarter of the way along every part of the line that adds a bend there. It is not in the middle,
// which is where a part of a line is grabbed to move it. An added bend goes into the list at the place the line reaches it.
export function bendHandles(route: Point[], bends: Point[]): { points: (Point & { index: number })[]; adds: (Point & { index: number })[] } {
  let next = 0
  const seen: number[] = []
  const found = route.map((p) => {
    if (next < bends.length && same(p, bends[next])) seen.push(next++)
    return next
  })
  return {
    points: bends.map((b, index) => ({ ...b, index })),
    adds: route.slice(1).map((q, i) => ({ x: route[i].x + (q.x - route[i].x) / 4, y: route[i].y + (q.y - route[i].y) / 4, index: found[i] })),
  }
}

// Takes out the bends that are in line with the point before and after them, so a bend dragged back into line goes.
export function tidyBends(bends: Point[], ends: { start: Point; end: Point }): Point[] {
  const kept = [...bends]
  for (let i = 0; i < kept.length; ) {
    const a = i === 0 ? ends.start : kept[i - 1]
    const c = i === kept.length - 1 ? ends.end : kept[i + 1]
    const p = kept[i]
    if ((p.x - a.x) * (c.y - p.y) === (p.y - a.y) * (c.x - p.x) && Math.min(a.x, c.x) <= p.x && p.x <= Math.max(a.x, c.x) && Math.min(a.y, c.y) <= p.y && p.y <= Math.max(a.y, c.y)) kept.splice(i, 1)
    else i++
  }
  return kept
}
