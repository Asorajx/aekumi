import { describe, expect, it } from 'vitest'
import { directionOf, estimateBox, planArrange, releaseEnds } from '../../../shared/arrange'
import type { ArrangeBox, ArrangeLink, Placed } from '../../../shared/arrange'
import { labelSize } from '../../../shared/layout'
import type { Element, ElementType } from '../../../shared/schema'


/* =========================
   Helpers
   ========================= */

const box = (id: string, type: ElementType, x = 0, y = 0, width = 160, height = 80): ArrangeBox => ({ id, type, x, y, width, height })
const link = (from: string, to: string, type: ArrangeLink['type']): ArrangeLink => ({ from, to, type })

const at = (plan: Placed[] | null, id: string) => plan!.find((p) => p.id === id)!
const sizeOf = (boxes: ArrangeBox[], plan: Placed[] | null, id: string) => {
  const b = boxes.find((x) => x.id === id)!
  const p = at(plan, id)
  return { x: p.x, y: p.y, width: p.width ?? b.width, height: p.height ?? b.height }
}
type Rect = { x: number; y: number; width: number; height: number }
const touching = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height


// How far apart two boxes are along the axis where they are furthest apart. It is negative when they overlap.
const clearance = (a: Rect, b: Rect) => Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height))


/* =========================
   Every kind of diagram
   ========================= */

describe('planArrange, room between the boxes that are picked', () => {
  const classes = [box('a', 'class'), box('b', 'class'), box('c', 'class'), box('d', 'class'), box('e', 'class'), box('f', 'class'), ...Array.from({ length: 5 }, (_, i) => box(`l${i}`, 'class', i * 10, 0))]
  const classLinks = [link('a', 'b', 'association'), link('a', 'c', 'association'), link('b', 'd', 'association'), link('c', 'd', 'association'), link('d', 'e', 'association'), link('a', 'f', 'association')]

  it.each(['LR', 'TB'] as const)('leaves at least 40 units between every two boxes, reading %s', (direction) => {
    const plan = planArrange('class', classes, classLinks, direction)!
    classes.forEach((one, i) => classes.slice(i + 1).forEach((two) => expect(clearance(sizeOf(classes, plan, one.id), sizeOf(classes, plan, two.id))).toBeGreaterThanOrEqual(40)))
  })
})

describe('planArrange, boxes with no lines', () => {
  const loose = (n: number) => Array.from({ length: n }, (_, i) => box(`l${i}`, 'class', i * 10, 0))

  it('wraps them into rows under the boxes that have lines, and not one column', () => {
    const boxes = [box('a', 'class'), box('b', 'class'), ...loose(8)]
    const plan = planArrange('class', boxes, [link('a', 'b', 'association')])!
    const bottom = Math.max(...['a', 'b'].map((id) => sizeOf(boxes, plan, id).y + 80))
    const rows = new Set(loose(8).map((b) => at(plan, b.id).y))
    expect(rows.size).toBeGreaterThan(1)
    expect(rows.size).toBeLessThan(8)
    for (const y of rows) expect(y).toBeGreaterThan(bottom)
  })

  it('does not stack them in a row when the direction is top to bottom', () => {
    const boxes = loose(8)
    const plan = planArrange('class', boxes, [], 'TB')!
    expect(new Set(boxes.map((b) => at(plan, b.id).x)).size).toBeLessThan(8)
  })

  it('makes a grid of boxes that have no lines at all, starting at the corner the group had', () => {
    const boxes = loose(8).map((b, i) => ({ ...b, x: 100 + i * 10, y: 50 }))
    const plan = planArrange('class', boxes, [])!
    expect(Math.min(...plan.map((p) => p.x))).toBe(100)
    expect(Math.min(...plan.map((p) => p.y))).toBe(50)
    expect(new Set(plan.map((p) => p.y)).size).toBeGreaterThan(1)
  })

  it('keeps every box apart', () => {
    const boxes = loose(10)
    const plan = planArrange('class', boxes, [])!
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(touching(sizeOf(boxes, plan, a.id), sizeOf(boxes, plan, b.id))).toBe(false)
  })
})

