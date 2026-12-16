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

  it('counts boxes that nearly touch, and not boxes with room between them or on different rows', () => {
    const near = countProblems({ boxes: [box('a', 0, 0), box('b', 110, 10)], lines: [], labels: [] })
    const apart = countProblems({ boxes: [box('a', 0, 0), box('b', 160, 10)], lines: [], labels: [] })
    const elsewhere = countProblems({ boxes: [box('a', 0, 0), box('b', 110, 200)], lines: [], labels: [] })
    expect(near.boxesClose).toBe(1)
    expect(apart.boxesClose).toBe(0)
    expect(elsewhere.boxesClose).toBe(0)
  })

  it('counts a line that meets a box close to a corner, and not one placed by hand', () => {
    const boxes = [box('a', 0, 0), box('b', 300, 0)]
    // Box a is 100 wide and 60 high. Its right side runs from y 0 to 60: 5 is at a corner, 30 in the middle.
    const corner = line('l', 'a', 'b', [[100, 5], [300, 5]])
    const middle = line('m', 'a', 'b', [[100, 30], [300, 30]])
    const placed = line('n', 'a', 'b', [[100, 5], [300, 5]], true)
    expect(countProblems({ boxes, lines: [corner], labels: [] }).endOnCorner).toBe(2)
    expect(countProblems({ boxes, lines: [middle], labels: [] }).endOnCorner).toBe(0)
    expect(countProblems({ boxes, lines: [placed], labels: [] }).endOnCorner).toBe(0)
  })

  it('counts a name that is close to a bend of its own line', () => {
    const route = line('l', 'a', 'b', [[0, 0], [200, 0], [200, 200]])
    const near = countProblems({ boxes: [], lines: [route], labels: [{ line: 'l', hand: false, x: 170, y: -7, width: 40, height: 14 }] })
    const away = countProblems({ boxes: [], lines: [route], labels: [{ line: 'l', hand: false, x: 160, y: 100, width: 40, height: 14 }] })
    expect(near.labelOnBend).toBe(1)
    expect(away.labelOnBend).toBe(0)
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

  it('counts slanted lines that cross, and not slanted lines that only meet at a box', () => {
    const crossing = [line('l', 'a', 'b', [[0, 0], [100, 100]]), line('m', 'c', 'd', [[0, 100], [100, 0]])]
    expect(countProblems({ ...none, lines: crossing }).crossings).toBe(1)
    const meeting = [line('l', 'a', 'b', [[0, 0], [100, 100]]), line('m', 'a', 'd', [[0, 0], [100, 40]])]
    expect(countProblems({ ...none, lines: meeting }).crossings).toBe(0)
  })

  it('counts a slanted line through a box, and not one that only passes its corner', () => {
    const boxes = [box('c', 100, 100)]
    const through = line('l', 'a', 'b', [[0, 0], [300, 300]])
    const past = line('m', 'a', 'b', [[95, 0], [80, 300]])
    expect(countProblems({ ...none, boxes, lines: [through] }).lineThroughBox).toBe(1)
    expect(countProblems({ ...none, boxes, lines: [past] }).lineThroughBox).toBe(0)
  })

  it('counts lines that meet a box at the same place, and not lines that are apart there', () => {
    const boxes = [box('a', 100, 0)]
    const together = [line('l', 'b', 'a', [[0, 0], [100, 30]]), line('m', 'c', 'a', [[0, 90], [100, 32]])]
    const apart = [line('l', 'b', 'a', [[0, 0], [100, 15]]), line('m', 'c', 'a', [[0, 90], [100, 45]])]
    expect(countProblems({ ...none, boxes, lines: together }).endsMeet).toBe(1)
    expect(countProblems({ ...none, boxes, lines: apart }).endsMeet).toBe(0)
  })
})
