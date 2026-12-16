import { onGrid, STEP } from './grid'
import { BOX_GAP } from './layout'


/* =========================
   Align and distribute
   ========================= */

// A box as it is drawn: where it is, and the size it has.
export type Box = { id: string; x: number; y: number; width: number; height: number }
export type Move = { id: string; x: number; y: number }
export type Alignment = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom'

// Positions are saved on the grid, so a box whose size is not a whole number of steps can end up half a step from where its edge or
// centre should be.

// Where each box goes to line up with the others. The size of each box is used, so edges and centres line up, and not just corners.
export function align(boxes: Box[], how: Alignment): Move[] {
  const left = Math.min(...boxes.map((b) => b.x))
  const right = Math.max(...boxes.map((b) => b.x + b.width))
  const top = Math.min(...boxes.map((b) => b.y))
  const bottom = Math.max(...boxes.map((b) => b.y + b.height))
  return boxes.map((b) => {
    if (how === 'left') return { id: b.id, x: onGrid(left), y: b.y }
    if (how === 'right') return { id: b.id, x: onGrid(right - b.width), y: b.y }
    if (how === 'centre') return { id: b.id, x: onGrid((left + right) / 2 - b.width / 2), y: b.y }
    if (how === 'top') return { id: b.id, x: b.x, y: onGrid(top) }
    if (how === 'bottom') return { id: b.id, x: b.x, y: onGrid(bottom - b.height) }
    return { id: b.id, x: b.x, y: onGrid((top + bottom) / 2 - b.height / 2) }
  })
}

// How far from the middle of the first box of a row another box's middle may be, as a share of the smaller of the two boxes.
const ROW_REACH = 0.75

// Where each box goes to leave the same gap between one box and the next. The first and last box stay where they are, and the boxes are
// taken in the order they lie in. When three or more of the boxes share a row (or a column, going down), as when a whole diagram is picked,
// each row is spread on its own, so the rows do not run into one line. A row of fewer than three is then left as it is. Boxes that share no
// row are spread in one line. The gap is never less than the one Arrange leaves, so a row too crowded for that runs past where its last box was.
// A box that would land within that gap of another box, picked or not, stops that far from it instead, unless it already was.
export function distribute(boxes: Box[], direction: 'horizontal' | 'vertical', others: Box[] = []): Move[] {
  const across = direction === 'horizontal'
  const start = (b: Box) => (across ? b.x : b.y)
  const size = (b: Box) => (across ? b.width : b.height)
  const other = (b: Box) => (across ? b.y : b.x)
  const otherSize = (b: Box) => (across ? b.height : b.width)
  const places = new Map(boxes.map((b) => [b.id, start(b)]))
  // The gap that the boxes would have in a line, and the boxes put in a line with it.
  const gapOf = (row: Box[]) => {
    const order = [...row].sort((a, b) => start(a) - start(b))
    const last = order[order.length - 1]
    return { order, gap: (start(last) + size(last) - start(order[0]) - order.reduce((sum, b) => sum + size(b), 0)) / (order.length - 1) }
  }
  const spread = (row: Box[]) => {
    const { order, gap } = gapOf(row)
    let next = start(order[0])
    for (const b of order) {
      places.set(b.id, onGrid(next))
      next += size(b) + Math.max(BOX_GAP, gap)
    }
  }
  // A row is boxes whose middles, in the other direction, lie close to the middle of its first box. Going from the first box and not from each
  // box to the next stops a row from growing along a chain of boxes that overlap.
  const middle = (b: Box) => other(b) + otherSize(b) / 2
  const rows: Box[][] = []
  for (const b of [...boxes].sort((a, c) => middle(a) - middle(c))) {
    const row = rows[rows.length - 1]
    if (row && middle(b) - middle(row[0]) <= ROW_REACH * Math.min(otherSize(row[0]), otherSize(b))) row.push(b)
    else rows.push([b])
  }
  const spreadAny = rows.some((r) => r.length >= 3) || boxes.length >= 3
  if (rows.some((r) => r.length >= 3)) for (const row of rows.filter((r) => r.length >= 3)) spread(row)
  else if (boxes.length >= 3) spread(boxes)
  // A box that moved onto a box that is not picked, or onto one that was placed before it, goes to the nearer side of it.
  // The boxes that stay where they are count as already placed.
  const taken: Box[] = boxes.filter((b) => places.get(b.id) === start(b))
  const was = new Map(boxes.map((b) => [b.id, b]))
  const rect = (b: Box, at: number): Box => (across ? { ...b, x: at } : { ...b, y: at })
  // Boxes lie on each other when they are closer than the gap that is kept between boxes.
  const lie = (a: Box, c: Box) => a.x - BOX_GAP < c.x + c.width && c.x - BOX_GAP < a.x + a.width && a.y - BOX_GAP < c.y + c.height && c.y - BOX_GAP < a.y + a.height
  for (const b of boxes.filter((x) => places.get(x.id) !== start(x)).sort((a, c) => places.get(a.id)! - places.get(c.id)!)) {
    let at = places.get(b.id)!
    const lying = [...others, ...taken].filter((o) => lie(rect(b, at), o) && !lie(b, was.get(o.id) ?? o))
    if (lying.length) {
      const before = Math.min(...lying.map(start)) - size(b) - BOX_GAP
      const after = Math.max(...lying.map((o) => start(o) + size(o))) + BOX_GAP
      // Rounded away from the box, so the grid does not put it back over it.
      at = Math.abs(before - at) <= Math.abs(after - at) ? Math.floor(before / STEP) * STEP : Math.ceil(after / STEP) * STEP
    }
    places.set(b.id, at)
    taken.push(rect(b, at))
  }
  // No two boxes are left nearer than that gap, so there is room between them for lines and names. A box that is too near one before it, or near a
  // box that is not picked, moves on past it, and so on along the row.
  if (spreadAny) {
    const order = [...boxes].sort((a, c) => places.get(a.id)! - places.get(c.id)! || a.id.localeCompare(c.id))
    for (let pass = 0; pass < order.length; pass += 1) {
      let moved = false
      order.forEach((b, i) => {
        for (const o of [...others.filter((x) => start(x) < places.get(b.id)!), ...order.slice(0, i).map((x) => rect(x, places.get(x.id)!))]) {
          if (!lie(rect(b, places.get(b.id)!), o)) continue
          places.set(b.id, Math.ceil((start(o) + size(o) + BOX_GAP) / STEP) * STEP)
          moved = true
        }
      })
      if (!moved) break
    }
  }
  return boxes.map((b) => (across ? { id: b.id, x: places.get(b.id)!, y: b.y } : { id: b.id, x: b.x, y: places.get(b.id)! }))
}

// Distribute across and then down, as one set of moves. The down step works from the places the across step gave.
export function distributeBoth(boxes: Box[], others: Box[] = []): Move[] {
  const across = distribute(boxes, 'horizontal', others)
  const moved = boxes.map((b) => ({ ...b, x: across.find((m) => m.id === b.id)!.x }))
  return distribute(moved, 'vertical', others)
}
