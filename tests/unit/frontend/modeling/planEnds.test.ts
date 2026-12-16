import { describe, expect, it } from 'vitest'
import { pointOn } from '../../../../frontend/modeling/anchors'
import type { Anchor } from '../../../../shared/schema'
import { crossesBox, routeBetween } from '../../../../frontend/modeling/keepEnds'
import { lengthTogether, planEnds, timesCrossing } from '../../../../frontend/modeling/planEnds'
import type { PlanLine } from '../../../../frontend/modeling/planEnds'


/* =========================
   Fixtures
   ========================= */

type Box = { x: number; y: number; width: number; height: number; ellipse?: boolean }
const box = (x: number, y: number, width = 100, height = 60, ellipse = false): Box => ({ x, y, width, height, ...(ellipse && { ellipse }) })

// A line between two boxes, with the anchors it was given, if any.
const line = (id: string, fromId: string, toId: string, boxes: Record<string, Box>, extra: Partial<PlanLine> = {}): PlanLine => ({ id, fromId, toId, from: boxes[fromId], to: boxes[toId], ...extra })

// Where each end of a line is, as planned.
function endsOf(plan: ReturnType<typeof planEnds>, l: PlanLine, boxes: Record<string, Box>) {
  const from = plan[l.id]?.from ?? l.fromAnchor
  const to = plan[l.id]?.to ?? l.toAnchor
  return { from: from && pointOn(boxes[l.fromId], from), to: to && pointOn(boxes[l.toId], to), fromAnchor: from, toAnchor: to }
}
const frames = new Set<string>()


/* =========================
   A way between the boxes
   ========================= */

describe('planEnds, when every side leads into a box', () => {
  it('moves the bend along to a gap between two boxes', () => {
    // The line ends on the left of the far box. Round the bottom of the first box it runs into the one under it, and across the right it
    // runs into the one on the right, unless its upright part is put in the gap between the two.
    // A box over the far one shuts the way in from above.
    const boxes = { a: box(660, 630, 160, 74), under: box(720, 820, 160, 98), beside: box(1050, 620, 160, 98), over: box(1250, 630, 160, 74), b: box(1290, 830, 160, 74) }
    const l = line('l', 'a', 'b', boxes, { toAnchor: { side: 'left', offset: 0.5 } })
    const plan = planEnds([l], boxes, frames)
    const from = plan.l?.from ?? l.fromAnchor ?? null
    const route = routeBetween(boxes.a, boxes.b, from, l.toAnchor!, true, plan.l?.at, plan.l?.out)
    expect(crossesBox(route, boxes.under)).toBe(false)
    expect(crossesBox(route, boxes.beside)).toBe(false)
    expect(crossesBox(route, boxes.over)).toBe(false)
  })
})


/* =========================
   Straight lines
   ========================= */

describe('planEnds, for a line that is drawn straight', () => {
  it('chooses ends that keep the line out of a box between the two', () => {
    // A box between the two, wide and tall enough that the line from middle to middle goes through it.
    const boxes = { a: box(0, 0, 160, 80), between: box(280, -20, 160, 120), b: box(600, 0, 160, 300) }
    const l = line('l', 'a', 'b', boxes, { plain: true })
    const plan = planEnds([l], boxes, frames)
    const route = routeBetween(boxes.a, boxes.b, plan.l?.from ?? null, plan.l?.to ?? null, false)
    expect(crossesBox(route, boxes.between)).toBe(false)
  })

  it('keeps a straight line between the middles of the facing sides when nothing is in its way', () => {
    const boxes = { a: box(0, 0, 160, 80), b: box(600, 0, 160, 80) }
    const plan = planEnds([line('l', 'a', 'b', boxes, { plain: true })], boxes, frames)
    expect(plan.l).toMatchObject({ from: { side: 'right', offset: 0.5 }, to: { side: 'left', offset: 0.5 } })
  })
})


