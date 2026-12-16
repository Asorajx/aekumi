import { describe, expect, it } from 'vitest'
import { anchorAt, anchorFromHandle, centreOf, endpoints, facing, nearestOnEdge, pointOn, slideEnd, slotNear, spreadEnds } from '../../../../frontend/modeling/anchors'


/* =========================
   Fixtures
   ========================= */

// A 100 by 60 node with its top left corner at the origin.
const node = { x: 0, y: 0, width: 100, height: 60 }
const at = (x: number, y: number) => ({ x, y })


/* =========================
   Tests
   ========================= */

describe('pointOn', () => {
  it('finds the point for an anchor on each side', () => {
    expect(pointOn(node, { side: 'top', offset: 0.5 })).toEqual(at(50, 0))
    expect(pointOn(node, { side: 'bottom', offset: 0.25 })).toEqual(at(25, 60))
    expect(pointOn(node, { side: 'left', offset: 0.5 })).toEqual(at(0, 30))
    expect(pointOn(node, { side: 'right', offset: 0.75 })).toEqual(at(100, 45))
  })
})

describe('pointOn for an oval', () => {
  const oval = { ...node, ellipse: true }

  it('keeps the middle of each side, which is on the oval already', () => {
    expect(pointOn(oval, { side: 'top', offset: 0.5 })).toEqual(at(50, 0))
    expect(pointOn(oval, { side: 'left', offset: 0.5 })).toEqual(at(0, 30))
  })

  it('moves the other places in to the edge of the oval, straight in from where they were', () => {
    const top = pointOn(oval, { side: 'top', offset: 0.25 })
    expect(top.x).toBe(25)
    expect(top.y).toBeCloseTo(4.02, 1)
    const left = pointOn(oval, { side: 'left', offset: 0.25 })
    expect(left.x).toBeCloseTo(6.7, 1)
    expect(left.y).toBe(15)
    const bottom = pointOn(oval, { side: 'bottom', offset: 0.75 })
    expect(bottom.x).toBe(75)
    expect(bottom.y).toBeCloseTo(55.98, 1)
    const right = pointOn(oval, { side: 'right', offset: 0.75 })
    expect(right.x).toBeCloseTo(93.3, 1)
    expect(right.y).toBe(45)
  })

  it('lands on the oval itself', () => {
    const p = pointOn(oval, { side: 'top', offset: 0.1 })
    expect(((p.x - 50) / 50) ** 2 + ((p.y - 30) / 30) ** 2).toBeCloseTo(1, 5)
  })
})

describe('facing', () => {
  it('uses the side that faces the other node', () => {
    expect(facing(node, at(400, 30)).side).toBe('right')
    expect(facing(node, at(-300, 30)).side).toBe('left')
    expect(facing(node, at(50, 300)).side).toBe('bottom')
    expect(facing(node, at(50, -300)).side).toBe('top')
  })

  it('switches side as the other node moves round, so a line follows the edge', () => {
    const sides = [at(400, 30), at(50, 300), at(-300, 30), at(50, -300)].map((p) => facing(node, p).side)
    expect(sides).toEqual(['right', 'bottom', 'left', 'top'])
  })

  it('picks the anchor point nearest to where the line leaves', () => {
    expect(facing(node, at(400, 30)).offset).toBe(0.5) // Straight across.
    expect(facing(node, at(400, -200)).side).toBe('top') // Mostly upward, so it leaves from the top.
    expect(facing(node, at(200, 90))).toEqual({ side: 'right', offset: 0.75 }) // Leaves the right side low down.
  })

  it('faces a point straight above or below the centre', () => {
    expect(facing(node, centreOf(node))).toEqual({ side: 'right', offset: 0.5 })
  })
})

