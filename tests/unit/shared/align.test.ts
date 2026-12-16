import { describe, expect, it } from 'vitest'
import { align, distribute, distributeBoth } from '../../../shared/align'
import type { Box } from '../../../shared/align'


/* =========================
   Align and distribute
   ========================= */

// Three boxes of different sizes, none in line with another.
const boxes: Box[] = [
  { id: 'a', x: 100, y: 200, width: 160, height: 80 },
  { id: 'b', x: 340, y: 120, width: 240, height: 120 },
  { id: 'c', x: 220, y: 360, width: 120, height: 60 },
]

const at = (moves: { id: string; x: number; y: number }[], id: string) => moves.find((m) => m.id === id)!

describe('align', () => {
  it('lines the left edges up with the leftmost box', () => {
    const moves = align(boxes, 'left')
    expect(moves.map((m) => m.x)).toEqual([100, 100, 100])
    expect(moves.map((m) => m.y)).toEqual([200, 120, 360]) // The other direction is left alone.
  })

  it('lines the right edges up with the rightmost edge, using each box width', () => {
    const moves = align(boxes, 'right')
    for (const box of boxes) expect(at(moves, box.id).x + box.width).toBe(580)
  })

  it('puts the centres on the middle of the space the boxes cover', () => {
    const moves = align(boxes, 'centre')
    for (const box of boxes) expect(at(moves, box.id).x + box.width / 2).toBe(340) // Between 100 and 580.
  })

  it('lines the top edges up with the highest box', () => {
    expect(align(boxes, 'top').map((m) => m.y)).toEqual([120, 120, 120])
  })

  it('lines the bottom edges up with the lowest edge, using each box height', () => {
    const moves = align(boxes, 'bottom')
    for (const box of boxes) expect(at(moves, box.id).y + box.height).toBe(420)
  })

  it('puts the middles on the middle of the space the boxes cover', () => {
    const moves = align(boxes, 'middle')
    for (const box of boxes) expect(at(moves, box.id).y + box.height / 2).toBe(270) // Between 120 and 420.
  })

  it('keeps every position on the grid, within half a step of the exact one', () => {
    const odd: Box[] = [
      { id: 'a', x: 100, y: 100, width: 171.8, height: 91 },
      { id: 'b', x: 400, y: 300, width: 133, height: 57 },
    ]
    for (const how of ['left', 'centre', 'right', 'top', 'middle', 'bottom'] as const)
      for (const m of align(odd, how)) {
        expect(m.x % 10).toBe(0)
        expect(m.y % 10).toBe(0)
      }
    const right = align(odd, 'right')
    expect(Math.abs(right[0].x + 171.8 - (right[1].x + 133))).toBeLessThanOrEqual(5)
  })

  it('does not change the input', () => {
    const before = structuredClone(boxes)
    align(boxes, 'right')
    expect(boxes).toEqual(before)
  })
})

describe('distributeBoth', () => {
  it('spreads along one direction and then the other, in one set of moves', () => {
    const grid: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 10, width: 100, height: 50 },
      { id: 'c', x: 500, y: 20, width: 100, height: 50 },
      { id: 'd', x: 0, y: 120, width: 100, height: 50 },
      { id: 'e', x: 140, y: 130, width: 100, height: 50 },
      { id: 'f', x: 500, y: 140, width: 100, height: 50 },
      { id: 'g', x: 0, y: 500, width: 100, height: 50 },
      { id: 'h', x: 130, y: 510, width: 100, height: 50 },
      { id: 'i', x: 500, y: 520, width: 100, height: 50 },
    ]
    const moves = distributeBoth(grid)
    expect(moves.map((m) => m.id)).toEqual(grid.map((b) => b.id))
    expect(at(moves, 'b').x).toBe(250) // Each row has the same gaps across.
    expect(at(moves, 'e').x).toBe(250)
    expect(at(moves, 'd').y).toBeGreaterThan(at(moves, 'a').y + 50) // And each column has the same gaps down.
    expect(at(moves, 'e').y - (at(moves, 'b').y + 50)).toBeCloseTo(at(moves, 'h').y - (at(moves, 'e').y + 50), -1)
  })
})

