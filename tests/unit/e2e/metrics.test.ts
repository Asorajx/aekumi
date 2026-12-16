import { describe, expect, it } from 'vitest'
import { countProblems, simplify } from '../../e2e/metrics'

const box = (id: string, x: number, y: number) => ({ id, x, y, width: 100, height: 60 })
const line = (id: string, from: string, to: string, points: [number, number][], hand = false) => ({ id, from, to, hand, points: points.map(([x, y]) => ({ x, y })) })
const none = { boxes: [], lines: [], labels: [] }

describe('simplify', () => {
  it('keeps only the points where a line turns', () => {
    expect(simplify([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 6, y: 9 }])).toEqual([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 9 }])
  })
})

describe('countProblems', () => {
  it('counts boxes over boxes, and names over boxes and over each other', () => {
    const found = countProblems({
      boxes: [box('a', 0, 0), box('b', 50, 30)],
      lines: [],
      labels: [{ line: 'l', hand: false, x: 10, y: 10, width: 40, height: 14 }, { line: 'm', hand: true, x: 30, y: 12, width: 40, height: 14 }],
    })
    expect(found).toMatchObject({ boxOnBox: 1, labelOnBox: 2, labelOnLabel: 1, handSet: 2 })
  })

  it('counts a line through a box that is not at either of its ends', () => {
    const boxes = [box('a', 0, 0), box('b', 400, 0), box('c', 200, 0)]
    expect(countProblems({ ...none, boxes, lines: [line('l', 'a', 'b', [[100, 30], [400, 30]])] }).lineThroughBox).toBe(1)
  })

  it('counts lines that run together, and not those that do so from a box they share', () => {
    const apart = [line('l', 'a', 'b', [[0, 0], [100, 0]]), line('m', 'c', 'd', [[50, 1], [150, 1]])]
    expect(countProblems({ ...none, lines: apart })).toMatchObject({ runTogether: 1, shareAnEnd: 0 })
    const shared = [line('l', 'a', 'b', [[0, 0], [100, 0]]), line('m', 'a', 'd', [[0, 0], [80, 0]])]
    expect(countProblems({ ...none, lines: shared })).toMatchObject({ runTogether: 0, shareAnEnd: 1 })
  })

  it('counts lines that cross, but not lines that only meet', () => {
    const lines = [line('l', 'a', 'b', [[0, 50], [100, 50]]), line('m', 'c', 'd', [[50, 0], [50, 100]]), line('n', 'e', 'f', [[100, 50], [100, 90]])]
    expect(countProblems({ ...none, lines }).crossings).toBe(1)
  })
})
