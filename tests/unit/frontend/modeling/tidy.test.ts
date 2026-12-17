import { describe, expect, it } from 'vitest'
import { planArrange } from '../../../../shared/arrange'
import type { ArrangeBox, ArrangeLink } from '../../../../shared/arrange'
import type { Anchor } from '../../../../shared/schema'
import type { Rect } from '../../../../frontend/modeling/anchors'
import { endpoints } from '../../../../frontend/modeling/anchors'
import { routeBetween } from '../../../../frontend/modeling/keepEnds'
import { planEnds } from '../../../../frontend/modeling/planEnds'
import { tidyEnds } from '../../../../frontend/modeling/tidy'
import type { Ends, TidyLine } from '../../../../frontend/modeling/tidy'
import { countProblems } from '../../../e2e/metrics'


/* =========================
   Fixtures
   ========================= */

const box = (x: number, y: number, width = 160, height = 74): Rect => ({ x, y, width, height })
const line = (id: string, fromId: string, toId: string, boxes: Record<string, Rect>, extra: Partial<TidyLine> = {}): TidyLine => ({ id, fromId, toId, from: boxes[fromId], to: boxes[toId], ...extra })

// The lines with the ends Tidy gave them stored, as the app stores them.
const applied = (lines: TidyLine[], ends: Ends): TidyLine[] => lines.map((l) => ({ ...l, fromAnchor: l.fromAnchor ?? ends[l.id]?.drawnFrom, toAnchor: l.toAnchor ?? ends[l.id]?.drawnTo }))

// What is wrong with the lines as the app draws them.
function problems(lines: TidyLine[], boxes: Record<string, Rect>) {
  const plan = planEnds(lines, boxes, new Set())
  return countProblems({
    boxes: Object.entries(boxes).map(([id, r]) => ({ id, ...r })),
    lines: lines.map((l) => {
      const ends = endpoints(l.from, l.to, l.fromAnchor ?? plan[l.id]?.from ?? null, l.toAnchor ?? plan[l.id]?.to ?? null)
      return { id: l.id, from: l.fromId, to: l.toId, hand: false, points: routeBetween(l.from, l.to, ends.from, ends.to, !l.plain, l.at ?? plan[l.id]?.at, l.out ?? plan[l.id]?.out, l.bends) }
    }),
    labels: [],
  })
}

// How many lines run within 2 units of a box (touching) they do not belong to, by points taken along each route.
function besideBoxes(lines: TidyLine[], boxes: Record<string, Rect>) {
  const plan = planEnds(lines, boxes, new Set())
  let count = 0
  for (const l of lines) {
    const ends = endpoints(l.from, l.to, l.fromAnchor ?? plan[l.id]?.from ?? null, l.toAnchor ?? plan[l.id]?.to ?? null)
    const route = routeBetween(l.from, l.to, ends.from, ends.to, !l.plain, l.at ?? plan[l.id]?.at, l.out ?? plan[l.id]?.out, l.bends)
    const points = route.slice(1).flatMap((q, i) => {
      const steps = Math.ceil(Math.hypot(q.x - route[i].x, q.y - route[i].y) / 2)
      return Array.from({ length: steps + 1 }, (_, k) => ({ x: route[i].x + ((q.x - route[i].x) * k) / Math.max(1, steps), y: route[i].y + ((q.y - route[i].y) * k) / Math.max(1, steps) }))
    })
    for (const [id, b] of Object.entries(boxes)) {
      if (id === l.fromId || id === l.toId) continue
      if (points.some((p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height)) < 2)) count++
    }
  }
  return count
}