describe('planArrange, in general', () => {
  const boxes = [box('a', 'class', 300, 200), box('b', 'class', 900, 500), box('c', 'class', 100, 700)]
  const links = [link('b', 'a', 'association')]

  it('has nothing to do for fewer than two boxes', () => {
    expect(planArrange('class', [], [])).toEqual([])
    expect(planArrange('class', [box('a', 'class')], [])).toEqual([])
  })

  it('places every box it is given, on the grid, with the group keeping its top left corner', () => {
    const plan = planArrange('class', boxes, links)!
    expect(plan.map((p) => p.id).sort()).toEqual(['a', 'b', 'c'])
    for (const p of plan) {
      expect(p.x % 10).toBe(0)
      expect(p.y % 10).toBe(0)
    }
    expect(Math.min(...plan.map((p) => p.x))).toBe(100)
    expect(Math.min(...plan.map((p) => p.y))).toBe(200)
  })

  it('ignores a line to a box that was not given, so arranging a few boxes does not need the others', () => {
    const plan = planArrange('class', boxes, [link('a', 'elsewhere', 'association'), link('elsewhere', 'b', 'association')])
    expect(plan).not.toBeNull()
    expect(plan!.map((p) => p.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('fails with nothing, so the diagram stays as it is, when a size cannot be used', () => {
    expect(planArrange('class', [box('a', 'class', 0, 0, Number.NaN), box('b', 'class')], [])).toBeNull()
  })

  it('puts notes and text boxes below the others, in rows, without covering anything', () => {
    const withNotes = [...boxes, box('n1', 'note', 0, 0, 200, 60), box('n2', 'note', 50, 50, 200, 120)]
    const plan = planArrange('class', withNotes, links)!
    // The box with no line, c, goes in the rows with the notes.
    const others = ['a', 'b'].map((id) => sizeOf(withNotes, plan, id))
    const bottom = Math.max(...others.map((o) => o.y + o.height))
    for (const id of ['n1', 'n2']) {
      const n = sizeOf(withNotes, plan, id)
      expect(n.y).toBeGreaterThanOrEqual(bottom + 30)
      for (const o of others) expect(touching(n, o)).toBe(false)
    }
    expect(touching(sizeOf(withNotes, plan, 'n1'), sizeOf(withNotes, plan, 'n2'))).toBe(false)
  })

  it('arranges only notes below the first box when there is nothing else to arrange', () => {
    const notes = [box('n1', 'note', 400, 400, 200, 60), box('n2', 'note', 0, 0, 200, 60)]
    const plan = planArrange('class', notes, [])!
    expect(plan).toHaveLength(2)
    expect(touching(sizeOf(notes, plan, 'n1'), sizeOf(notes, plan, 'n2'))).toBe(false)
  })
})


/* =========================
   Class diagrams
   ========================= */

describe('planArrange, class diagram', () => {
  it('puts a general class above the classes that inherit from it', () => {
    const boxes = [box('animal', 'class'), box('dog', 'class'), box('cat', 'class')]
    const plan = planArrange('class', boxes, [link('dog', 'animal', 'generalisation'), link('cat', 'animal', 'generalisation')], 'TB')!
    expect(at(plan, 'animal').y).toBeLessThan(at(plan, 'dog').y)
    expect(at(plan, 'animal').y).toBeLessThan(at(plan, 'cat').y)
  })

  it('puts a class that is realised above the classes that realise it', () => {
    const boxes = [box('shape', 'class'), box('circle', 'class')]
    const plan = planArrange('class', boxes, [link('circle', 'shape', 'realisation')], 'TB')!
    expect(at(plan, 'shape').y).toBeLessThan(at(plan, 'circle').y)
  })

  it('leaves no two boxes overlapping, even for classes of different sizes in a circle of lines', () => {
    const boxes = [box('a', 'class', 0, 0, 200, 220), box('b', 'class', 0, 0, 160, 60), box('c', 'class', 0, 0, 260, 140), box('d', 'class', 0, 0, 160, 80)]
    const plan = planArrange('class', boxes, [link('a', 'b', 'association'), link('b', 'c', 'association'), link('c', 'a', 'dependency'), link('a', 'a', 'association')])!
    const placed = boxes.map((b) => sizeOf(boxes, plan, b.id))
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => expect(touching(p, q)).toBe(false)))
  })
})


describe('planArrange, direction', () => {
  const boxes = [box('animal', 'class'), box('dog', 'class'), box('cat', 'class')]
  const links = [link('dog', 'animal', 'generalisation'), link('cat', 'animal', 'generalisation')]

  it('reads from the left when it is left to right, which is how it starts', () => {
    for (const plan of [planArrange('class', boxes, links)!, planArrange('class', boxes, links, 'LR')!]) {
      expect(at(plan, 'animal').x).toBeLessThan(at(plan, 'dog').x)
      expect(at(plan, 'animal').x).toBeLessThan(at(plan, 'cat').x)
    }
  })

  it('reads from the top when it is top to bottom', () => {
    const plan = planArrange('class', boxes, links, 'TB')!
    expect(at(plan, 'animal').y).toBeLessThan(at(plan, 'dog').y)
  })

  it('gives a wide diagram a wide shape and a tall one a tall shape, so a chain is not stretched the wrong way', () => {
    const chain = [box('a', 'class'), box('b', 'class'), box('c', 'class'), box('d', 'class')]
    const joins = [link('a', 'b', 'association'), link('b', 'c', 'association'), link('c', 'd', 'association')]
    const spread = (plan: Placed[], key: 'x' | 'y') => Math.max(...plan.map((p) => p[key])) - Math.min(...plan.map((p) => p[key]))
    const across = planArrange('class', chain, joins, 'LR')!
    const down = planArrange('class', chain, joins, 'TB')!
    expect(spread(across, 'x')).toBeGreaterThan(spread(across, 'y'))
    expect(spread(down, 'y')).toBeGreaterThan(spread(down, 'x'))
  })

  it('does not change a use case diagram, which always has its actors on the left', () => {
    const actors = [box('a', 'actor', 0, 0, 60, 100)]
    const cases = [box('u', 'use_case'), box('v', 'use_case')]
    const links2 = [link('a', 'u', 'association'), link('u', 'v', 'include')]
    expect(planArrange('usecase', [...actors, ...cases], links2, 'TB')).toEqual(planArrange('usecase', [...actors, ...cases], links2, 'LR'))
  })

  it('knows which direction was kept, and starts left to right when there is none or it is odd', () => {
    expect(directionOf('TB')).toBe('TB')
    expect(directionOf('LR')).toBe('LR')
    expect(directionOf(null)).toBe('LR')
    expect(directionOf('diagonal')).toBe('LR')
  })
})


/* =========================
   Architecture diagrams
   ========================= */

describe('planArrange, architecture diagram', () => {
  it('puts what uses something to the left of it, so the flow reads from left to right', () => {
    const boxes = [box('web', 'container'), box('api', 'container'), box('db', 'datastore')]
    const plan = planArrange('architecture', boxes, [link('web', 'api', 'uses'), link('api', 'db', 'uses')])!
    expect(at(plan, 'web').x).toBeLessThan(at(plan, 'api').x)
    expect(at(plan, 'api').x).toBeLessThan(at(plan, 'db').x)
  })
})


/* =========================
   Use case diagrams
   ========================= */

describe('planArrange, use case diagram', () => {
  const actors = [box('customer', 'actor', 500, 40, 60, 100), box('clerk', 'actor', 500, 400, 60, 100)]
  const cases = [box('order', 'use_case', 100, 60, 160, 60), box('pay', 'use_case', 100, 160, 160, 60), box('ship', 'use_case', 100, 260, 160, 60)]
  const frame = box('shop', 'system_boundary', 60, 20, 300, 340)
  const links = [
    link('customer', 'order', 'association'),
    link('customer', 'pay', 'association'),
    link('clerk', 'ship', 'association'),
    link('order', 'pay', 'include'),
  ]
  const all = [...actors, ...cases, frame]

  it('puts the actors in a column to the left of the use cases and the boundary', () => {
    const plan = planArrange('usecase', all, links)!
    const actorRight = Math.max(...actors.map((a) => sizeOf(all, plan, a.id).x + sizeOf(all, plan, a.id).width))
    const left = Math.min(...[...cases, frame].map((c) => sizeOf(all, plan, c.id).x))
    expect(actorRight).toBeLessThan(left)
  })

  it('does not let the actors overlap each other', () => {
    const plan = planArrange('usecase', all, links)!
    expect(touching(sizeOf(all, plan, 'customer'), sizeOf(all, plan, 'clerk'))).toBe(false)
  })

  it('makes the boundary fit the use cases that were inside it, with room round them', () => {
    const plan = planArrange('usecase', all, links)!
    const shop = sizeOf(all, plan, 'shop')
    for (const c of cases) {
      const b = sizeOf(all, plan, c.id)
      expect(inside(b, shop)).toBe(true)
      expect(b.x - shop.x).toBeGreaterThanOrEqual(20)
      expect(b.y - shop.y).toBeGreaterThanOrEqual(20)
    }
    expect(shop.width % 10).toBe(0)
    expect(shop.height % 10).toBe(0)
  })

  it('keeps the use cases from overlapping each other, and the actors out of the boundary', () => {
    const plan = planArrange('usecase', all, links)!
    const placed = cases.map((c) => sizeOf(all, plan, c.id))
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => expect(touching(p, q)).toBe(false)))
    for (const a of actors) expect(touching(sizeOf(all, plan, a.id), sizeOf(all, plan, 'shop'))).toBe(false)
  })

  it('keeps a use case that was outside the boundary outside it, and boundaries apart from each other', () => {
    const outside = box('report', 'use_case', 700, 100, 160, 60)
    const second = box('depot', 'system_boundary', 500, 300, 240, 200)
    const inner = box('stock', 'use_case', 560, 360, 160, 60)
    const boxes = [...all, outside, second, inner]
    const plan = planArrange('usecase', boxes, [...links, link('clerk', 'stock', 'association'), link('ship', 'report', 'include')])!
    const shop = sizeOf(boxes, plan, 'shop')
    const depot = sizeOf(boxes, plan, 'depot')
    expect(touching(sizeOf(boxes, plan, 'report'), shop)).toBe(false)
    expect(touching(sizeOf(boxes, plan, 'report'), depot)).toBe(false)
    expect(touching(shop, depot)).toBe(false)
    expect(inside(sizeOf(boxes, plan, 'stock'), depot)).toBe(true)
    expect(inside(sizeOf(boxes, plan, 'order'), shop)).toBe(true)
  })

  it('does not move the diagram when it is arranged again, whatever size the actor is', () => {
    const start = [box('a', 'actor', 80, 60, 45, 90), box('f', 'system_boundary', 210, 60, 400, 300), box('c1', 'use_case', 260, 100), box('c2', 'use_case', 260, 220)]
    const links = [link('a', 'c1', 'association'), link('a', 'c2', 'association')]
    const once = start.map((b) => ({ ...b, ...at(planArrange('usecase', start, links), b.id) }))
    const twice = once.map((b) => ({ ...b, ...at(planArrange('usecase', once, links), b.id) }))
    expect(twice.map((b) => [b.x, b.y])).toEqual(once.map((b) => [b.x, b.y]))
  })

  it('puts every use case inside the boundary when there is only one, and makes it fit them', () => {
    const outside = [box('report', 'use_case', 900, 600, 160, 60), box('audit', 'use_case', 1200, 100, 200, 60)]
    const boxes = [...all, ...outside]
    const plan = planArrange('usecase', boxes, [...links, link('ship', 'report', 'include'), link('report', 'audit', 'include')])!
    const shop = sizeOf(boxes, plan, 'shop')
    for (const c of [...cases, ...outside]) expect(inside(sizeOf(boxes, plan, c.id), shop)).toBe(true)
    for (const a of actors) expect(touching(sizeOf(boxes, plan, a.id), shop)).toBe(false)
    const right = Math.max(...[...cases, ...outside].map((c) => sizeOf(boxes, plan, c.id).x + sizeOf(boxes, plan, c.id).width))
    expect(shop.x + shop.width - right).toBeLessThanOrEqual(60)
  })

  it('lines up the use cases in columns with equal gaps', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => box(id, 'use_case', 100 + (i % 2) * 37, 100 + i * 43, 120 + i * 10, 60))
    const boxes = [box('who', 'actor', 0, 0, 60, 100), ...many, frame]
    const plan = planArrange('usecase', boxes, many.map((m) => link('who', m.id, 'association')))!
    const placed = many.map((m) => sizeOf(boxes, plan, m.id))
    const column = placed.slice().sort((p, q) => p.y - q.y)
    const gaps = column.slice(1).map((r, i) => r.y - (column[i].y + column[i].height))
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(10)
    const middles = placed.map((r) => r.x + r.width / 2)
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(10)
  })

  it('arranges use cases with no boundary and actors with no lines', () => {
    const boxes = [box('lonely', 'actor', 0, 0, 60, 100), ...cases]
    const plan = planArrange('usecase', boxes, [link('order', 'pay', 'include')])!
    const placed = boxes.map((b) => sizeOf(boxes, plan, b.id))
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => expect(touching(p, q)).toBe(false)))
  })

  it('orders the use cases so that lines from the actors do not cross where that can be done', () => {
    const people = [box('a', 'actor', 0, 0, 60, 100), box('b', 'actor', 0, 300, 60, 100)]
    // The use cases are given in an order that makes the lines cross, and can be put right.
    const four = ['x', 'z', 'y', 'w'].map((id) => box(id, 'use_case', 300, 0))
    const joins = [link('a', 'x', 'association'), link('a', 'y', 'association'), link('b', 'z', 'association'), link('b', 'w', 'association')]
    const all = [...people, ...four]
    const plan = planArrange('usecase', all, joins)!
    const middle = (id: string) => {
      const r = sizeOf(all, plan, id)
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }
    const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    const lines = joins.map((j) => [middle(j.from), middle(j.to)] as const)
    lines.forEach((m, i) => lines.slice(i + 1).forEach((n) => {
      if (m[0] === n[0] || m[1] === n[1]) return
      expect(side(...m, n[0]) * side(...m, n[1]) < 0 && side(...n, m[0]) * side(...n, m[1]) < 0).toBe(false)
    }))
  })

  it('orders the use cases inside a boundary so that lines from the actors outside it do not cross where that can be done', () => {
    const people = [box('a', 'actor', 0, 0, 60, 100), box('b', 'actor', 0, 300, 60, 100)]
    const four = ['x', 'z', 'y', 'w'].map((id) => box(id, 'use_case', 340, 40))
    const joins = [link('a', 'x', 'association'), link('a', 'y', 'association'), link('b', 'z', 'association'), link('b', 'w', 'association')]
    const all = [...people, ...four, box('frame', 'system_boundary', 300, 0, 400, 400)]
    const plan = planArrange('usecase', all, joins)!
    const middle = (id: string) => {
      const r = sizeOf(all, plan, id)
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }
    const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    const lines = joins.map((j) => [middle(j.from), middle(j.to)] as const)
    lines.forEach((m, i) => lines.slice(i + 1).forEach((n) => {
      if (m[0] === n[0] || m[1] === n[1]) return
      expect(side(...m, n[0]) * side(...m, n[1]) < 0 && side(...n, m[0]) * side(...n, m[1]) < 0).toBe(false)
    }))
    const frame = sizeOf(all, plan, 'frame')
    for (const c of four) expect(inside(sizeOf(all, plan, c.id), frame)).toBe(true)
    for (const a of people) expect(touching(sizeOf(all, plan, a.id), frame)).toBe(false)
  })

  it('gives a size only to a boundary, because the other boxes keep the size they have', () => {
    const plan = planArrange('usecase', [...actors, ...cases], links)!
    expect(plan.every((p) => p.width === undefined && p.height === undefined)).toBe(true)
  })

  it('places a boundary with nothing in it below the rest, at the size it has', () => {
    const empty = box('spare', 'system_boundary', 900, 900, 220, 140)
    const boxes = [...all, empty]
    const plan = planArrange('usecase', boxes, links)!
    const spare = sizeOf(boxes, plan, 'spare')
    expect(spare.width).toBe(220)
    expect(spare.height).toBe(140)
    for (const b of [...actors, ...cases]) expect(touching(spare, sizeOf(boxes, plan, b.id))).toBe(false)
  })
})


