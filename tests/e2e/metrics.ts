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

// The points where a line turns. The points along a straight part, and the small steps round a corner, are left out.
export function simplify(points: Point[]): Point[] {
  return points.filter((p, i) => {
    const a = points[i - 1]
    const b = points[i + 1]
    return !a || !b || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 0.01
  })
}

// shortcut: only level and upright parts are compared, so lines drawn straight on a slant are not counted, to be widened when those are measured.
const partsOf = (points: Point[]) => points.slice(1).map((b, i) => [points[i], b] as const)
const overlap = (a: Rect, b: Rect) => a.x + SLACK < b.x + b.width && b.x + SLACK < a.x + a.width && a.y + SLACK < b.y + b.height && b.y + SLACK < a.y + a.height
const flat = ([a, b]: readonly [Point, Point]) => Math.abs(a.y - b.y) < 1
const upright = ([a, b]: readonly [Point, Point]) => Math.abs(a.x - b.x) < 1
const between = (v: number, a: number, b: number) => v > Math.min(a, b) + SLACK && v < Math.max(a, b) - SLACK

// How far two level or two upright parts run over each other.
function shared(p: readonly [Point, Point], q: readonly [Point, Point]) {
  const along = flat(p) && flat(q) && Math.abs(p[0].y - q[0].y) < SLACK ? 'x' : upright(p) && upright(q) && Math.abs(p[0].x - q[0].x) < SLACK ? 'y' : null
  if (!along) return 0
  return Math.max(0, Math.min(Math.max(p[0][along], p[1][along]), Math.max(q[0][along], q[1][along])) - Math.max(Math.min(p[0][along], p[1][along]), Math.min(q[0][along], q[1][along])))
}

const crosses = (p: readonly [Point, Point], q: readonly [Point, Point]) => {
  const [h, v] = flat(p) && upright(q) ? [p, q] : flat(q) && upright(p) ? [q, p] : [null, null]
  return !!h && !!v && between(v[0].x, h[0].x, h[1].x) && between(h[0].y, v[0].y, v[1].y)
}

const goesThrough = (points: Point[], r: Rect) =>
  partsOf(points).some(([a, b]) =>
    Math.min(a.x, b.x) < r.x + r.width - SLACK && Math.max(a.x, b.x) > r.x + SLACK && Math.min(a.y, b.y) < r.y + r.height - SLACK && Math.max(a.y, b.y) > r.y + SLACK)

export function countProblems({ boxes, lines, labels }: Drawing) {
  const found = { boxOnBox: 0, labelOnBox: 0, labelOnLabel: 0, lineThroughBox: 0, runTogether: 0, shareAnEnd: 0, crossings: 0, handSet: 0 }
  const add = (what: keyof typeof found, hand: boolean) => {
    found[what] += 1
    if (hand) found.handSet += 1
  }
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => overlap(a, b) && add('boxOnBox', false)))
  labels.forEach((label, i) => {
    for (const box of boxes) if (overlap(label, box)) add('labelOnBox', label.hand)
    for (const other of labels.slice(i + 1)) if (overlap(label, other)) add('labelOnLabel', label.hand || other.hand)
  })
  lines.forEach((line, i) => {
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
