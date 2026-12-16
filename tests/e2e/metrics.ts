/* =========================
   What is wrong with a drawn diagram
   ========================= */

// Counts the things that make a diagram hard to read, from where its boxes, lines and names are drawn. Everything is in diagram units, so the
// numbers do not change with the zoom. A line or name that was placed by hand is marked, so what the app did by itself can be told apart.

type Point = { x: number; y: number }
type Rect = { x: number; y: number; width: number; height: number }
export type Drawing = {
  boxes: (Rect & { id: string })[]
  lines: { id: string; from: string; to: string; hand: boolean; points: Point[] }[]
  labels: (Rect & { line: string; hand: boolean })[]
}

// How far two things have to overlap to count, and how long two lines have to run over each other.
const SLACK = 2
const TOGETHER = 12
const BEND_ROOM = 6
// How close two line ends on one box are before they look like one.
const MEET = 6
// How close to a corner of a box an end of a line is, as a part of that side, before it looks as though it is on the corner.
const CORNER = 0.1
// How close two boxes can be, side by side, before there is no room between them for a line.
const CLOSE_BOXES = 20

// The points where a line turns. The points along a straight part, and the small steps round a corner, are left out.
export function simplify(points: Point[]): Point[] {
  return points.filter((p, i) => {
    const a = points[i - 1]
    const b = points[i + 1]
    return !a || !b || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 0.01
  })
}

const partsOf = (points: Point[]) => points.slice(1).map((b, i) => [points[i], b] as const)
const overlap = (a: Rect, b: Rect) => a.x + SLACK < b.x + b.width && b.x + SLACK < a.x + a.width && a.y + SLACK < b.y + b.height && b.y + SLACK < a.y + a.height
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)

// How far two parts, level, upright or slanted, run over each other along the same line.
function shared(p: readonly [Point, Point], q: readonly [Point, Point]) {
  const length = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)
  if (length < 1 || Math.abs(side(p[0], p[1], q[0])) / length > SLACK || Math.abs(side(p[0], p[1], q[1])) / length > SLACK) return 0
  const along = (a: Point) => ((a.x - p[0].x) * (p[1].x - p[0].x) + (a.y - p[0].y) * (p[1].y - p[0].y)) / length
  const [lo, hi] = [along(q[0]), along(q[1])].sort((m, n) => m - n)
  return Math.max(0, Math.min(length, hi) - Math.max(0, lo))
}

// Two parts cross when each one has the ends of the other on opposite sides, and the crossing is not at an end.
const crosses = (p: readonly [Point, Point], q: readonly [Point, Point]) => {
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < SLACK
  if (p.some((a) => q.some((b) => near(a, b)))) return false
  const [a, b] = [side(p[0], p[1], q[0]), side(p[0], p[1], q[1])]
  const [c, d] = [side(q[0], q[1], p[0]), side(q[0], q[1], p[1])]
  return a * b < 0 && c * d < 0 && [p[0], p[1]].every((e) => Math.abs(side(q[0], q[1], e)) / Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) > SLACK) && [q[0], q[1]].every((e) => Math.abs(side(p[0], p[1], e)) / Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) > SLACK)
}

// Whether a part goes through the inside of a box, which is a little smaller than the box.
function partThrough([a, b]: readonly [Point, Point], r: Rect) {
  const [x0, x1, y0, y1] = [r.x + SLACK, r.x + r.width - SLACK, r.y + SLACK, r.y + r.height - SLACK]
  let [from, to] = [0, 1]
  for (const [d, low, high, start] of [[b.x - a.x, x0, x1, a.x], [b.y - a.y, y0, y1, a.y]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (start <= low || start >= high) return false
      continue
    }
    const [t0, t1] = [(low - start) / d, (high - start) / d].sort((m, n) => m - n)
    from = Math.max(from, t0)
    to = Math.min(to, t1)
  }
  return to - from > 1e-9
}

const goesThrough = (points: Point[], r: Rect) => partsOf(points).some((part) => partThrough(part, r))

export function countProblems({ boxes, lines, labels }: Drawing) {
  const found = { boxOnBox: 0, boxesClose: 0, labelOnBox: 0, labelOnBend: 0, labelOnLabel: 0, lineThroughBox: 0, runTogether: 0, shareAnEnd: 0, crossings: 0, endOnCorner: 0, endsMeet: 0, handSet: 0 }
  const add = (what: keyof typeof found, hand: boolean) => {
    found[what] += 1
    if (hand) found.handSet += 1
  }
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    if (overlap(a, b)) add('boxOnBox', false)
    else if (overlap({ ...a, x: a.x - CLOSE_BOXES, width: a.width + CLOSE_BOXES * 2, y: a.y - CLOSE_BOXES, height: a.height + CLOSE_BOXES * 2 }, b)) add('boxesClose', false)
  }))
  labels.forEach((label, i) => {
    for (const box of boxes) if (overlap(label, box)) add('labelOnBox', label.hand)
    for (const other of labels.slice(i + 1)) if (overlap(label, other)) add('labelOnLabel', label.hand || other.hand)
    // A name close to a bend of its own line hides the bend.
    const own = lines.find((l) => l.id === label.line)
    if (own && own.points.slice(1, -1).some((p) => p.x > label.x - BEND_ROOM && p.x < label.x + label.width + BEND_ROOM && p.y > label.y - BEND_ROOM && p.y < label.y + label.height + BEND_ROOM)) add('labelOnBend', label.hand)
  })
  // Two ends that meet a box almost at one place are hard to tell apart.
  const ends = lines.flatMap((l) => [[l.from, l.points[0], l.hand], [l.to, l.points[l.points.length - 1], l.hand]] as const)
  ends.forEach(([box, p, hand], i) => ends.slice(i + 1).forEach(([other, q, otherHand]) => {
    if (box === other && p && q && Math.hypot(p.x - q.x, p.y - q.y) < MEET) add('endsMeet', hand || otherHand)
  }))
  lines.forEach((line, i) => {
    // An end the app placed on its own should not be at a corner. The side is the one nearest the end.
    if (!line.hand) {
      for (const [id, p] of [[line.from, line.points[0]], [line.to, line.points[line.points.length - 1]]] as const) {
        const box = boxes.find((b) => b.id === id)
        if (!box || !p) continue
        const gaps = [Math.abs(p.x - box.x), Math.abs(p.x - box.x - box.width), Math.abs(p.y - box.y), Math.abs(p.y - box.y - box.height)]
        const sideways = gaps.indexOf(Math.min(...gaps)) < 2
        const along = sideways ? (p.y - box.y) / box.height : (p.x - box.x) / box.width
        if (along < CORNER || along > 1 - CORNER) found.endOnCorner += 1
      }
    }
    for (const box of boxes) if (box.id !== line.from && box.id !== line.to && goesThrough(line.points, box)) add('lineThroughBox', line.hand)
    for (const other of lines.slice(i + 1)) {
      const hand = line.hand || other.hand
      const length = partsOf(line.points).reduce((sum, p) => sum + partsOf(other.points).reduce((s, q) => s + shared(p, q), 0), 0)
      // Lines of one box that leave it together are meant to, and are counted apart from lines that only happen to lie on each other.
      if (length > TOGETHER) add([line.from, line.to].some((end) => end === other.from || end === other.to) ? 'shareAnEnd' : 'runTogether', hand)
      for (const p of partsOf(line.points)) for (const q of partsOf(other.points)) if (crosses(p, q)) add('crossings', hand)
    }
  })
  return found
}