// An architecture diagram of random boxes and lines, arranged the way the app arranges one. The same every time.
function diagram(n: number, seed: number) {
  let s = seed * 7919 + n
  const next = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  const pick = (m: number) => Math.floor(next() * m)
  const boxes: ArrangeBox[] = Array.from({ length: n }, (_, i) => ({ id: `b${i}`, type: i % 4 === 3 ? 'datastore' : 'component', x: 0, y: 0, width: 160, height: 74 }))
  const links: ArrangeLink[] = []
  for (let i = 1; i < n; i++) links.push({ from: `b${pick(i)}`, to: `b${i}`, type: 'uses' })
  for (let i = 0; i < Math.floor(n * 0.4); i++) {
    const [a, b] = [pick(n), pick(n)]
    if (a !== b && !links.some((l) => (l.from === `b${a}` && l.to === `b${b}`) || (l.from === `b${b}` && l.to === `b${a}`))) links.push({ from: `b${a}`, to: `b${b}`, type: 'uses' })
  }
  const placed = planArrange('architecture', boxes, links)!
  const rects: Record<string, Rect> = {}
  for (const p of placed) rects[p.id] = { x: p.x, y: p.y, width: 160, height: 74 }
  return { rects, lines: links.map((l, i) => line(`l${i}`, l.from, l.to, rects)) }
}


/* =========================
   Tidy
   ========================= */

describe('tidyEnds', () => {
  // Two boxes side by side and two more above and below them, with the lines drawn between the wrong pairs of sides.
  const boxes = { a: box(0, 0), b: box(400, 0), c: box(0, 300), d: box(400, 300) }

  it('finds ends that remove a crossing, and moves nothing else', async () => {
    const lines = [
      line('one', 'a', 'd', boxes, { fromAnchor: { side: 'bottom', offset: 0.75 } }),
      line('two', 'c', 'b', boxes, { fromAnchor: { side: 'top', offset: 0.25 } }),
      line('three', 'a', 'b', boxes),
      line('four', 'c', 'd', boxes),
    ]
    const before = problems(lines, boxes).crossings
    const ends = await tidyEnds(lines, boxes)
    const after = problems(applied(lines, ends), boxes).crossings
    expect(after).toBeLessThanOrEqual(before)
    // The ends that were placed are not given others.
    expect(ends.one?.drawnFrom).toBeUndefined()
    expect(ends.two?.drawnFrom).toBeUndefined()
  })

  it('leaves lines whose ends, bends or names were placed by hand as they are', async () => {
    const { rects, lines } = diagram(14, 3)
    const kept = lines.map((l, i) => (i % 3 === 0 ? { ...l, fromAnchor: { side: 'top', offset: 0.5 } as Anchor, toAnchor: { side: 'bottom', offset: 0.5 } as Anchor } : i % 3 === 1 ? { ...l, at: 0.3 } : { ...l, kept: true }))
    expect(await tidyEnds(kept, rects)).toEqual({})
  })

  it('does not change a diagram that is already clear', async () => {
    const clear = { a: box(0, 0), b: box(400, 0) }
    expect(await tidyEnds([line('x', 'a', 'b', clear)], clear)).toEqual({})
  })

  it('gives the same result every time, and has nothing more to change when it is used again', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { rects, lines } = diagram(14, seed)
      const first = await tidyEnds(lines, rects)
      expect(await tidyEnds(lines, rects)).toEqual(first)
      expect(await tidyEnds(applied(lines, first), rects)).toEqual({})
    }
  })

  it('never leaves a diagram worse, and does better on most arranged ones', async () => {
    let before = 0
    let after = 0
    let better = 0
    for (const n of [8, 14, 22]) {
      for (let seed = 1; seed <= 12; seed++) {
        const { rects, lines } = diagram(n, seed)
        const was = problems(lines, rects)
        const tidied = applied(lines, await tidyEnds(lines, rects))
        const now = problems(tidied, rects)
        expect(now.lineThroughBox).toBeLessThanOrEqual(was.lineThroughBox)
        expect(now.crossings + now.lineThroughBox * 10 + now.runTogether * 10).toBeLessThanOrEqual(was.crossings + was.lineThroughBox * 10 + was.runTogether * 10)
        expect(now.endOnCorner).toBe(0)
        // Running along the edge of a box is only taken on to get a line off a box it went through.
        if (now.lineThroughBox >= was.lineThroughBox) expect(besideBoxes(tidied, rects)).toBeLessThanOrEqual(besideBoxes(lines, rects))
        before += was.crossings
        after += now.crossings
        if (now.crossings < was.crossings) better++
      }
    }
    expect(after).toBeLessThan(before * 0.7)
    expect(better).toBeGreaterThan(18)
  }, 60_000)
})

/* =========================
   Class diagrams
   ========================= */