describe('nearestOnEdge', () => {
  it('places an anchor anywhere along the nearest side, not only at the anchor points', () => {
    expect(nearestOnEdge(node, at(30, -20))).toEqual({ side: 'top', offset: 0.3 })
    expect(nearestOnEdge(node, at(130, 12))).toEqual({ side: 'right', offset: 0.2 })
  })

  it('moves a point inside the node out to the nearest edge', () => {
    expect(nearestOnEdge(node, at(90, 30))).toEqual({ side: 'right', offset: 0.5 })
    expect(nearestOnEdge(node, at(40, 5))).toEqual({ side: 'top', offset: 0.4 })
  })
})

describe('endpoints', () => {
  const far = { x: 500, y: 0, width: 100, height: 60 }

  it('lets both ends face each other when neither has its own anchor', () => {
    expect(endpoints(node, far, null, null)).toEqual({ from: { side: 'right', offset: 0.5 }, to: { side: 'left', offset: 0.5 } })
  })

  it('keeps an end the user placed, and makes the other end face it', () => {
    const placed = { side: 'bottom' as const, offset: 0.9 }
    const result = endpoints(node, far, null, placed)
    expect(result.to).toEqual(placed)
    expect(result.from.side).toBe('right')
  })
})


describe('spreadEnds', () => {
  const box = (x: number, y: number) => ({ x, y, width: 100, height: 60 })
  const line = (id: string, fromId: string, from: typeof node, toId: string, to: typeof node, own: object = {}) => ({ id, fromId, from, toId, to, ...own })

  it('leaves a single line where it is', () => {
    expect(spreadEnds([line('1', 'a', box(0, 0), 'b', box(400, 0))])).toEqual({})
  })

  it('puts lines that end on the same side of a box on different crosses, so they do not lie on top of each other', () => {
    const result = spreadEnds([line('1', 'a', box(0, 0), 'b', box(400, 0)), line('2', 'c', box(0, 200), 'b', box(400, 0))])
    expect(result['1'].to).toBe(0.25)
    expect(result['2'].to).toBe(0.75)
  })

  it('spaces five lines on one side between the outer crosses, none at a corner', () => {
    const lines = ['1', '2', '3', '4', '5'].map((id, i) => line(id, `a${id}`, box(0, i * 20 - 40), 'b', box(400, 0)))
    const places = Object.values(spreadEnds(lines)).map((p) => p.to!).sort((a, b) => a - b)
    expect(places).toHaveLength(5)
    expect(places[0]).toBeCloseTo(0.2)
    expect(places[4]).toBeCloseTo(0.8)
    expect(places[1] - places[0]).toBeCloseTo(0.15)
  })

  it('uses all three crosses for three lines', () => {
    const result = spreadEnds([
      line('1', 'a', box(0, 0), 'b', box(400, 0)),
      line('2', 'c', box(0, 100), 'b', box(400, 0)),
      line('3', 'd', box(0, 200), 'b', box(400, 0)),
    ])
    expect([result['1'].to, result['2'].to, result['3'].to]).toEqual([0.25, 0.5, 0.75])
  })

  it('spaces more than three lines evenly along the side', () => {
    const lines = [0, 1, 2, 3].map((i) => line(String(i), `f${i}`, box(0, i * 40), 'b', box(400, 0)))
    const result = spreadEnds(lines)
    expect([0, 1, 2, 3].map((i) => result[String(i)].to)).toEqual([0.2, 0.4, 0.6, 0.8])
  })

  it('puts the line from the box that is higher up above the other, so the lines do not cross', () => {
    const result = spreadEnds([line('1', 'c', box(0, 200), 'b', box(400, 0)), line('2', 'a', box(0, 0), 'b', box(400, 0))])
    expect(result['2'].to).toBeLessThan(result['1'].to!)
  })

  it('spreads both ends of lines between the same two boxes', () => {
    const result = spreadEnds([line('1', 'a', box(0, 0), 'b', box(400, 0)), line('2', 'a', box(0, 0), 'b', box(400, 0))])
    expect(result['1']).toEqual({ from: 0.25, to: 0.25 })
    expect(result['2']).toEqual({ from: 0.75, to: 0.75 })
  })

  it('leaves out an end that was placed by hand', () => {
    const own = { toAnchor: { side: 'left' as const, offset: 0.9 } }
    expect(spreadEnds([line('1', 'a', box(0, 0), 'b', box(400, 0), own), line('2', 'c', box(0, 200), 'b', box(400, 0))])).toEqual({})
  })

  it('does not spread lines that end on different sides', () => {
    expect(spreadEnds([line('1', 'a', box(0, 0), 'b', box(400, 0)), line('2', 'c', box(400, -300), 'b', box(400, 0))])).toEqual({})
  })
})