describe('distribute', () => {
  it('makes the gaps between boxes equal, keeping the first and last where they are', () => {
    const row: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 150, y: 10, width: 200, height: 50 },
      { id: 'c', x: 400, y: 20, width: 50, height: 50 },
      { id: 'd', x: 900, y: 30, width: 100, height: 50 },
    ]
    const moves = distribute(row, 'horizontal')
    expect(at(moves, 'a').x).toBe(0)
    expect(at(moves, 'd').x).toBe(900)
    // 1000 across, 450 of boxes, so three gaps of 183.33, which lands on the grid at steps of 10.
    const gaps = [at(moves, 'b').x - 100, at(moves, 'c').x - (at(moves, 'b').x + 200), 900 - (at(moves, 'c').x + 50)]
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(10)
    expect(moves.map((m) => m.y)).toEqual([0, 10, 20, 30]) // The other direction is left alone.
  })

  it('gives exactly equal gaps when the sizes allow it', () => {
    const row: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 0, width: 100, height: 50 },
      { id: 'c', x: 500, y: 0, width: 100, height: 50 },
    ]
    const moves = distribute(row, 'horizontal')
    expect(at(moves, 'b').x).toBe(250) // 600 across, 300 of boxes, two gaps of 150.
  })

  it('works from the order the boxes lie in, not the order they are given', () => {
    const row: Box[] = [
      { id: 'c', x: 500, y: 0, width: 100, height: 50 },
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 0, width: 100, height: 50 },
    ]
    expect(at(distribute(row, 'horizontal'), 'b').x).toBe(250)
  })

  it('distributes downwards by height', () => {
    const column: Box[] = [
      { id: 'a', x: 0, y: 0, width: 50, height: 100 },
      { id: 'b', x: 10, y: 120, width: 50, height: 100 },
      { id: 'c', x: 20, y: 500, width: 50, height: 100 },
    ]
    const moves = distribute(column, 'vertical')
    expect(at(moves, 'b').y).toBe(250)
    expect(moves.map((m) => m.x)).toEqual([0, 10, 20])
  })

  it('spreads each row on its own when boxes from several rows are picked', () => {
    const rows: Box[] = [
      { id: 'a', x: 0, y: 0, width: 200, height: 50 },
      { id: 'b', x: 150, y: 0, width: 200, height: 50 },
      { id: 'c', x: 500, y: 0, width: 200, height: 50 },
      { id: 'd', x: 100, y: 300, width: 200, height: 50 },
      { id: 'e', x: 150, y: 300, width: 200, height: 50 },
      { id: 'f', x: 700, y: 300, width: 200, height: 50 },
      { id: 'g', x: 300, y: 600, width: 200, height: 50 },
    ]
    const moves = distribute(rows, 'horizontal')
    // The seven boxes are 1400 wide and only 900 apart, so they cannot go in one line.
    expect(at(moves, 'b').x).toBe(250) // 700 across, two gaps of 50, from the first row alone.
    expect(at(moves, 'e').x).toBe(400) // 800 across, two gaps of 100, from the second row alone.
    expect(at(moves, 'g').x).toBe(300) // A row of one is left as it is.
  })

  it('spreads boxes that are not in one row in a single line when they fit in one', () => {
    const steps: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 200, width: 100, height: 50 },
      { id: 'c', x: 500, y: 400, width: 100, height: 50 },
    ]
    expect(at(distribute(steps, 'horizontal'), 'b').x).toBe(250)
  })

  it('does not put boxes over each other when the row has no room for the gaps', () => {
    const crowded: Box[] = [
      { id: 'a', x: 0, y: 0, width: 200, height: 50 },
      { id: 'b', x: 50, y: 0, width: 200, height: 50 },
      { id: 'c', x: 100, y: 0, width: 200, height: 50 },
    ]
    const moves = distribute(crowded, 'horizontal')
    expect(at(moves, 'b').x).toBeGreaterThanOrEqual(at(moves, 'a').x + 200)
    expect(at(moves, 'c').x).toBeGreaterThanOrEqual(at(moves, 'b').x + 200)
  })

  it('stops a box beside a box that is not picked, and not on it', () => {
    const row: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 0, width: 100, height: 50 },
      { id: 'c', x: 500, y: 0, width: 100, height: 50 },
    ]
    // Spread evenly, b would be at 250 and lie over this box, which it was not near before.
    const other: Box = { id: 'x', x: 283, y: 10, width: 61, height: 30 } // Not on the grid, so rounding must go away from it.
    const moves = distribute(row, 'horizontal', [other])
    const b = at(moves, 'b').x
    expect(b + 100 + 40 <= other.x || b >= other.x + other.width + 40).toBe(true)
    expect(at(moves, 'a').x).toBe(0)
    expect(at(moves, 'c').x).toBe(500)
  })

  it('leaves at least the gap that Arrange leaves, even when the boxes cannot fit', () => {
    const crowded: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 60 },
      { id: 'b', x: 60, y: 0, width: 100, height: 60 },
      { id: 'c', x: 120, y: 0, width: 100, height: 60 },
    ]
    const moves = distribute(crowded, 'horizontal')
    expect(at(moves, 'a').x).toBe(0)
    expect(at(moves, 'b').x).toBe(140)
    expect(at(moves, 'c').x).toBe(280)
  })

  it('keeps a box that moves clear of a box it was not near by the same gap', () => {
    const boxes: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 100 },
      { id: 'b', x: 0, y: 120, width: 100, height: 100 },
      { id: 'c', x: 0, y: 500, width: 100, height: 100 },
    ]
    const near: Box = { id: 'n', x: 0, y: 290, width: 100, height: 100 }
    const y = at(distribute(boxes, 'vertical', [near]), 'b').y
    expect(y + 100 + 40 <= 290 || 290 + 100 + 40 <= y).toBe(true)
  })

  it('moves a picked box on when it is left nearer than the gap to one before it', () => {
    const boxes: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 60 },
      { id: 'b', x: 300, y: 0, width: 100, height: 60 },
      { id: 'c', x: 600, y: 0, width: 100, height: 60 },
      { id: 'd', x: 110, y: 80, width: 100, height: 60 }, // In a row of its own, only 20 under a and 10 beside it.
    ]
    const moves = distribute(boxes, 'horizontal')
    expect(at(moves, 'd').x).toBeGreaterThanOrEqual(140)
  })

  it('does not move boxes apart when fewer than three are picked', () => {
    const boxes: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 60 },
      { id: 'd', x: 110, y: 80, width: 100, height: 60 },
    ]
    expect(distribute(boxes, 'horizontal')).toEqual([{ id: 'a', x: 0, y: 0 }, { id: 'd', x: 110, y: 80 }])
  })

  it('keeps boxes of different rows off each other', () => {
    const boxes: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 100 },
      { id: 'b', x: 0, y: 120, width: 100, height: 100 },
      { id: 'c', x: 0, y: 500, width: 100, height: 100 },
      { id: 'd', x: 90, y: 320, width: 100, height: 100 },
    ]
    // d is in a column of its own. Spread, b goes to 250 and d stays, but b (x 0 to 100) and d (x 90 to 190) would then lie over each other.
    const moves = distribute(boxes, 'vertical')
    const b = at(moves, 'b').y
    const d = at(moves, 'd').y
    expect(b + 100 <= d || d + 100 <= b).toBe(true)
  })

  it('does not move a box off a box that it already lay over', () => {
    const row: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 250, y: 0, width: 100, height: 50 },
      { id: 'c', x: 500, y: 0, width: 100, height: 50 },
    ]
    expect(at(distribute(row, 'horizontal', [{ id: 'x', x: 260, y: 10, width: 60, height: 30 }]), 'b').x).toBe(250)
  })

  it('ignores a box that is not picked when it is in another row', () => {
    const row: Box[] = [
      { id: 'a', x: 0, y: 0, width: 100, height: 50 },
      { id: 'b', x: 120, y: 0, width: 100, height: 50 },
      { id: 'c', x: 500, y: 0, width: 100, height: 50 },
    ]
    expect(at(distribute(row, 'horizontal', [{ id: 'x', x: 230, y: 200, width: 60, height: 30 }]), 'b').x).toBe(250)
  })

  it('keeps two columns apart when a wide box lies across both of them', () => {
    const columns: Box[] = [
      { id: 'a1', x: 0, y: 0, width: 100, height: 100 },
      { id: 'a2', x: 0, y: 120, width: 100, height: 100 },
      { id: 'a3', x: 0, y: 500, width: 100, height: 100 },
      { id: 'b1', x: 300, y: 0, width: 100, height: 100 },
      { id: 'b2', x: 300, y: 330, width: 100, height: 100 },
      { id: 'b3', x: 300, y: 500, width: 100, height: 100 },
      { id: 'wide', x: 50, y: 1000, width: 300, height: 100 },
    ]
    const moves = distribute(columns, 'vertical')
    expect(at(moves, 'a2').y).toBe(250) // 600 down, 300 of boxes, two gaps of 150.
    expect(at(moves, 'b2').y).toBe(250)
    expect(at(moves, 'wide').y).toBe(1000)
  })

  it('needs three boxes, and leaves fewer as they are', () => {
    expect(distribute(boxes.slice(0, 2), 'horizontal').map((m) => [m.x, m.y])).toEqual([[100, 200], [340, 120]])
  })
})