/* =========================
   Where lines leave the boxes that moved
   ========================= */

describe('planArrange, with boxes that were not picked', () => {
  const picked = [box('a', 'class', 300, 200), box('b', 'class', 900, 500)]
  const links = [link('a', 'b', 'association')]
  const covered = (plan: Placed[], others: ArrangeBox[]) => picked.some((b) => others.some((o) => touching(sizeOf(picked, plan, b.id), o)))

  it('keeps clear of a box that was not picked, which stays where it is', () => {
    const plain = planArrange('class', picked, links)!
    const other = box('x', 'class', at(plain, 'a').x + 40, at(plain, 'a').y + 20)
    const plan = planArrange('class', picked, links, 'LR', [other])!
    expect(covered(plan, [other])).toBe(false)
  })

  it('moves the group as one, so the picked boxes keep their places among themselves, on the grid', () => {
    const plain = planArrange('class', picked, links)!
    const other = box('x', 'class', at(plain, 'a').x + 40, at(plain, 'a').y + 20)
    const plan = planArrange('class', picked, links, 'LR', [other])!
    const dx = at(plan, 'a').x - at(plain, 'a').x
    const dy = at(plan, 'a').y - at(plain, 'a').y
    expect(at(plan, 'b').x - at(plain, 'b').x).toBe(dx)
    expect(at(plan, 'b').y - at(plain, 'b').y).toBe(dy)
    expect(Math.abs(dx) % 10).toBe(0)
    expect(Math.abs(dy) % 10).toBe(0)
  })

  it('keeps at least 40 units from a box that was not picked, and not only off it', () => {
    const plain = planArrange('class', picked, links)!
    const a = sizeOf(picked, plain, 'a')
    // A box 20 units under a, which is not over it but is too near.
    const near = box('x', 'class', a.x, a.y + a.height + 20)
    const plan = planArrange('class', picked, links, 'LR', [near])!
    for (const b of picked) expect(clearance(sizeOf(picked, plan, b.id), near)).toBeGreaterThanOrEqual(40)
  })

  it('does not move a box that was not picked, and leaves the group alone when it is 40 away or more', () => {
    const plain = planArrange('class', picked, links)!
    const a = sizeOf(picked, plain, 'a')
    const apart = box('x', 'class', a.x, a.y + a.height + 40)
    expect(planArrange('class', picked, links, 'LR', [apart])).toEqual(plain)
  })

  it('does not move the group when nothing is in the way', () => {
    const plain = planArrange('class', picked, links)!
    const far = box('x', 'class', 5000, 5000)
    expect(planArrange('class', picked, links, 'LR', [far])).toEqual(plain)
  })

  it('does not count a system boundary as in the way, because boxes sit inside one', () => {
    const plain = planArrange('class', picked, links)!
    const frame = box('f', 'system_boundary', 0, 0, 5000, 5000)
    expect(planArrange('class', picked, links, 'LR', [frame])).toEqual(plain)
  })
})


