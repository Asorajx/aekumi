import { describe, expect, it } from 'vitest'
import { alignGuides } from '../../../shared/wireframe'


const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })


/* =========================
   Alignment guides
   ========================= */

describe('alignGuides', () => {
  const other = { id: 'o', ...rect(200, 100, 100, 50) }

  it('snaps a box whose left edge is near the left edge of another, and says where the line is', () => {
    const g = alignGuides(rect(203, 300, 80, 40), [other], 6)
    expect(g.x).toBe(200)
    expect(g.guides.x).toEqual([200])
  })

  it('snaps centres to centres', () => {
    const g = alignGuides(rect(213, 300, 80, 40), [other], 6)
    expect(g.x).toBe(210)
    expect(g.guides.x).toEqual([250])
  })

  it('snaps the top and bottom edges as well, each way on its own', () => {
    const g = alignGuides(rect(500, 108, 80, 40), [other], 6)
    expect(g.x).toBe(500)
    expect(g.y).toBe(110)
    expect(g.guides.y).toEqual([150])
    expect(g.guides.x).toEqual([])
  })

  it('leaves a box alone that is further away than the distance asked for', () => {
    const g = alignGuides(rect(220, 300, 80, 40), [other], 6)
    expect(g.x).toBe(220)
    expect(g.guides.x).toEqual([300])
  })

  it('never lands off the grid, so an edge that is not on it is not used', () => {
    const odd = { id: 'o', ...rect(203, 100, 100, 50) }
    expect(alignGuides(rect(205, 300, 80, 40), [odd], 6).x).toBe(205)
  })

  it('does nothing with nothing to line up with', () => {
    expect(alignGuides(rect(33, 44, 80, 40), [], 6)).toEqual({ x: 33, y: 44, guides: { x: [], y: [] }, gaps: [] })
  })
})


/* =========================
   Equal gaps
   ========================= */

describe('alignGuides with equal gaps', () => {
  const left = { id: 'l', ...rect(0, 100, 100, 50) }
  const right = { id: 'r', ...rect(300, 100, 100, 50) }

  it('puts a box in the middle of the gap between two boxes, and marks both gaps', () => {
    const g = alignGuides(rect(153, 110, 100, 30), [left, right], 6)
    expect(g.x).toBe(150)
    expect(g.gaps).toEqual([{ x: 100, y: 125, width: 50, height: 0 }, { x: 250, y: 125, width: 50, height: 0 }])
  })

  it('keeps the gap that two boxes already have when a box is put next to them', () => {
    const a = { id: 'a', ...rect(0, 100, 50, 50) }
    const b = { id: 'b', ...rect(100, 100, 50, 50) }
    const g = alignGuides(rect(203, 110, 50, 30), [a, b], 6)
    expect(g.x).toBe(200)
    expect(g.gaps).toHaveLength(2)
  })

  it('works up and down as well', () => {
    const top = { id: 't', ...rect(100, 0, 50, 100) }
    const bottom = { id: 'b', ...rect(100, 300, 50, 100) }
    const g = alignGuides(rect(100, 153, 40, 100), [top, bottom], 6)
    expect(g.y).toBe(150)
    expect(g.gaps).toEqual([{ x: 120, y: 100, width: 0, height: 50 }, { x: 120, y: 250, width: 0, height: 50 }])
  })

  it('does nothing when the box is not near an equal gap, or the middle is off the grid', () => {
    expect(alignGuides(rect(170, 110, 100, 30), [left, right], 6).gaps).toEqual([])
    const odd = alignGuides(rect(153, 110, 101, 30), [left, right], 6)
    expect(odd.x).toBe(153)
    expect(odd.gaps).toEqual([])
  })

  it('ignores boxes that are not in the same row', () => {
    const far = { id: 'f', ...rect(300, 400, 100, 50) }
    expect(alignGuides(rect(153, 110, 100, 30), [left, far], 6).gaps).toEqual([])
  })

  it('leaves an edge that lines up alone', () => {
    const g = alignGuides(rect(103, 110, 100, 30), [left, right], 6)
    expect(g.guides.x.length).toBeGreaterThan(0)
    expect(g.gaps).toEqual([])
  })
})