describe('slotNear', () => {
  it('is the cross on the side that is nearest to a point, using the width for a top or bottom side', () => {
    expect(slotNear(node, 'top', at(10, -50))).toEqual({ side: 'top', offset: 0.25 })
    expect(slotNear(node, 'bottom', at(90, 200))).toEqual({ side: 'bottom', offset: 0.75 })
    expect(slotNear(node, 'bottom', at(50, 200))).toEqual({ side: 'bottom', offset: 0.5 })
  })

  it('uses the height for a left or right side', () => {
    expect(slotNear(node, 'left', at(-20, 5))).toEqual({ side: 'left', offset: 0.25 })
    expect(slotNear(node, 'right', at(200, 55))).toEqual({ side: 'right', offset: 0.75 })
  })
})


describe('anchorFromHandle', () => {
  it('reads the side and place of a cross', () => {
    expect(anchorFromHandle('top-0.25')).toEqual({ side: 'top', offset: 0.25 })
    expect(anchorFromHandle('left-0.5')).toEqual({ side: 'left', offset: 0.5 })
  })

  it('reads an arrow as the middle of its side', () => {
    expect(anchorFromHandle('arrow-right')).toEqual({ side: 'right', offset: 0.5 })
  })

  it('has no anchor when there is no handle, or it is not one of ours', () => {
    expect(anchorFromHandle(null)).toBeNull()
    expect(anchorFromHandle(undefined)).toBeNull()
    expect(anchorFromHandle('something-else')).toBeNull()
  })
})


describe('slideEnd', () => {
  // An end that is on the top of a 100 wide box, a quarter of the way along.
  const placed = at(25, 0)

  it('moves to the cross that is as far along as the end was moved', () => {
    expect(slideEnd(node, 'top', placed, at(50, 80))).toEqual({ side: 'top', offset: 0.75 })
    expect(slideEnd(node, 'top', placed, at(20, -30))).toEqual({ side: 'top', offset: 0.5 })
  })

  it('stays on the first cross when it is moved back past the edge of the side', () => {
    expect(slideEnd(node, 'top', placed, at(-60, 0))).toEqual({ side: 'top', offset: 0.25 })
  })

  it('uses the height for a side on the left or right', () => {
    expect(slideEnd(node, 'right', at(100, 15), at(0, 30))).toEqual({ side: 'right', offset: 0.75 })
  })
})


describe('anchorAt', () => {
  it('goes to the nearest cross on the nearest edge', () => {
    expect(anchorAt(node, at(40, 3), false)).toEqual({ side: 'top', offset: 0.5 })
    expect(anchorAt(node, at(30, 3), false)).toEqual({ side: 'top', offset: 0.25 })
    expect(anchorAt(node, at(97, 50), false)).toEqual({ side: 'right', offset: 0.75 })
  })

  it('goes exactly where the pointer is on the edge when free', () => {
    expect(anchorAt(node, at(37, 3), true)).toEqual({ side: 'top', offset: 0.37 })
    expect(anchorAt(node, at(97, 21), true).side).toBe('right')
  })

  it('treats a point inside the box as the nearest edge', () => {
    expect(anchorAt(node, at(50, 50), false)).toEqual({ side: 'bottom', offset: 0.5 })
  })
})
