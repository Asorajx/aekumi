import { describe, expect, it } from 'vitest'
import { bendHandles, routeThrough, tidyBends } from '../../../../frontend/modeling/bends'


/* =========================
   Route through bends
   ========================= */

const slanted = (route: { x: number; y: number }[]) => route.slice(1).some((p, i) => p.x !== route[i].x && p.y !== route[i].y)
const has = (route: { x: number; y: number }[], p: { x: number; y: number }) => route.some((q) => q.x === p.x && q.y === p.y)

describe('routeThrough: a line with right angles', () => {
  it('goes through every bend, with only level and upright parts', () => {
    const bends = [{ x: 200, y: 100 }, { x: 200, y: 300 }]
    const route = routeThrough({ x: 100, y: 50 }, 'right', bends, { x: 400, y: 340 }, 'left', true)
    expect(slanted(route)).toBe(false)
    for (const b of bends) expect(has(route, b)).toBe(true)
    expect(route[0]).toEqual({ x: 100, y: 50 })
    expect(route[route.length - 1]).toEqual({ x: 400, y: 340 })
  })

  it('leaves a box the way its side faces, and arrives the way its side faces', () => {
    const route = routeThrough({ x: 100, y: 50 }, 'right', [{ x: 300, y: 200 }], { x: 300, y: 400 }, 'top', true)
    expect(route[1].y).toBe(50)
    expect(route[route.length - 2].x).toBe(300)
  })

  it('has a corner at a bend that is not in line with its neighbours', () => {
    const route = routeThrough({ x: 0, y: 0 }, 'right', [{ x: 100, y: 100 }], { x: 200, y: 0 }, 'left', true)
    expect(slanted(route)).toBe(false)
    expect(has(route, { x: 100, y: 100 })).toBe(true)
  })

  it('is the plain route when there are no bends', () => {
    const route = routeThrough({ x: 0, y: 0 }, 'right', [], { x: 100, y: 0 }, 'left', true)
    expect(route).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }])
  })
})

describe('routeThrough: a straight line', () => {
  it('goes from point to point', () => {
    const route = routeThrough({ x: 0, y: 0 }, 'right', [{ x: 50, y: 80 }], { x: 100, y: 0 }, 'left', false)
    expect(route).toEqual([{ x: 0, y: 0 }, { x: 50, y: 80 }, { x: 100, y: 0 }])
  })
})


/* =========================
   Handles and tidying
   ========================= */

describe('bendHandles', () => {
  it('gives each bend, and a place to add one on every part, with where it would go in the list', () => {
    const bends = [{ x: 100, y: 0 }]
    const route = routeThrough({ x: 0, y: 0 }, 'right', bends, { x: 100, y: 100 }, 'top', true)
    const h = bendHandles(route, bends)
    expect(h.points).toEqual([{ x: 100, y: 0, index: 0 }])
    expect(h.adds.map((a) => a.index)).toEqual([0, 1])
    expect(h.adds[0]).toMatchObject({ x: 25, y: 0 })
    expect(h.adds[1]).toMatchObject({ x: 100, y: 25 })
  })
})

describe('tidyBends', () => {
  it('drops a bend that is in line with the points either side of it', () => {
    const ends = { start: { x: 0, y: 0 }, end: { x: 300, y: 0 } }
    expect(tidyBends([{ x: 100, y: 0 }, { x: 200, y: 0 }], ends)).toEqual([])
    expect(tidyBends([{ x: 100, y: 0 }, { x: 200, y: 50 }], ends)).toEqual([{ x: 100, y: 0 }, { x: 200, y: 50 }])
  })

  it('keeps a bend that turns the line', () => {
    const ends = { start: { x: 0, y: 0 }, end: { x: 300, y: 300 } }
    expect(tidyBends([{ x: 300, y: 0 }], ends)).toEqual([{ x: 300, y: 0 }])
  })
})