describe('releaseEnds', () => {
  const relationships = [
    { id: 'r1', from: 'a', to: 'b' },
    { id: 'r2', from: 'b', to: 'c' },
    { id: 'r3', from: 'c', to: 'd' },
  ]
  const looks = {
    r1: { fromAnchor: { side: 'left' as const, offset: 0.5 }, drawnFrom: { side: 'left' as const, offset: 0.5 }, toAnchor: { side: 'top' as const, offset: 0.5 }, dashed: true },
    r2: { drawnTo: { side: 'top' as const, offset: 0.5 } },
    r3: { dashed: true },
  }

  it('lets go of the crosses a line was drawn between, only at the boxes that moved, and keeps an end that was placed by hand', () => {
    const released = releaseEnds(relationships, looks, new Set(['a']))
    expect(released).toEqual({ r1: { drawnFrom: null } })
  })

  it('lets go of both ends of a line when both its boxes moved', () => {
    const released = releaseEnds(relationships, looks, new Set(['a', 'b', 'c']))
    expect(released).toEqual({ r1: { drawnFrom: null }, r2: { drawnTo: null } })
  })

  it('takes the bends off a line when either of its boxes moved, and keeps them when neither did', () => {
    const bent = { r1: { bends: [{ x: 100, y: 100 }] } }
    expect(releaseEnds(relationships, bent, new Set(['b']))).toEqual({ r1: { bends: undefined } })
    expect(releaseEnds(relationships, bent, new Set(['d']))).toEqual({})
  })

  it('leaves out a line that has no placed ends, and a line whose boxes did not move', () => {
    expect(releaseEnds(relationships, looks, new Set(['d']))).toEqual({})
    expect(releaseEnds(relationships, looks, new Set())).toEqual({})
  })
})


