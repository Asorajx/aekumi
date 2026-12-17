import { describe, expect, it } from 'vitest'
import { alongRoute, clearShare, endTextPlaces, fractionAlong, placeLabels } from '../../../../frontend/modeling/labelPlace'


/* =========================
   Where the name of a line is written
   ========================= */

const size = { width: 80, height: 16 }
const line = (id: string, ...points: [number, number][]) => ({ id, route: points.map(([x, y]) => ({ x, y })), size })
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })
const covers = (at: { x: number; y: number }, b: ReturnType<typeof box>) =>
  at.x - 40 < b.x + b.width && b.x < at.x + 40 && at.y - 8 < b.y + b.height && b.y < at.y + 8

describe('placeLabels', () => {
  it('writes the name on the middle of the line when nothing is there', () => {
    expect(placeLabels([line('a', [0, 0], [400, 0])], []).a).toEqual({ x: 200, y: 0 })
  })

  it('moves the name along the line, off a box that is on the middle', () => {
    const middle = box(180, -20, 40, 40)
    const at = placeLabels([line('a', [0, 0], [400, 0])], [middle]).a
    expect(covers(at, middle)).toBe(false)
    expect(at.y).toBe(0)
  })

  it('keeps the name off a bend of its line when there is room along it', () => {
    // The middle of this line is on its bend.
    const at = placeLabels([line('a', [0, 0], [200, 0], [200, 200])], []).a
    const near = (p: { x: number; y: number }) => p.x > at.x - 40 - 6 && p.x < at.x + 40 + 6 && p.y > at.y - 8 - 6 && p.y < at.y + 8 + 6
    expect(near({ x: 200, y: 0 })).toBe(false)
  })

  it('still writes the name on a line that is too short to keep it off the bend', () => {
    const at = placeLabels([line('a', [0, 0], [30, 0], [30, 20])], []).a
    expect(Number.isFinite(at.x) && Number.isFinite(at.y)).toBe(true)
  })

  it('keeps two names on lines that run together apart', () => {
    const places = placeLabels([line('a', [0, 0], [400, 0]), line('b', [0, 4], [400, 4])], [])
    expect(Math.abs(places.a.x - places.b.x) >= 80 || Math.abs(places.a.y - places.b.y) >= 16).toBe(true)
  })

  it('keeps the name on its line, also when there is no clear place on it', () => {
    const boxes = [box(-100, -40, 100, 80), box(60, -40, 100, 80)]
    const at = placeLabels([line('a', [0, 0], [60, 0])], boxes).a
    expect(at.y).toBe(0)
  })

  it('leaves a name where it was put, and keeps the others clear of it', () => {
    const places = placeLabels([line('a', [0, 0], [400, 0]), { ...line('b', [0, 4], [400, 4]), at: 0.5 }], [])
    expect(places.b).toEqual({ x: 200, y: 4 })
    expect(Math.abs(places.a.x - 200)).toBeGreaterThanOrEqual(80)
  })

  it('gives the same places whatever order the lines are given in', () => {
    const lines = [line('a', [0, 0], [400, 0]), line('b', [0, 4], [400, 4])]
    expect(placeLabels([...lines].reverse(), [])).toEqual(placeLabels(lines, []))
  })
})

describe('endTextPlaces', () => {
  it('puts the multiplicity and the role along the line from the end, on either side of it', () => {
    const [multiplicity, role] = endTextPlaces({ x: 0, y: 0 }, { x: 200, y: 0 }, 0, '1', 'buyer')
    expect(multiplicity.x).toBeGreaterThan(0)
    expect(role.x).toBeGreaterThan(0)
    expect(Math.sign(multiplicity.y)).toBe(-Math.sign(role.y))
  })

  it('keeps the multiplicity off the next part of a line that turns soon after the end', () => {
    // The line goes up 20 and then along: a text beside the first part would lie on the part that follows.
    const route = [{ x: 0, y: 0 }, { x: 0, y: -20 }, { x: 300, y: -20 }]
    const [multiplicity] = endTextPlaces(route[0], route[1], 0, '0..120', undefined, route)
    expect(endTextPlaces(route[0], route[1], 0, '0..120')[0].x).not.toBe(multiplicity.x)
    const lies = multiplicity.x - 25 - 3 < 300 && multiplicity.x + 25 + 3 > 0 && multiplicity.y - 8 - 3 < -20 && multiplicity.y + 8 + 3 > -20
    expect(lies).toBe(false)
  })

  it('leaves out what has no text', () => {
    expect(endTextPlaces({ x: 0, y: 0 }, { x: 200, y: 0 }, 0, undefined, undefined)).toEqual([])
  })
})

describe('places along a line', () => {
  const route = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }]

  it('gives the place a share of the way along', () => {
    expect(alongRoute(route, 0.25)).toEqual({ x: 100, y: 0 })
    expect(alongRoute(route, 1)).toEqual({ x: 100, y: 300 })
  })

  it('keeps a name off the two ends of its line', () => {
    const straight = [{ x: 0, y: 0 }, { x: 200, y: 0 }]
    const size = { width: 60, height: 16 }
    expect(clearShare(straight, 1, size)).toBe(0.78)
    expect(clearShare(straight, 0, size)).toBe(0.22)
    expect(clearShare(straight, 0.4, size)).toBe(0.4)
    expect(clearShare([{ x: 0, y: 0 }, { x: 0, y: 50 }], 1, size)).toBeCloseTo(0.56)
    expect(clearShare([{ x: 0, y: 0 }, { x: 40, y: 0 }], 1, size)).toBe(0.5)
  })

  it('finds how far along the line the nearest place to a point is', () => {
    expect(fractionAlong(route, { x: 140, y: 100 })).toBe(0.5)
    expect(fractionAlong(route, { x: -50, y: -10 })).toBe(0)
  })
})
