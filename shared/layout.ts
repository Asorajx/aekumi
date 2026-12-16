import { Graph, layout } from '@dagrejs/dagre'
import { onGrid } from './grid'


/* =========================
   Layout
   ========================= */

// The one place that lays out boxes. It is given boxes and the edges between them, and says where each box goes, or nothing when it cannot.
// Nothing else imports the layout library, so it can be replaced here alone.

export type LayoutBox = { id: string; width: number; height: number }
// A label is the room the name on a line needs, which is kept between the boxes it joins.
export type LayoutEdge = { from: string; to: string; label?: { width: number; height: number } }
export type Direction = 'TB' | 'LR'
export type Place = { x: number; y: number }

// The room kept between boxes in the same row or column, and between one row or column and the next.
export const BOX_GAP = 40
export const RANK_GAP = 80

// A long name on a line is broken between words, so it takes less room across.
const LABEL_LENGTH = 16
const CHARACTER = 6
const PADDING = 8
// The narrowest and widest a name can be made by hand.
export const LABEL_WIDTH = { least: 40, most: 400 }

// A word is never broken, so a name can be no narrower than its longest one.
export const narrowestLabel = (text: string) =>
  Math.min(LABEL_WIDTH.most, Math.max(LABEL_WIDTH.least, Math.max(...text.split(' ').map((w) => w.length)) * CHARACTER + PADDING))

// A name with no width of its own wraps at the usual length, and one that was made wider or narrower wraps to fit it.
export const wrapLabel = (text: string, width?: number) => {
  const most = width === undefined ? LABEL_LENGTH : Math.floor((width - PADDING) / CHARACTER) + 1
  return text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines.at(-1)
    if (last !== undefined && last.length + word.length < most) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
    return lines
  }, []).join('\n')
}

// The room a name on a line is likely to take.
export const labelSize = (text: string, width?: number) => {
  const lines = wrapLabel(text, width).split('\n')
  return { width: width ?? Math.max(...lines.map((l) => l.length)) * CHARACTER + PADDING, height: lines.length * 14 + 2 }
}

const usable = (value: number) => Number.isFinite(value) && value >= 0

const overlap = (boxes: LayoutBox[], places: Record<string, Place>) =>
  boxes.some((a, i) =>
    boxes.slice(i + 1).some((b) => {
      const p = places[a.id]
      const q = places[b.id]
      return p.x < q.x + b.width && q.x < p.x + a.width && p.y < q.y + b.height && q.y < p.y + a.height
    }),
  )

// Where each box goes, as its top left corner on the grid, with the top left of the whole group at 0, 0. The box an edge leaves is placed
// above (TB) or to the left of (LR) the box it reaches. An edge to a box that is not given, and an edge to the same box, are left out.
export function layoutBoxes(boxes: LayoutBox[], edges: LayoutEdge[], direction: Direction): Record<string, Place> | null {
  if (boxes.length === 0) return {}
  if (!boxes.every((b) => usable(b.width) && usable(b.height))) return null
  try {
    const graph = new Graph()
    graph.setGraph({ rankdir: direction, nodesep: BOX_GAP, ranksep: RANK_GAP, marginx: 0, marginy: 0 })
    graph.setDefaultEdgeLabel(() => ({}))
    for (const b of boxes) graph.setNode(b.id, { width: b.width, height: b.height })
    const known = new Set(boxes.map((b) => b.id))
    for (const e of edges) if (e.from !== e.to && known.has(e.from) && known.has(e.to)) graph.setEdge(e.from, e.to, e.label ? { ...e.label, labelpos: 'c' } : {})
    layout(graph)

    const corners = boxes.map((b) => {
      const node = graph.node(b.id)
      return { id: b.id, x: node.x - b.width / 2, y: node.y - b.height / 2 }
    })
    if (!corners.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y))) return null
    const left = Math.min(...corners.map((c) => c.x))
    const top = Math.min(...corners.map((c) => c.y))
    const places = Object.fromEntries(corners.map((c) => [c.id, { x: onGrid(c.x - left), y: onGrid(c.y - top) }]))
    return overlap(boxes, places) ? null : places
  } catch {
    return null
  }
}