/* =========================
   How big a box will be
   ========================= */

describe('estimateBox', () => {
  const cls = (properties: Partial<Extract<Element, { type: 'class' }>['properties']> = {}, name = 'Customer'): Element => ({ id: 'a', type: 'class', name, description: '', parentId: null, properties: { attributes: [], operations: [], ...properties } })

  it('is taller for a class with more members, and wider for a longer line in it', () => {
    const small = estimateBox(cls())
    const tall = estimateBox(cls({ attributes: [1, 2, 3, 4, 5].map((n) => ({ id: `${n}`, name: `a${n}`, type: 'int' })) }))
    const wide = estimateBox(cls({ operations: [{ id: 'o', name: 'calculateTheWholeTotalOfTheOrder', params: 'items: Item[], discount: number', type: 'number' }] }))
    expect(tall.height).toBeGreaterThan(small.height)
    expect(wide.width).toBeGreaterThan(small.width)
    expect(small.width).toBeGreaterThanOrEqual(160)
  })

  it('does not count a list that is hidden, and adds a line for a stereotype', () => {
    const members = { attributes: [{ id: '1', name: 'a', type: 'int' }, { id: '2', name: 'b', type: 'int' }] }
    expect(estimateBox(cls({ ...members, hideAttributes: true })).height).toBeLessThan(estimateBox(cls(members)).height)
    expect(estimateBox(cls({ stereotype: 'entity' })).height).toBeGreaterThan(estimateBox(cls()).height)
  })

  it('has a size for every other kind of element, a taller note for more text, and a fixed boundary', () => {
    const make = (type: Element['type'], name = 'X'): Element => ({ id: 'a', type, name, description: '', parentId: null, properties: type === 'container' ? { technology: 'React' } : {} } as Element)
    for (const type of ['container', 'actor', 'use_case', 'system_boundary'] as const) {
      const box = estimateBox(make(type))
      expect(box.width).toBeGreaterThan(0)
      expect(box.height).toBeGreaterThan(0)
    }
    const note = (text: string): Element => ({ id: 'n', type: 'note', name: '', description: '', parentId: null, properties: { text, style: 'note' } })
    expect(estimateBox(note('one line\ntwo\nthree')).height).toBeGreaterThan(estimateBox(note('one')).height)
    expect(estimateBox(note('x'.repeat(200))).height).toBeGreaterThan(estimateBox(note('x')).height)
    expect(estimateBox(make('system_boundary'))).toEqual({ width: 380, height: 260 })
  })
})


/* =========================
   Room for the names on lines
   ========================= */

describe('planArrange, lines with names', () => {
  it('leaves room between two boxes for the name of the line between them', () => {
    const boxes = [box('a', 'component', 0, 0), box('b', 'component', 400, 0)]
    const label = 'changes the saved packs on this computer'
    const plan = planArrange('architecture', boxes, [{ ...link('a', 'b', 'uses'), label }])!
    expect(at(plan, 'b').x - (at(plan, 'a').x + 160)).toBeGreaterThanOrEqual(labelSize(label).width)
  })

  it('leaves more room when the line has numbers or roles at its ends', () => {
    const boxes = [box('a', 'class', 0, 0), box('b', 'class', 400, 0)]
    const gap = (ends?: { width: number; height: number }) => {
      const plan = planArrange('class', boxes, [{ ...link('a', 'b', 'association'), label: 'keeps', ends }])!
      return at(plan, 'b').x - (at(plan, 'a').x + 160)
    }
    expect(gap({ width: 70, height: 32 })).toBeGreaterThanOrEqual(gap() + 70)
  })
})