// A class diagram of random classes and lines, some with numbers and roles at their ends, arranged the way the app arranges one.
function classDiagram(n: number, seed: number) {
  let s = seed * 7919 + n
  const next = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  const pick = (m: number) => Math.floor(next() * m)
  const kinds = ['association', 'generalisation', 'aggregation', 'composition', 'dependency', 'association'] as const
  const boxes: ArrangeBox[] = Array.from({ length: n }, (_, i) => ({ id: `c${i}`, type: 'class', x: 0, y: 0, width: 160 + pick(3) * 20, height: 80 + pick(6) * 20 }))
  const links: ArrangeLink[] = []
  for (let i = 1; i < n; i++) links.push({ from: `c${pick(i)}`, to: `c${i}`, type: kinds[pick(6)] })
  for (let i = 0; i < Math.floor(n * 0.35); i++) {
    const [a, b] = [pick(n), pick(n)]
    if (a !== b && !links.some((l) => (l.from === `c${a}` && l.to === `c${b}`) || (l.from === `c${b}` && l.to === `c${a}`))) links.push({ from: `c${a}`, to: `c${b}`, type: kinds[pick(6)] })
  }
  const rects: Record<string, Rect> = {}
  for (const p of planArrange('class', boxes, links)!) rects[p.id] = { x: p.x, y: p.y, width: p.width ?? boxes.find((b) => b.id === p.id)!.width, height: p.height ?? boxes.find((b) => b.id === p.id)!.height }
  const lines = links.map((l, i) => line(`l${i}`, l.from, l.to, rects, {
    label: next() < 0.5 ? { width: 40 + pick(60), height: 20 } : undefined,
    texts: next() < 0.5 ? { from: { size: 16, multiplicity: '1' }, to: { size: 16, multiplicity: '0..*', role: 'items' } } : undefined,
  }))
  return { rects, lines }
}

describe('Tidy on class diagrams', () => {
  it('never leaves a diagram worse, and does better on most', async () => {
    let before = 0
    let after = 0
    let better = 0
    for (const n of [10, 16]) {
      for (let seed = 1; seed <= 10; seed++) {
        const { rects, lines } = classDiagram(n, seed)
        const was = problems(lines, rects)
        const tidied = applied(lines, await tidyEnds(lines, rects))
        const now = problems(tidied, rects)
        expect(now.lineThroughBox).toBeLessThanOrEqual(was.lineThroughBox)
        expect(now.endOnCorner).toBe(0)
        before += was.crossings
        after += now.crossings
        if (now.crossings < was.crossings) better++
      }
    }
    expect(after).toBeLessThan(before * 0.7)
    expect(better).toBeGreaterThan(9)
  }, 60_000)

  it('has nothing more to change when it is used again', async () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { rects, lines } = classDiagram(12, seed)
      expect(await tidyEnds(applied(lines, await tidyEnds(lines, rects)), rects)).toEqual({})
    }
  }, 60_000)
  it('moves a line end so the numbers of two lines on one side of a class do not crowd', async () => {
    const rects = { a: box(410, 70, 285, 155), b: box(800, 60, 263, 210), c: box(1200, 80, 191, 130), d: box(60, 440, 198, 130), e: box(60, 70, 249, 150), f: box(60, 300, 200, 57), g: box(320, 440, 160, 170) }
    const number = (size: number, text: string) => ({ size, multiplicity: text })
    const lines = [
      line('holds', 'a', 'b', rects, { label: { width: 38, height: 16 }, texts: { from: number(12, '1'), to: number(0, '0..120') } }),
      line('copied', 'b', 'c', rects, { label: { width: 74, height: 16 }, texts: { from: number(0, '0..*'), to: number(12, '0..1') } }),
      line('built', 'e', 'a', rects, { label: { width: 68, height: 16 } }),
      line('keeps', 'd', 'b', rects, { label: { width: 38, height: 16 }, texts: { from: number(12, '1'), to: number(0, '0..120') } }),
    ]
    const ends = await tidyEnds(lines, rects)
    expect(Object.keys(ends).length).toBeGreaterThan(0)
    expect(await tidyEnds(applied(lines, ends), rects)).toEqual({})
  })
})

