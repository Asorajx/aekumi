import { describe, expect, it } from 'vitest'
import { onGrid } from '../../../shared/grid'
import { BOX_GAP } from '../../../shared/layout'
import { neaten } from '../../../shared/neaten'
import type { NeatBox } from '../../../shared/neaten'


/* =========================
   Helpers
   ========================= */

const box = (id: string, x: number, y: number, width = 160, height = 70): NeatBox => ({ id, x, y, width, height })


/* =========================
   Neaten
   ========================= */

describe('neaten', () => {
  const boxes = [box('a', 0, 0), box('b', 10, 130, 200), box('c', 0, 200), box('d', 400, 30), box('e', 400, 170)]

  it('puts the boxes of a column on one middle with the same gap between each', () => {
    const places = neaten(boxes, [], [])
    const left = ['a', 'b', 'c'].map((id) => ({ ...places[id], width: boxes.find((b) => b.id === id)!.width, height: 70 }))
    for (const b of left) expect(Math.abs(b.x + b.width / 2 - (left[0].x + left[0].width / 2))).toBeLessThanOrEqual(5)
    const sorted = left.slice().sort((p, q) => p.y - q.y)
    const gaps = sorted.slice(1).map((b, i) => b.y - (sorted[i].y + sorted[i].height))
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(10)
    expect(gaps[0]).toBeGreaterThanOrEqual(BOX_GAP - 5)
  })

  it('keeps the columns apart and leaves every position on the grid', () => {
    const places = neaten(boxes, [], [])
    for (const p of Object.values(places)) expect([p.x, p.y]).toEqual([onGrid(p.x), onGrid(p.y)])
    expect(places.d.x).toBeGreaterThan(places.a.x + 160)
  })

  it('swaps two boxes in a column when that stops their lines crossing', () => {
    // a is above b on the left, but is joined to the box below on the right, so the lines cross as they are.
    const two = [box('a', 0, 0), box('b', 0, 130), box('c', 400, 0), box('d', 400, 130)]
    const links = [{ from: 'a', to: 'd' }, { from: 'b', to: 'c' }]
    const places = neaten(two, links, [])
    const middle = (id: string) => places[id].y + 35
    expect((middle('a') - middle('b')) * (middle('c') - middle('d'))).toBeLessThan(0)
  })

  it('gives the same result every time, and nothing more to change when used again', () => {
    const links = [{ from: 'a', to: 'd' }, { from: 'b', to: 'e' }, { from: 'c', to: 'd' }]
    const first = neaten(boxes, links, [])
    expect(neaten(boxes, links, [])).toEqual(first)
    const again = neaten(boxes.map((b) => ({ ...b, ...first[b.id] })), links, [])
    expect(again).toEqual(first)
  })

  it('leaves a single box where it is', () => {
    expect(neaten([box('a', 30, 50)], [], [])).toEqual({ a: { x: 30, y: 50 } })
  })
})