describe('timesCrossing', () => {
  it('counts routes that cross, and not routes that only meet at an end', () => {
    expect(timesCrossing([{ x: 0, y: 0 }, { x: 10, y: 10 }], [{ x: 0, y: 10 }, { x: 10, y: 0 }])).toBe(1)
    expect(timesCrossing([{ x: 0, y: 0 }, { x: 10, y: 10 }], [{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe(0)
  })
})


/* =========================
   Away from the corners
   ========================= */

describe('planEnds, ends of lines near a corner', () => {
  it('keeps an end off the corner of a wide box that the other box only just reaches', () => {
    // The wide box is 200 across and the other starts 170 along, so the two share only 30, at the corner of the wide one.
    const boxes = { a: box(0, 0, 200, 60), b: box(170, 140, 200, 60) }
    const l = line('l', 'a', 'b', boxes)
    const { fromAnchor } = endsOf(planEnds([l], boxes, frames), l, boxes)
    const share = fromAnchor ? (fromAnchor.side === 'top' || fromAnchor.side === 'bottom' ? fromAnchor.offset : fromAnchor.offset) : 0.5
    expect(share).toBeGreaterThan(0.1)
    expect(share).toBeLessThan(0.9)
  })
})


/* =========================
   Straight lines
   ========================= */

describe('planEnds: straight lines', () => {
  it('puts both ends level when the boxes overlap along the other axis, on a multiple of 10', () => {
    const boxes = { a: box(0, 0), b: box(300, 10) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y).toBe(e.to!.y)
    expect(e.from!.y % 10).toBe(0)
    expect(e.fromAnchor!.side).toBe('right')
    expect(e.toAnchor!.side).toBe('left')
  })

  it('goes down between boxes that are one above the other', () => {
    const boxes = { a: box(0, 0), b: box(20, 200) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.x).toBe(e.to!.x)
    expect(e.fromAnchor!.side).toBe('bottom')
    expect(e.toAnchor!.side).toBe('top')
  })

  it('uses the exact middle of the overlap when no multiple of 10 is in it', () => {
    const boxes = { a: box(0, 0), b: box(300, 44) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y).toBeCloseTo(e.to!.y, 6)
    expect(e.from!.y).toBeGreaterThan(44)
    expect(e.from!.y).toBeLessThan(60)
  })

  it('keeps a line that is already straight where it is', () => {
    const boxes = { a: box(0, 0), b: box(300, 0) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y).toBe(30)
    expect(e.to!.y).toBe(30)
  })

  it('does not straighten a line between boxes that hardly overlap, where it would run along their corners', () => {
    const boxes = { a: box(0, 0), b: box(300, 50) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from && e.to && e.from.y === e.to.y).toBeFalsy()
  })

  it('does not straighten a line between boxes that only meet diagonally', () => {
    const boxes = { a: box(0, 0), b: box(300, 200) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y === e.to!.y || e.from!.x === e.to!.x).toBe(false)
  })

  it('straightens a line to an oval, through the middle part of it', () => {
    const boxes = { a: box(0, 0), b: box(300, 10, 160, 64, true) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y).toBeCloseTo(e.to!.y, 6)
    expect(e.toAnchor!.offset).toBeGreaterThanOrEqual(0.2)
    expect(e.toAnchor!.offset).toBeLessThanOrEqual(0.8)
  })
})


/* =========================
   Anchors that were placed
   ========================= */

describe('planEnds: anchors that were placed', () => {
  const fixed: Anchor = { side: 'right', offset: 0.5 }

  it('never moves a fixed end, and brings the other end level with it', () => {
    const boxes = { a: box(0, 0), b: box(300, 20) }
    const l = line('l', 'a', 'b', boxes, { fromAnchor: fixed })
    const plan = planEnds([l], boxes, frames)
    expect(plan.l?.from).toBeUndefined()
    const e = endsOf(plan, l, boxes)
    expect(e.to!.y).toBe(30)
  })

  it('leaves the other end as it was when the fixed end cannot be reached', () => {
    const boxes = { a: box(0, 0), b: box(300, 200) }
    const l = line('l', 'a', 'b', boxes, { fromAnchor: fixed })
    const plan = planEnds([l], boxes, frames)
    expect(plan.l?.from).toBeUndefined()
  })

  it('does not touch a line whose bend was moved by hand', () => {
    const boxes = { a: box(0, 0), b: box(300, 10) }
    const l = line('l', 'a', 'b', boxes, { manual: true })
    expect(planEnds([l], boxes, frames).l).toBeUndefined()
  })
})


/* =========================
   Boxes in the way
   ========================= */

describe('planEnds: boxes in the way', () => {
  it('goes round a box that is in the way, level with the others', () => {
    const boxes = { a: box(0, 0, 100, 100), b: box(300, 0, 100, 100), c: box(150, 30, 40, 40) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(e.from!.y).toBe(e.to!.y)
    expect(e.from!.y < 28 || e.from!.y > 72).toBe(true)
  })

  it('does not count a frame as in the way', () => {
    const boxes = { a: box(0, 0), b: box(300, 0), f: box(100, -20, 200, 100) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, new Set(['f'])), l, boxes)
    expect(e.from!.y).toBe(30)
  })
})


/* =========================
   Fewer bends
   ========================= */

describe('planEnds: a line drawn straight', () => {
  it('is made level, but its sides are left as they are', () => {
    const level = { a: box(0, 0), b: box(300, 10) }
    const l = line('l', 'a', 'b', level, { plain: true })
    const e = endsOf(planEnds([l], level, frames), l, level)
    expect(e.from!.y).toBe(e.to!.y)
    const diagonal = { a: box(0, 0), b: box(300, 200) }
    const d = line('d', 'a', 'b', diagonal, { plain: true })
    expect(planEnds([d], diagonal, frames).d).toBeUndefined()
  })
})


describe('planEnds: a box being dragged', () => {
  it('is not in the way of other lines while it is dragged', () => {
    const boxes = { a: box(0, 0, 100, 100), b: box(300, 0, 100, 100), c: box(150, 30, 40, 40) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames, new Set(['c'])), l, boxes)
    expect(e.from!.y).toBe(50)
  })
})


describe('planEnds: names under boxes', () => {
  it('does not leave an actor through its name', () => {
    const boxes = { a: box(0, 0, 54, 64), b: box(20, 300, 160, 64) }
    const l = line('l', 'a', 'b', boxes)
    const name = { owner: 'a', rect: { x: -10, y: 64, width: 74, height: 24 } }
    const without = endsOf(planEnds([l], boxes, frames), l, boxes)
    expect(without.fromAnchor?.side ?? 'bottom').toBe('bottom')
    const e = endsOf(planEnds([l], boxes, frames, new Set(), [name]), l, boxes)
    expect(e.fromAnchor?.side).toBeDefined()
    expect(e.fromAnchor?.side).not.toBe('bottom')
  })
})


describe('planEnds: fewer bends', () => {
  it('keeps lines that were moved to the same side apart', () => {
    const boxes = { a: box(0, 200), b: box(300, 0), c: box(300, 60) , d: box(300, 400)}
    const one = line('one', 'a', 'b', boxes)
    const two = line('two', 'a', 'c', boxes)
    const plan = planEnds([one, two], boxes, frames)
    const e1 = endsOf(plan, one, boxes)
    const e2 = endsOf(plan, two, boxes)
    expect(e1.from && e2.from ? Math.hypot(e1.from.x - e2.from.x, e1.from.y - e2.from.y) : 99).toBeGreaterThan(6)
  })

  it('turns a line between diagonal boxes into one corner', () => {
    const boxes = { a: box(0, 0), b: box(300, 200) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    const sides = `${e.fromAnchor!.side}-${e.toAnchor!.side}`
    expect(['right-top', 'bottom-left']).toContain(sides)
  })
})


/* =========================
   Several lines on one side
   ========================= */

describe('planEnds: several lines on one side', () => {
  it('keeps each straight and apart', () => {
    const boxes = { a: box(0, 0, 100, 200), b: box(300, 0), c: box(300, 120) }
    const one = line('one', 'a', 'b', boxes)
    const two = line('two', 'a', 'c', boxes)
    const plan = planEnds([one, two], boxes, frames)
    const e1 = endsOf(plan, one, boxes)
    const e2 = endsOf(plan, two, boxes)
    expect(e1.from!.y).toBe(e1.to!.y)
    expect(e2.from!.y).toBe(e2.to!.y)
    expect(Math.abs(e1.from!.y - e2.from!.y)).toBeGreaterThanOrEqual(12)
  })

  it('does not put two straight lines on top of each other', () => {
    const boxes = { a: box(0, 0), b: box(300, 0), c: box(300, 20) }
    const one = line('one', 'a', 'b', boxes)
    const two = line('two', 'a', 'c', boxes)
    const plan = planEnds([one, two], boxes, frames)
    const e1 = endsOf(plan, one, boxes)
    const e2 = endsOf(plan, two, boxes)
    expect(Math.abs(e1.from!.y - e2.from!.y)).toBeGreaterThanOrEqual(4)
  })
})


/* =========================
   Going round a box
   ========================= */

describe('planEnds: a box near the obvious way', () => {
  it('tries another place along a side when the nearest one goes through a box', () => {
    const boxes = { a: box(300, 60, 180, 70), inTheWay: box(260, 230, 160, 70), b: box(60, 410, 220, 70) }
    const l = line('l', 'a', 'b', boxes)
    const e = endsOf(planEnds([l], boxes, frames), l, boxes)
    const route = routeBetween(boxes.a, boxes.b, e.fromAnchor ?? null, e.toAnchor ?? null, true)
    expect(crossesBox(route, boxes.inTheWay)).toBe(false)
  })
})


/* =========================
   Lines that lie on each other
   ========================= */

describe('planEnds: lines kept apart', () => {
  // Two lines with their ends placed by hand on the same sides, so their middle parts would be on the same upright line.
  const boxes = { a: box(0, 0), b: box(300, 200), c: box(0, 20), d: box(300, 260) }
  const right: Anchor = { side: 'right', offset: 0.5 }
  const left: Anchor = { side: 'left', offset: 0.5 }
  const placed = { fromAnchor: right, toAnchor: left }
  const routeOf = (plan: ReturnType<typeof planEnds>, l: PlanLine) => routeBetween(l.from, l.to, l.fromAnchor ?? null, l.toAnchor ?? null, true, plan[l.id]?.at ?? l.at, l.out)

  it('gives one of two lines that lie on each other another place for its bend', () => {
    const one = line('one', 'a', 'b', boxes, placed)
    const two = line('two', 'c', 'd', boxes, placed)
    expect(lengthTogether(routeOf({}, one), routeOf({}, two))).toBeGreaterThan(12)
    const plan = planEnds([one, two], boxes, frames)
    expect(lengthTogether(routeOf(plan, one), routeOf(plan, two))).toBeLessThanOrEqual(12)
    expect([plan.one?.at, plan.two?.at].filter((at) => at !== undefined)).toHaveLength(1)
  })

  it('does not move the bend of a line that was moved by hand, or one that is drawn straight', () => {
    const one = line('one', 'a', 'b', boxes, { ...placed, manual: true, at: 0.5 })
    const two = line('two', 'c', 'd', boxes, placed)
    const plan = planEnds([one, two], boxes, frames)
    expect(plan.one?.at).toBeUndefined()
    expect(plan.two?.at).toBeDefined()
    const straight = planEnds([line('one', 'a', 'b', boxes, { ...placed, plain: true }), line('two', 'c', 'd', boxes, { ...placed, plain: true })], boxes, frames)
    expect(straight.one?.at).toBeUndefined()
    expect(straight.two?.at).toBeUndefined()
  })

  it('moves an end along its side when two lines leave boxes at the same level towards each other', () => {
    const level = { a: box(440, 420), b: box(850, 420), c: box(640, 574), d: box(580, 574) }
    const one = line('one', 'a', 'c', level)
    const two = line('two', 'b', 'd', level)
    const plan = planEnds([one, two], level, frames)
    const drawn = (l: PlanLine) => {
      const e = endsOf(plan, l, level)
      return routeBetween(l.from, l.to, e.fromAnchor ?? null, e.toAnchor ?? null, true, plan[l.id]?.at ?? l.at, plan[l.id]?.out ?? l.out)
    }
    expect(lengthTogether(drawn(one), drawn(two))).toBeLessThanOrEqual(12)
    expect(crossesBox(drawn(one), level.d)).toBe(false)
    expect(crossesBox(drawn(two), level.c)).toBe(false)
  })

  it('leaves lines alone that leave one box together, and lines that are apart already', () => {
    const together = planEnds([line('one', 'a', 'b', boxes, placed), line('two', 'a', 'd', boxes, placed)], boxes, frames)
    expect(together.one?.at).toBeUndefined()
    expect(together.two?.at).toBeUndefined()
    const apart = { a: box(0, 0), b: box(300, 200), c: box(0, 400), d: box(300, 600) }
    const alone = planEnds([line('one', 'a', 'b', apart, placed), line('two', 'c', 'd', apart, placed)], apart, frames)
    expect(alone.one?.at).toBeUndefined()
    expect(alone.two?.at).toBeUndefined()
  })
})
