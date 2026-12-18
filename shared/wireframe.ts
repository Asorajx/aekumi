import { STEP } from './grid'


/* =========================
   Wireframe
   ========================= */

// The pure parts of working on a wireframe: the tree of parts, which part a box is inside, and where a dragged box lines up with the others.

export type Rect = { x: number; y: number; width: number; height: number }
export type Guides = { x: number[]; y: number[] }

// Every part under one part, at any depth, in the order they are found.
export function descendants(parents: Record<string, string | null | undefined>, id: string): string[] {
  const found: string[] = []
  const walk = (of: string) => {
    for (const [child, parent] of Object.entries(parents)) {
      if (parent === of) {
        found.push(child)
        walk(child)
      }
    }
  }
  walk(id)
  return found
}

// Which parts Align and Distribute work on. A picked part that is inside another picked part goes with it, so it is not moved by itself. The parts that
// hold a picked part, and the parts inside it, are not in its way, so only the rest are obstacles.
export function alignScope(parents: Record<string, string | null | undefined>, picked: string[]): { moved: string[]; obstacles: (id: string) => boolean } {
  const holders = (id: string) => {
    const found: string[] = []
    for (let up = parents[id]; up; up = parents[up]) found.push(up)
    return found
  }
  const inPicked = (id: string) => holders(id).some((up) => picked.includes(up))
  return {
    moved: picked.filter((id) => !inPicked(id)),
    obstacles: (id) => !picked.includes(id) && !inPicked(id) && !picked.some((up) => holders(up).includes(id)),
  }
}

const inside = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

// The container a box is inside: the smallest one that holds it wholly. A box is never inside itself or a part of itself, and only a container
// can hold others. Nothing is returned when no container holds it.
export function parentFor(box: Rect & { id: string }, containers: (Rect & { id: string })[], parents: Record<string, string | null | undefined>): string | null {
  const own = new Set([box.id, ...descendants(parents, box.id)])
  let best: (Rect & { id: string }) | null = null
  for (const c of containers) {
    if (own.has(c.id) || !inside(c, box)) continue
    if (!best || c.width * c.height < best.width * best.height) best = c
  }
  return best?.id ?? null
}

// The three places on one side of a box that can line up: its start, its middle and its end.
const points = (start: number, size: number) => [start, start + size / 2, start + size]

// Where a box goes along one side to line up with the others, within the distance asked for. A place off the grid is never used, so what is saved
// stays on it. It gives the new start, and the places of the lines that now line up.
function snapAlong(start: number, size: number, others: number[], near: number): { start: number; lines: number[] } {
  let best: number | null = null
  for (const mine of points(start, size)) {
    for (const theirs of others) {
      const move = theirs - mine
      if (Math.abs(move) > near || (start + move) % STEP !== 0) continue
      if (best === null || Math.abs(move) < Math.abs(best)) best = move
    }
  }
  const snapped = start + (best ?? 0)
  const lines = points(snapped, size).filter((mine) => others.some((theirs) => Math.abs(theirs - mine) < 0.5))
  return { start: snapped, lines: [...new Set(lines)] }
}

// Where a box goes along one side to leave equal gaps: in the middle between its two neighbours in the row, or the same gap from a
// neighbour as that neighbour has from the one beyond it. Only boxes that share the row count. A place off the grid is never used.
function evenGapsAlong(moving: Rect, others: Rect[], near: number): { start: number; marks: Rect[] } | null {
  const row = others.filter((o) => o.y < moving.y + moving.height && o.y + o.height > moving.y)
  const before = row.filter((o) => o.x + o.width <= moving.x + near).sort((a, b) => b.x + b.width - (a.x + a.width))
  const after = row.filter((o) => o.x >= moving.x + moving.width - near).sort((a, b) => a.x - b.x)
  const middle = moving.y + moving.height / 2
  const candidates: { start: number; marks: Rect[] }[] = []
  const gap = (x: number, to: number) => ({ x, y: middle, width: to - x, height: 0 })
  const left = before[0]
  const right = after[0]
  if (left && right) {
    const room = right.x - (left.x + left.width) - moving.width
    if (room >= 0) {
      const start = left.x + left.width + room / 2
      candidates.push({ start, marks: [gap(left.x + left.width, start), gap(start + moving.width, right.x)] })
    }
  }
  const beyondLeft = left && before.find((o) => o.x + o.width <= left.x)
  if (left && beyondLeft) {
    const space = left.x - (beyondLeft.x + beyondLeft.width)
    const start = left.x + left.width + space
    candidates.push({ start, marks: [gap(beyondLeft.x + beyondLeft.width, left.x), gap(left.x + left.width, start)] })
  }
  const beyondRight = right && after.find((o) => o.x >= right.x + right.width)
  if (right && beyondRight) {
    const space = beyondRight.x - (right.x + right.width)
    const start = right.x - space - moving.width
    candidates.push({ start, marks: [gap(start + moving.width, right.x), gap(right.x + right.width, beyondRight.x)] })
  }
  const usable = candidates.filter((c) => Math.abs(c.start - moving.x) <= near && c.start % STEP === 0 && c.marks.every((m) => m.width > 0))
  return usable.sort((a, b) => Math.abs(a.start - moving.x) - Math.abs(b.start - moving.x))[0] ?? null
}

const across = (r: Rect): Rect => ({ x: r.y, y: r.x, width: r.height, height: r.width })

// A dragged box is moved onto the edges and middles of the other boxes when it is near them, along each side on its own.
export function alignGuides(moving: Rect, others: Rect[], near: number): { x: number; y: number; guides: Guides; gaps: Rect[] } {
  const along = snapAlong(moving.x, moving.width, others.flatMap((o) => points(o.x, o.width)), near)
  const down = snapAlong(moving.y, moving.height, others.flatMap((o) => points(o.y, o.height)), near)
  let x = along.start
  let y = down.start
  const gaps: Rect[] = []
  // Where no edge or middle lines up on a side, the box is put at an equal gap instead. Where one does, the gaps are only marked if they are equal as well.
  const even = evenGapsAlong({ ...moving, x, y }, others, near)
  if (even && (along.lines.length === 0 || Math.abs(even.start - x) < 0.5)) { x = even.start; gaps.push(...even.marks) }
  const upDown = evenGapsAlong(across({ ...moving, x, y }), others.map(across), near)
  if (upDown && (down.lines.length === 0 || Math.abs(upDown.start - y) < 0.5)) { y = upDown.start; gaps.push(...upDown.marks.map(across)) }
  return { x, y, guides: { x: along.lines, y: down.lines }, gaps }
}
